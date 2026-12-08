import { Router } from 'express';
import { query } from '../../shared/db.js';
import { postJournalEntry } from '../accounts/ledgerService.js';
import { getProfitAndLoss } from '../accounts/reportingService.js';
import { requirePermission } from '../../middleware/auth.js';
import { requireModule, requireFeature } from '../../middleware/tenantAccess.js';
import { ValidationError, ForbiddenError } from '../../shared/errors.js';

const router = Router();

function scopedDealership(req) {
  if (!req.dealershipId || req.user?.isPlatformAdmin) {
    throw new ForbiddenError('An active dealership membership is required for accounting.');
  }
  return req.dealershipId;
}

// ==========================================
// 1. Chart of Accounts (gl_accounting)
// ==========================================
router.get('/accounts', requireModule('gl_accounting'), requirePermission('accounts', 'view'), async (req, res, next) => {
  try {
    const dealershipId = scopedDealership(req);
    const { rows } = await query(
      `SELECT coa.*, coa.account_code AS code, coa.account_name AS name,
              COALESCE(SUM(jl.debit_amount) FILTER (WHERE je.id IS NOT NULL), 0)::numeric AS total_debit,
              COALESCE(SUM(jl.credit_amount) FILTER (WHERE je.id IS NOT NULL), 0)::numeric AS total_credit
       FROM chart_of_accounts coa
       LEFT JOIN journal_lines jl ON jl.account_id = coa.id
       LEFT JOIN journal_entries je ON je.id = jl.entry_id AND je.status = 'posted' AND je.dealership_id = coa.dealership_id
       WHERE coa.dealership_id = $1
       GROUP BY coa.id
       ORDER BY coa.account_code ASC`,
      [dealershipId]
    );
    res.json({ total: rows.length, items: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/accounts', requireModule('gl_accounting'), requirePermission('accounts', 'create'), async (req, res, next) => {
  try {
    const dealershipId = scopedDealership(req);
    const { code, name, accountType } = req.body || {};
    if (typeof code !== 'string' || !code.trim() || code.trim().length > 20 || typeof name !== 'string' || !name.trim() || name.trim().length > 100 || !['asset', 'liability', 'equity', 'revenue', 'cogs', 'expense'].includes(accountType)) {
      throw new ValidationError('code, name, and accountType are required.');
    }
    const { rows } = await query(
      `INSERT INTO chart_of_accounts (dealership_id, account_code, account_name, account_type)
       VALUES ($1, $2, $3, $4)
       RETURNING *, account_code AS code, account_name AS name`,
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
router.get('/journals', requireModule('gl_accounting'), requirePermission('accounts', 'view'), async (req, res, next) => {
  try {
    const dealershipId = scopedDealership(req);
    const { rows } = await query(
      `SELECT je.*, je.narration AS description, je.created_by AS posted_by, je.posted_at AS created_at,
              COALESCE(SUM(jl.debit_amount), 0)::numeric AS total_debit,
              COALESCE(SUM(jl.credit_amount), 0)::numeric AS total_credit
       FROM journal_entries je
       LEFT JOIN journal_lines jl ON jl.entry_id = je.id
       WHERE je.dealership_id = $1 AND je.status = 'posted'
       GROUP BY je.id
       ORDER BY je.entry_date DESC, je.posted_at DESC
       LIMIT 100`,
      [dealershipId]
    );
    res.json({ total: rows.length, items: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/journals', requireModule('gl_accounting'), requirePermission('accounts', 'create'), async (req, res, next) => {
  try {
    const dealershipId = scopedDealership(req);
    const { entryDate, departmentCode, description, lines } = req.body || {};
    if (!description || !Array.isArray(lines) || lines.length < 2) {
      throw new ValidationError('description and at least 2 journal lines are required.');
    }

    const entry = await postJournalEntry({
      dealershipId,
      departmentCode: departmentCode || req.departmentCode || 'DEP-ACC',
      entryDate,
      narration: description,
      lines: lines.map(line => ({ ...line, description: line.memo ?? line.description })),
      user: { ...req.user, role: req.membership?.roleCode || req.membership?.role },
      ipAddress: req.ip,
    });
    res.status(201).json({ ...entry, description: entry.narration, posted_by: entry.created_by, created_at: entry.posted_at });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 3. Profit & Loss & Trial Balance (gl_accounting)
// ==========================================
router.get('/profit-loss', requireModule('gl_accounting'), requireFeature('gl_accounting.profit_loss'), requirePermission('accounts', 'view'), async (req, res, next) => {
  try {
    const dealershipId = scopedDealership(req);
    const report = await getProfitAndLoss({
      dealershipId,
      startDate: req.query.startDate,
      endDate: req.query.endDate,
      departmentCode: req.query.departmentCode,
    });
    // Ledger amounts already include posted operational activity. Never add invoice
    // or expense source totals a second time.
    res.json({
      totalRevenue: report.revenue.total,
      totalExpenses: Number(report.cogs.total) + Number(report.expenses.total),
      netProfit: Number(report.netProfit),
      source: 'posted_general_ledger',
      breakdown: { cogs: report.cogs.total, operatingExpenses: report.expenses.total },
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
    const dealershipId = scopedDealership(req);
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
    const dealershipId = scopedDealership(req);
    const { rows } = await query(
      `SELECT cs.id, cs.status, cs.opening_cash AS opening_float, cs.expected_cash AS expected_closing_cash, cs.actual_cash AS actual_closing_cash, cs.opened_at, cs.closed_at,
              u.full_name AS cashier_name
       FROM cashier_sessions cs
       LEFT JOIN users u ON u.id = cs.cashier_id
       WHERE cs.dealership_id = $1
       ORDER BY cs.opened_at DESC
       LIMIT 50`,
      [dealershipId]
    );
    res.json({ total: rows.length, items: rows });
  } catch (err) {
    next(err);
  }
});

export default router;
