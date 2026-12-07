import { Router } from 'express';
import { query, withTransaction } from '../../shared/db.js';
import { DEFAULT_WORKSHOP_ID, requirePermission } from '../../middleware/auth.js';
import { requireModule, requireFeature } from '../../middleware/tenantAccess.js';
import { ValidationError, BusinessRuleError } from '../../shared/errors.js';

const router = Router();

// ==========================================
// 1. Chart of Accounts (gl_accounting)
// ==========================================
router.get('/accounts', requireModule('gl_accounting'), requirePermission('reports', 'view'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT coa.*,
              COALESCE(SUM(jl.debit), 0)::numeric AS total_debit,
              COALESCE(SUM(jl.credit), 0)::numeric AS total_credit
       FROM chart_of_accounts coa
       LEFT JOIN journal_lines jl ON jl.account_id = coa.id
       WHERE coa.dealership_id = $1
       GROUP BY coa.id
       ORDER BY coa.code ASC`,
      [dealershipId]
    );
    res.json({ total: rows.length, items: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/accounts', requireModule('gl_accounting'), requirePermission('reports', 'view'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || DEFAULT_WORKSHOP_ID;
    const { code, name, accountType } = req.body || {};
    if (!code || !name || !accountType) {
      throw new ValidationError('code, name, and accountType are required.');
    }
    const { rows } = await query(
      `INSERT INTO chart_of_accounts (dealership_id, code, name, account_type)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [dealershipId, String(code).trim(), String(name).trim(), accountType]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 2. Double-Entry Journal Entries (gl_accounting)
// ==========================================
router.get('/journals', requireModule('gl_accounting'), requirePermission('reports', 'view'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT je.*,
              COALESCE(SUM(jl.debit), 0)::numeric AS total_debit,
              COALESCE(SUM(jl.credit), 0)::numeric AS total_credit
       FROM journal_entries je
       LEFT JOIN journal_lines jl ON jl.journal_entry_id = je.id
       WHERE je.dealership_id = $1
       GROUP BY je.id
       ORDER BY je.entry_date DESC, je.created_at DESC
       LIMIT 100`,
      [dealershipId]
    );
    res.json({ total: rows.length, items: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/journals', requireModule('gl_accounting'), requirePermission('reports', 'view'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || DEFAULT_WORKSHOP_ID;
    const { entryDate, departmentCode, description, lines } = req.body || {};
    if (!description || !Array.isArray(lines) || lines.length < 2) {
      throw new ValidationError('description and at least 2 journal lines are required.');
    }

    let totalDebit = 0;
    let totalCredit = 0;
    for (const l of lines) {
      totalDebit += Number(l.debit || 0);
      totalCredit += Number(l.credit || 0);
    }
    if (Math.abs(totalDebit - totalCredit) > 0.01 || totalDebit <= 0) {
      throw new BusinessRuleError(`Journal entry must balance (Debit ${totalDebit} != Credit ${totalCredit}).`);
    }

    const entry = await withTransaction(async (client) => {
      const entryNumber = `JE-${Date.now().toString().slice(-6)}`;
      const { rows: jeRows } = await client.query(
        `INSERT INTO journal_entries (dealership_id, entry_number, entry_date, department_code, description, posted_by)
         VALUES ($1, $2, COALESCE($3::date, CURRENT_DATE), $4, $5, $6)
         RETURNING *`,
        [dealershipId, entryNumber, entryDate || null, departmentCode || 'DEP-ACC', description, req.user?.id || null]
      );
      const je = jeRows[0];

      for (const l of lines) {
        await client.query(
          `INSERT INTO journal_lines (journal_entry_id, account_id, debit, credit, memo)
           VALUES ($1, $2, $3, $4, $5)`,
          [je.id, l.accountId, Number(l.debit || 0), Number(l.credit || 0), l.memo || null]
        );
      }
      return je;
    });

    res.status(201).json(entry);
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 3. Profit & Loss & Trial Balance (gl_accounting)
// ==========================================
router.get('/profit-loss', requireModule('gl_accounting'), requireFeature('gl_accounting.profit_loss'), requirePermission('reports', 'view'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || DEFAULT_WORKSHOP_ID;
    const workshopId = req.workshopId || dealershipId;

    const [invRes, expRes, glRes] = await Promise.all([
      query(
        `SELECT COALESCE(SUM(total), 0)::numeric AS service_revenue,
                COALESCE(SUM(amount_paid), 0)::numeric AS collected_revenue
         FROM invoices
         WHERE workshop_id = $1 AND status <> 'voided'`,
        [workshopId]
      ),
      query(
        `SELECT COALESCE(SUM(amount), 0)::numeric AS operating_expenses
         FROM expenses
         WHERE workshop_id = $1`,
        [workshopId]
      ),
      query(
        `SELECT coa.account_type,
                COALESCE(SUM(jl.credit - jl.debit), 0)::numeric AS net_credit
         FROM chart_of_accounts coa
         LEFT JOIN journal_lines jl ON jl.account_id = coa.id
         WHERE coa.dealership_id = $1 AND coa.account_type IN ('revenue', 'expense')
         GROUP BY coa.account_type`,
        [dealershipId]
      ),
    ]);

    const serviceRevenue = Number(invRes.rows[0]?.service_revenue || 0);
    const operatingExpenses = Number(expRes.rows[0]?.operating_expenses || 0);
    const glRev = Number(glRes.rows.find((r) => r.account_type === 'revenue')?.net_credit || 0);
    const glExp = Math.abs(Number(glRes.rows.find((r) => r.account_type === 'expense')?.net_credit || 0));

    const totalRevenue = serviceRevenue + glRev;
    const totalExpenses = operatingExpenses + glExp;

    res.json({
      totalRevenue,
      totalExpenses,
      netProfit: totalRevenue - totalExpenses,
      breakdown: {
        invoicedRevenue: serviceRevenue,
        glJournalRevenue: glRev,
        operatingExpenses,
        glJournalExpenses: glExp,
      },
    });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 4. Extended Operational & Stock Reports (reports)
// ==========================================
router.get('/reports/stock-usage', requireModule('reports'), requirePermission('reports', 'view'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT sm.id, sm.movement_type, sm.quantity, sm.unit_cost, sm.reference_id, sm.created_at,
              p.name AS part_name, p.sku
       FROM stock_movements sm
       JOIN parts p ON p.id = sm.part_id
       WHERE sm.dealership_id = $1
       ORDER BY sm.created_at DESC
       LIMIT 100`,
      [dealershipId]
    );
    res.json({ total: rows.length, items: rows });
  } catch (err) {
    next(err);
  }
});

router.get('/reports/cash-register-shifts', requireModule('reports'), requirePermission('reports', 'view'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT cs.id, cs.status, cs.opening_float, cs.expected_closing_cash, cs.actual_closing_cash, cs.opened_at, cs.closed_at,
              u.full_name AS cashier_name
       FROM cashier_sessions cs
       LEFT JOIN users u ON u.id = cs.cashier_id
       WHERE cs.workshop_id = $1
       ORDER BY cs.opened_at DESC
       LIMIT 50`,
      [workshopId]
    );
    res.json({ total: rows.length, items: rows });
  } catch (err) {
    next(err);
  }
});

export default router;
