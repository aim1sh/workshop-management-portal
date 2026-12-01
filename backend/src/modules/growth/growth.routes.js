import { Router } from 'express';
import { query, withTransaction } from '../../shared/db.js';
import { BusinessRuleError, NotFoundError, ValidationError } from '../../shared/errors.js';
import { logAudit } from '../../middleware/audit.js';
import { DEFAULT_WORKSHOP_ID, DEFAULT_USER_ID, requirePermission } from '../../middleware/auth.js';
import { requireModule } from '../../middleware/tenantAccess.js';
import { requestApproval } from '../../shared/approvalEngine.js';

const router = Router();

// Configurable limit for expense approval: PKR 25,000
const EXPENSE_APPROVAL_THRESHOLD = 25000;

// GET /api/offers
router.get('/offers', requireModule('growth_offers'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT o.id, o.title, o.discount_type, o.discount_value, o.status, o.ends_at, s.name as service_name
       FROM offers o
       LEFT JOIN services s ON s.id = o.service_id
       WHERE o.workshop_id = $1
       ORDER BY o.created_at DESC`,
      [workshopId]
    );

    const items = rows.map(r => ({
      id: r.id,
      title: r.title,
      service: r.service_name || 'All Services',
      discount: r.discount_type === 'percentage' ? `${r.discount_value}%` : `PKR ${r.discount_value}`,
      status: r.status.charAt(0).toUpperCase() + r.status.slice(1),
      expires: r.ends_at ? new Date(r.ends_at).toISOString().split('T')[0] : '2024-10-31',
    }));

    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

// GET /api/redemptions
router.get('/redemptions', requireModule('growth_redemptions'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT r.id, r.reference, r.discount_applied, r.status, r.created_at, o.title as offer_title, c.full_name as customer_name
       FROM offer_redemptions r
       JOIN offers o ON o.id = r.offer_id
       LEFT JOIN customers c ON c.id = r.customer_id
       WHERE o.workshop_id = $1
       ORDER BY r.created_at DESC`,
      [workshopId]
    );

    const items = rows.map(r => ({
      id: r.reference || r.id,
      offer: r.offer_title,
      customer: r.customer_name || 'Customer',
      discount: Number(r.discount_applied),
      status: r.status.charAt(0).toUpperCase() + r.status.slice(1),
      date: new Date(r.created_at).toISOString().split('T')[0],
    }));

    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

// GET /api/reviews
router.get('/reviews', requireModule('growth_reviews'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT r.id, r.rating, r.review_text, r.created_at, c.full_name as customer_name
       FROM reviews r
       LEFT JOIN customers c ON c.id = r.customer_id
       WHERE r.workshop_id = $1
       ORDER BY r.created_at DESC`,
      [workshopId]
    );

    const items = rows.map(r => ({
      id: r.id,
      customer: r.customer_name || 'Verified Customer',
      rating: r.rating,
      comment: r.review_text || '',
      date: new Date(r.created_at).toISOString().split('T')[0],
    }));

    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

// GET /api/expenses (Complete recorded expenses list)
router.get('/expenses', requireModule('expenses'), requirePermission('expenses', 'view'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT 
        e.id,
        e.reference,
        e.description,
        e.amount,
        e.expense_date,
        e.status,
        e.vendor,
        e.payment_method,
        e.account_name,
        e.department_code,
        e.receipt_attachment,
        e.reversal_of_id,
        e.void_reason,
        c.name as category_name
       FROM expenses e
       LEFT JOIN expense_categories c ON c.id = e.category_id
       WHERE e.workshop_id = $1
       ORDER BY e.expense_date DESC, e.created_at DESC`,
      [workshopId]
    );

    const items = rows.map(r => {
      // Map status to clean display status
      let displayStatus = 'Approved';
      if (r.status === 'pending_approval') displayStatus = 'Pending Approval';
      else if (r.status === 'rejected') displayStatus = 'Rejected';
      else if (r.status === 'voided') displayStatus = 'Voided';
      else if (r.status === 'paid') displayStatus = 'Paid';
      else if (r.status === 'approved') displayStatus = 'Approved';
      else if (r.status === 'recorded') displayStatus = 'Approved';

      return {
        id: r.reference || r.id,
        dbId: r.id,
        reference: r.reference,
        description: r.description,
        category: r.category_name || 'Other',
        amount: Number(r.amount),
        date: new Date(r.expense_date).toISOString().split('T')[0],
        status: displayStatus,
        rawStatus: r.status,
        vendor: r.vendor || '—',
        paymentMethod: r.payment_method || 'cash',
        accountName: r.account_name || 'Operating Account',
        department: r.department_code || 'DEP-ACC',
        receiptAttachment: r.receipt_attachment || null,
        reversalOfId: r.reversal_of_id || null,
        voidReason: r.void_reason || null,
      };
    });

    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

// POST /api/expenses (Record expense with validation & approval routing)
router.post('/expenses', requireModule('expenses'), requirePermission('expenses', 'create'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const actorId = req.user?.id || DEFAULT_USER_ID;
    const {
      description,
      category,
      amount,
      date,
      vendor,
      paymentMethod = 'cash',
      accountName,
      department = 'DEP-ACC',
      receiptAttachment,
      notes,
    } = req.body;

    const numAmount = parseFloat(amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      throw new ValidationError('Expense amount must be a positive number greater than zero.');
    }

    if (!description || description.trim().length === 0) {
      throw new ValidationError('Expense description is required.');
    }

    const cleanCategory = (category || 'Other').trim();
    const cleanDate = date ? new Date(date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0];

    const result = await withTransaction(async (client) => {
      // Prevent duplicate double-submissions within 30 seconds
      const { rows: dupCheck } = await client.query(
        `SELECT id, reference FROM expenses 
         WHERE workshop_id = $1 
           AND amount = $2 
           AND expense_date = $3 
           AND description ILIKE $4 
           AND status NOT IN ('voided', 'rejected')
           AND created_at > NOW() - INTERVAL '30 seconds'`,
        [workshopId, numAmount, cleanDate, description.trim()]
      );
      if (dupCheck.length > 0) {
        throw new ValidationError(`Duplicate expense detected: an identical expense was just recorded under ${dupCheck[0].reference}.`);
      }

      // 1. Auto-generate sequential reference: EXP-0103, EXP-0104...
      const { rows: maxRows } = await client.query(
        `SELECT reference FROM expenses WHERE reference ~ '^EXP-[0-9]+$' ORDER BY reference DESC LIMIT 1`
      );
      let nextNum = 103;
      if (maxRows.length > 0) {
        const parsed = parseInt(maxRows[0].reference.replace('EXP-', '').replace(/^0+/, ''), 10);
        if (!isNaN(parsed) && parsed >= nextNum) {
          nextNum = parsed + 1;
        }
      }
      const ref = `EXP-${String(nextNum).padStart(4, '0')}`;

      // 2. Resolve or create expense category
      let categoryId = null;
      const { rows: catRows } = await client.query(
        `SELECT id FROM expense_categories WHERE workshop_id = $1 AND name ILIKE $2 LIMIT 1`,
        [workshopId, cleanCategory]
      );
      if (catRows.length > 0) {
        categoryId = catRows[0].id;
      } else {
        const { rows: newCat } = await client.query(
          `INSERT INTO expense_categories (workshop_id, name) VALUES ($1, $2) RETURNING id`,
          [workshopId, cleanCategory]
        );
        categoryId = newCat[0].id;
      }

      // 3. Status determination: if amount > 25,000 -> pending_approval
      const requiresApproval = numAmount > EXPENSE_APPROVAL_THRESHOLD;
      const status = requiresApproval ? 'pending_approval' : 'approved';

      // 4. Insert expense record
      const { rows: newExp } = await client.query(
        `INSERT INTO expenses (
          workshop_id, category_id, reference, description, amount, expense_date,
          status, vendor, payment_method, account_name, department_code, receipt_attachment,
          notes, recorded_by
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
        RETURNING id, reference, amount, status, created_at`,
        [
          workshopId,
          categoryId,
          ref,
          description.trim(),
          numAmount,
          cleanDate,
          status,
          vendor ? vendor.trim() : null,
          paymentMethod || 'cash',
          accountName ? accountName.trim() : 'Operating Account',
          department || 'DEP-ACC',
          receiptAttachment || null,
          notes || null,
          actorId,
        ]
      );

      const created = newExp[0];

      return {
        id: created.reference,
        dbId: created.id,
        reference: created.reference,
        description: description.trim(),
        amount: numAmount,
        category: cleanCategory,
        status: requiresApproval ? 'Pending Approval' : 'Approved',
        requiresApproval,
        date: cleanDate,
      };
    });

    // 5. If amount > 25,000, trigger approval request outside transaction
    let approvalId = null;
    if (result.requiresApproval) {
      try {
        const appReq = await requestApproval({
          dealershipId: workshopId,
          departmentCode: department || 'DEP-ACC',
          approvalCategory: 'expense',
          referenceType: 'expense',
          referenceId: result.dbId,
          requestedBy: actorId,
          requestedAmount: result.amount,
          detailsJson: {
            reference: result.reference,
            description: result.description,
            amount: result.amount,
            vendor: vendor || '—',
            category: result.category,
            expenseDate: result.date,
          },
        });
        approvalId = appReq.id;
      } catch (appErr) {
        console.warn('[EXPENSE] Approval request creation warning:', appErr.message);
      }
    }
    result.approvalId = approvalId;

    await logAudit({
      workshopId,
      dealershipId: workshopId,
      departmentCode: department || 'DEP-ACC',
      actorId,
      action: 'EXPENSE_RECORDED',
      entityType: 'expense',
      entityId: result.dbId,
      afterState: {
        reference: result.reference,
        amount: result.amount,
        status: result.status,
        requiresApproval: result.requiresApproval,
      },
      metadata: {
        vendor,
        category: cleanCategory,
        paymentMethod,
      },
    });

    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

// POST /api/expenses/:id/reverse (Void/Reverse expense with reason min 10 chars, linking reversal)
router.post('/expenses/:id/reverse', requirePermission('expenses', 'reverse'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const actorId = req.user?.id || DEFAULT_USER_ID;
    const { id } = req.params;
    const { reason } = req.body;

    const cleanReason = (reason || '').trim();
    if (cleanReason.length < 10) {
      throw new ValidationError('Reversal reason must be at least 10 characters explaining the justification.');
    }

    const { rows: expRows } = await query(
      `SELECT * FROM expenses WHERE workshop_id = $1 AND (reference = $2 OR id::text = $2)`,
      [workshopId, id]
    );

    if (expRows.length === 0) {
      throw new NotFoundError('Expense');
    }

    const original = expRows[0];

    if (original.status === 'voided') {
      throw new BusinessRuleError('Expense is already voided/reversed.');
    }

    const result = await withTransaction(async (client) => {
      // 1. Mark original expense as voided
      await client.query(
        `UPDATE expenses SET status = 'voided', void_reason = $1, updated_at = NOW() WHERE id = $2`,
        [cleanReason, original.id]
      );

      // 2. Insert linked reversal record
      const reversalRef = `REV-${original.reference}`;
      const { rows: revRows } = await client.query(
        `INSERT INTO expenses (
          workshop_id, category_id, reference, description, amount, expense_date,
          status, vendor, payment_method, account_name, department_code,
          reversal_of_id, void_reason, recorded_by
        ) VALUES ($1, $2, $3, $4, $5, $6, 'voided', $7, $8, $9, $10, $11, $12, $13)
        RETURNING id, reference, amount`,
        [
          workshopId,
          original.category_id,
          reversalRef,
          `Reversal of ${original.reference}: ${original.description}`,
          original.amount,
          new Date().toISOString().split('T')[0],
          original.vendor,
          original.payment_method,
          original.account_name,
          original.department_code,
          original.id,
          cleanReason,
          actorId,
        ]
      );

      return {
        originalId: original.id,
        originalReference: original.reference,
        reversalId: revRows[0].id,
        reversalReference: revRows[0].reference,
      };
    });

    await logAudit({
      workshopId,
      dealershipId: workshopId,
      departmentCode: original.department_code || 'DEP-ACC',
      actorId,
      action: 'EXPENSE_REVERSED',
      entityType: 'expense',
      entityId: original.id,
      beforeState: { status: original.status, amount: original.amount },
      afterState: { status: 'voided', reversalReference: result.reversalReference, voidReason: cleanReason },
      metadata: {
        originalReference: original.reference,
        reason: cleanReason,
      },
    });

    res.json({
      success: true,
      id: original.reference,
      status: 'Voided',
      reversalReference: result.reversalReference,
      voidReason: cleanReason,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
