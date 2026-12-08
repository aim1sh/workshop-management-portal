import { Router } from 'express';
import {
  openCashierSession,
  getCurrentCashierSession,
  closeCashierSession,
  approveCashierDiscrepancy,
  recordCashierPayout,
  issueCashierReceipt,
  listCashierReceipts,
  requestReceiptReversal,
  approveReceiptReversal,
  listBankAccounts,
  listReceiptBankAccounts,
  listBankTransactions,
  reconcileBankTransaction,
} from './cashierService.js';
import { requirePermission } from '../../middleware/auth.js';
import { query, withTransaction } from '../../shared/db.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../../shared/errors.js';
import {
  auditCashier, cashierContext, invoiceDetails, invoiceQueue, paymentMethods, requiredText,
} from './cashierData.js';
import { listUnsettledPosPayments, settlePosPayment } from '../finance/posBankSettlement.js';
import { checkout, decidePendingPayment } from './checkout.js';
import { closeSession, executeCorrection, getSession, openSession, requestCorrection } from './reconciliation.js';

const router = Router();

// Resolve receipt scope from the authenticated user's active workshop membership.
async function getReceiptDealership(req) {
  const { rows } = await query(
    'SELECT w.dealership_id FROM workshops w JOIN workshop_memberships m ON m.workshop_id = w.id WHERE w.id = $1 AND m.user_id = $2 AND m.is_active = TRUE',
    [req.workshopId, req.user.id]
  );
  const dealershipId = rows[0]?.dealership_id;
  if (!dealershipId) throw new ForbiddenError('An active dealership membership is required to issue receipts');
  return dealershipId;
}

/**
 * POST /api/cashier/sessions/open
 * Opens a new cashier shift session with opening float declaration.
 */
router.post('/sessions/open', requirePermission('cashier', 'create'), async (req, res, next) => {
  try {
    const dealershipId = await getReceiptDealership(req);
    const { openingCash, terminalId } = req.body;

    const session = await openCashierSession({
      dealershipId,
      workshopId: req.workshopId,
      cashierId: req.user.id,
      openingCash: openingCash || '0.00',
      terminalId,
    });

    res.status(201).json({
      success: true,
      message: 'Cashier shift opened successfully',
      session,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/cashier/sessions/current
 * Retrieves the currently active shift for the authenticated cashier with live drawer calculation.
 */
router.get('/sessions/current', requirePermission('cashier', 'view'), async (req, res, next) => {
  try {
    const dealershipId = await getReceiptDealership(req);

    const session = await getCurrentCashierSession({
      dealershipId,
      workshopId: req.workshopId,
      cashierId: req.user.id,
    });

    res.json({
      success: true,
      session,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/cashier/sessions
 * Lists shift history across cashiers with status and discrepancy filters.
 */
router.get('/sessions', requirePermission('cashier', 'view'), async (req, res, next) => {
  try {
    const dealershipId = await getReceiptDealership(req);
    const { status, limit = 50, offset = 0 } = req.query;

    let sql = `
      SELECT s.*, u.full_name as cashier_name, r.full_name as reconciled_by_name,
             EXISTS (SELECT 1 FROM cashier_closings cc WHERE cc.session_id = s.id) AS has_pos_closing
      FROM cashier_sessions s
      JOIN users u ON u.id = s.cashier_id
      LEFT JOIN users r ON r.id = s.reconciled_by
      WHERE s.dealership_id = $1
    `;
    const params = [dealershipId];

    if (status) {
      params.push(status);
      sql += ` AND s.status = $${params.length}`;
    }

    sql += ` ORDER BY s.opened_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
    params.push(Number(limit) || 50, Number(offset) || 0);

    const { rows: sessions } = await query(sql, params);

    res.json({
      success: true,
      total: sessions.length,
      sessions,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/cashier/sessions/:id/close
 * Closes an active cashier shift session with denomination breakdown & discrepancy explanation.
 */
router.post('/sessions/:id/close', requirePermission('cashier', 'create'), async (req, res, next) => {
  try {
    const dealershipId = await getReceiptDealership(req);
    const { actualCashCounted, denominationBreakdown, discrepancyReason } = req.body;

    const result = await closeCashierSession({
      sessionId: req.params.id,
      dealershipId,
      actualCashCounted,
      denominationBreakdown,
      discrepancyReason,
      user: req.user,
    });

    res.json({
      success: true,
      ...result,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/cashier/sessions/:id/approve-discrepancy
 * Approves a shift variance and writes off discrepancy to Cash Short/Over (5090).
 */
router.post('/sessions/:id/approve-discrepancy', requirePermission('accounts', 'approve'), async (req, res, next) => {
  try {
    const dealershipId = await getReceiptDealership(req);
    const { notes } = req.body;

    const result = await approveCashierDiscrepancy({
      sessionId: req.params.id,
      dealershipId,
      user: req.user,
      notes,
    });

    res.json({
      success: true,
      message: 'Shift discrepancy approved and variance journal entry posted',
      ...result,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/cashier/payouts
 * Records a drawer cash payout (safe drop, expense settlement, refund).
 */
router.post('/payouts', requirePermission('cashier', 'create'), async (req, res, next) => {
  try {
    const dealershipId = await getReceiptDealership(req);
    const { sessionId, payoutType, amount, recipientName, referenceType, referenceId } = req.body;

    const result = await recordCashierPayout({
      dealershipId,
      sessionId,
      payoutType,
      amount,
      recipientName,
      referenceType,
      referenceId,
      user: req.user,
    });

    res.status(201).json({
      success: true,
      message: 'Cashier payout recorded and journal entry posted',
      ...result,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/cashier/receipts
 * Issues an immutable, multi-instrument money receipt.
 */
router.post('/receipts', requirePermission('cashier', 'create'), async (req, res, next) => {
  try {
    const dealershipId = await getReceiptDealership(req);
    const departmentCode = req.body.departmentCode || req.departmentCode || 'DEP-ACC';
    const idempotencyKey = req.headers['idempotency-key'] || req.body.idempotencyKey;

    const {
      sessionId,
      payerId,
      customerName,
      sourceType,
      sourceId,
      amount,
      paymentMethod,
      instrumentReference,
      bankAccountId,
      bankName,
      bankBranch,
      notes,
    } = req.body;

    const result = await issueCashierReceipt({
      workshopId: req.workshopId,
      dealershipId,
      sessionId,
      payerId,
      customerName,
      departmentCode,
      sourceType,
      sourceId,
      amount,
      paymentMethod,
      instrumentReference,
      bankAccountId,
      bankName,
      bankBranch,
      notes,
      user: req.user,
      idempotencyKey,
    });

    res.status(201).json({
      success: true,
      message: 'Receipt successfully issued',
      ...result,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/cashier/receipts
 * Lists issued receipts.
 */
router.get('/receipts', requirePermission('cashier', 'view'), async (req, res, next) => {
  try {
    const dealershipId = await getReceiptDealership(req);
    const { sessionId, paymentMethod, sourceType, status, limit, offset } = req.query;

    const receipts = await listCashierReceipts({
      dealershipId,
      sessionId,
      paymentMethod,
      sourceType,
      status,
      limit,
      offset,
    });

    res.json({
      success: true,
      total: receipts.length,
      receipts,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/cashier/receipts/:id/reversal
 * Requests a receipt reversal (segregation of duties: cashiers request, managers approve).
 */
router.post('/receipts/:id/reversal', requirePermission('cashier', 'create'), async (req, res, next) => {
  try {
    const dealershipId = await getReceiptDealership(req);
    const { reversalType, reason } = req.body;

    const reversal = await requestReceiptReversal({
      receiptId: req.params.id,
      dealershipId,
      reversalType,
      reason,
      user: req.user,
    });

    res.status(201).json({
      success: true,
      message: 'Reversal request submitted for Accounts Manager approval',
      reversal,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/cashier/reversals
 * Lists pending and processed receipt reversals.
 */
router.get('/reversals', requirePermission('cashier', 'view'), async (req, res, next) => {
  try {
    const dealershipId = await getReceiptDealership(req);
    const { status } = req.query;

    let sql = `
      SELECT r.*, cr.receipt_number, cr.amount, cr.payment_method, cr.customer_name,
             u.full_name as requested_by_name, a.full_name as approved_by_name
      FROM cashier_reversals r
      JOIN cashier_receipts cr ON cr.id = r.receipt_id
      JOIN users u ON u.id = r.requested_by
      LEFT JOIN users a ON a.id = r.approved_by
      WHERE r.dealership_id = $1
    `;
    const params = [dealershipId];

    if (status) {
      params.push(status);
      sql += ` AND r.status = $${params.length}`;
    }
    sql += ` ORDER BY r.created_at DESC`;

    const { rows: reversals } = await query(sql, params);

    res.json({
      success: true,
      total: reversals.length,
      reversals,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/cashier/reversals/:id/approve
 * Approves a receipt reversal and posts the reversing double-entry GL journal.
 */
router.post('/reversals/:id/approve', requirePermission('accounts', 'approve'), async (req, res, next) => {
  try {
    const dealershipId = await getReceiptDealership(req);

    const result = await approveReceiptReversal({
      reversalId: req.params.id,
      dealershipId,
      user: req.user,
    });

    res.json({
      success: true,
      message: 'Receipt reversal approved and reversing journal entry posted',
      ...result,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/cashier/receipt-bank-accounts
 * Lists only the bank account options needed to issue a non-cash receipt.
 */
router.get('/receipt-bank-accounts', requirePermission('cashier', 'create'), async (req, res, next) => {
  try {
    const dealershipId = await getReceiptDealership(req);
    const bankAccounts = await listReceiptBankAccounts(dealershipId);
    res.json({ success: true, bankAccounts });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/cashier/bank-accounts
 * Lists dealership bank accounts with live ledger balance.
 */
router.get('/bank-accounts', requirePermission('accounts', 'view'), async (req, res, next) => {
  try {
    const dealershipId = await getReceiptDealership(req);
    const bankAccounts = await listBankAccounts(dealershipId);

    res.json({
      success: true,
      total: bankAccounts.length,
      bankAccounts,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/cashier/bank-transactions
 * Lists bank register transactions.
 */
router.get('/bank-transactions', requirePermission('accounts', 'view'), async (req, res, next) => {
  try {
    const dealershipId = await getReceiptDealership(req);
    const { bankAccountId, reconciled, limit, offset } = req.query;

    const transactions = await listBankTransactions({
      dealershipId,
      bankAccountId,
      reconciled,
      limit,
      offset,
    });

    res.json({
      success: true,
      total: transactions.length,
      transactions,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/cashier/bank-transactions/:id/reconcile
 * Marks a bank transaction as reconciled.
 */
router.post('/bank-transactions/:id/reconcile', requirePermission('accounts', 'approve'), async (req, res, next) => {
  try {
    const dealershipId = await getReceiptDealership(req);

    const transaction = await reconcileBankTransaction({
      transactionId: req.params.id,
      dealershipId,
      user: req.user,
    });

    res.json({
      success: true,
      message: 'Transaction marked as reconciled',
      transaction,
    });
  } catch (err) {
    next(err);
  }
});

// Account-manager settlement remains separate from cashier collection.
router.get('/bank-settlements/pending', requirePermission('accounts', 'approve'), async (req, res, next) => {
  try {
    if (!req.membership || req.membership.isPlatformAdmin || !req.dealershipId) throw new ForbiddenError('Active business membership required.');
    res.json({ items: await listUnsettledPosPayments(cashierContext(req)) });
  } catch (err) { next(err); }
});
router.post('/bank-settlements', requirePermission('accounts', 'approve'), async (req, res, next) => {
  try {
    if (!req.membership || req.membership.isPlatformAdmin || !req.dealershipId) throw new ForbiddenError('Active business membership required.');
    res.status(201).json({ success: true, settlement: await settlePosPayment(cashierContext(req), req.body || {}) });
  } catch (err) { next(err); }
});

const db = { query };
const read = requirePermission('cashier', 'view');
const collect = [requirePermission('cashier', 'create'), requirePermission('payments', 'create')];
const review = requirePermission('cashier_review', 'view');
const canReview = (req) => Boolean(req.membership?.isSuper || req.membership?.actions?.cashier_review?.view);
const wrap = (handler) => (req, res) => handler(cashierContext(req), req, res);
const sendItems = (res, rows) => res.json({ items: rows });

const workspace = Router();
router.use('/workspace', workspace);
workspace.use((req, res, next) => {
  if (!req.membership || req.membership.isPlatformAdmin) {
    return next(new ForbiddenError('An active business membership is required for cashier operations.'));
  }
  next();
});

workspace.get('/', read, wrap(async (ctx, req, res) => {
  const [business, registers, session] = await Promise.all([
    query('SELECT name, currency_code, timezone FROM workshops WHERE id = $1', [ctx.workshopId]),
    query(
      `SELECT r.id, r.code, r.name, EXISTS (SELECT 1 FROM cashier_sessions s WHERE s.register_id = r.id
        AND s.workshop_id = r.workshop_id AND s.closed_at IS NULL) AS occupied
       FROM cash_registers r WHERE r.workshop_id = $1 AND r.active ORDER BY r.code`, [ctx.workshopId]
    ),
    getSession(ctx),
  ]);
  res.json({ business: business.rows[0], employee: req.user.fullName, session, registers: registers.rows });
}));

workspace.post('/registers', requirePermission('cashier_review', 'approve'), wrap(async (ctx, req, res) => {
  const code = requiredText(req.body.code, 'Register code', 1, 20).toUpperCase();
  const name = requiredText(req.body.name, 'Register name', 1, 100);
  const register = await withTransaction(async (client) => {
    const { rows: [created] } = await client.query(
      'INSERT INTO cash_registers (workshop_id, code, name) VALUES ($1,$2,$3) RETURNING id, code, name',
      [ctx.workshopId, code, name]
    );
    await auditCashier(client, ctx, 'CASHIER_REGISTER_CREATED', 'cash_register', created.id, { code, name });
    return created;
  });
  res.status(201).json(register);
}));

workspace.post('/sessions', requirePermission('cashier', 'create'), wrap(async (ctx, req, res) => {
  res.status(201).json(await openSession(ctx, req.body));
}));
workspace.get('/sessions', read, wrap(async (ctx, req, res) => {
  const { rows } = await query(
    `SELECT s.*, c.expected_cash, c.counted_cash, c.variance, a.status AS approval_status
     FROM cashier_sessions s LEFT JOIN LATERAL (
       SELECT * FROM cashier_closings WHERE session_id = s.id ORDER BY revision DESC LIMIT 1
     ) c ON true LEFT JOIN approval_requests a ON a.id = c.approval_id AND a.dealership_id = $2
     WHERE s.workshop_id = $1 AND ($3 OR s.cashier_id = $4)
     ORDER BY s.opened_at DESC, s.id LIMIT 50 OFFSET $5`, [ctx.workshopId, ctx.dealershipId, canReview(req), ctx.actorId, offset(req)]
  );
  sendItems(res, rows);
}));
workspace.get('/sessions/:id', read, wrap(async (ctx, req, res) => {
  res.json(await getSession(ctx, req.params.id, canReview(req)));
}));
workspace.post('/sessions/:id/close', requirePermission('cashier', 'edit'), wrap(async (ctx, req, res) => {
  res.json(await closeSession(ctx, req.params.id, req.body));
}));

workspace.get('/invoices', read, requirePermission('invoices', 'view'), wrap(async (ctx, req, res) => {
  sendItems(res, await invoiceQueue(db, ctx, typeof req.query.q === 'string' ? req.query.q : ''));
}));
workspace.get('/invoices/:id', read, requirePermission('invoices', 'view'), wrap(async (ctx, req, res) => {
  res.json(await invoiceDetails(db, ctx, req.params.id));
}));
workspace.post('/invoices/:id/checkout', ...collect, wrap(async (ctx, req, res) => {
  res.status(201).json(await checkout(ctx, req.body, { invoiceId: req.params.id }));
}));

workspace.get('/pos', read, requirePermission('counter_sales', 'create'), wrap(async (ctx, req, res) => {
  const requestedLocation = typeof req.query.locationId === 'string' && req.query.locationId ? req.query.locationId : null;
  const search = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
  const category = typeof req.query.category === 'string' ? req.query.category.slice(0, 60) : '';
  const barcode = typeof req.query.barcode === 'string' ? req.query.barcode.trim().slice(0, 120) : '';
  const ids = typeof req.query.ids === 'string' ? req.query.ids.split(',').slice(0, 100).filter(
    (id) => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)
  ) : [];
  const customer = typeof req.query.customer === 'string' ? req.query.customer.trim().slice(0, 120) : '';
  const { rows: locations } = await query(
    `SELECT id, code, name FROM inventory_locations WHERE dealership_id = $1 AND (workshop_id = $2 OR workshop_id IS NULL)
     AND is_active AND type NOT IN ('quarantine','transit') ORDER BY (type = 'main') DESC, code`,
    [ctx.dealershipId, ctx.workshopId]
  );
  if (requestedLocation && !locations.some((location) => location.id === requestedLocation)) throw new NotFoundError('Selling location');
  const locationId = requestedLocation || locations[0]?.id || null;
  const [parts, customers, categories] = await Promise.all([
    query(
      `SELECT p.id, p.name, p.sku, p.oem_number, p.barcode, p.category, p.unit, p.selling_price,
         greatest(s.qty_on_hand - s.qty_reserved, 0) AS available
       FROM part_location_stocks s JOIN parts p ON p.id = s.part_id AND p.dealership_id = s.dealership_id
       WHERE s.dealership_id = $1 AND s.location_id = $2 AND p.status = 'active'
         AND concat_ws(' ', p.name, p.sku, p.oem_number, p.barcode) ILIKE '%' || $3 || '%'
         AND ($4 = '' OR p.category = $4) AND ($5 = '' OR p.barcode = $5)
         AND (cardinality($6::uuid[]) = 0 OR p.id = ANY($6))
       ORDER BY (s.qty_on_hand > s.qty_reserved) DESC, p.name, p.id LIMIT 100`, [ctx.dealershipId, locationId, search, category, barcode, ids]
    ),
    customer.length < 2 ? { rows: [] } : query(
      `SELECT id, full_name, phone FROM customers WHERE workshop_id = $1
       AND concat_ws(' ', full_name, phone) ILIKE '%' || $2 || '%' ORDER BY full_name, id LIMIT 20`,
      [ctx.workshopId, customer]
    ),
    query(`SELECT DISTINCT p.category FROM parts p JOIN part_location_stocks s ON s.part_id = p.id
      WHERE s.dealership_id = $1 AND p.dealership_id = $1 AND s.location_id = $2 AND p.status = 'active' ORDER BY p.category`,
      [ctx.dealershipId, locationId]),
  ]);
  res.json({ locations, locationId, parts: parts.rows, customers: customers.rows, categories: categories.rows.map((row) => row.category) });
}));
workspace.post('/pos/checkout', ...collect, requirePermission('counter_sales', 'create'), wrap(async (ctx, req, res) => {
  res.status(201).json(await checkout(ctx, req.body, { direct: true }));
}));

workspace.get('/pending', read, wrap(async (ctx, req, res) => {
  const { rows } = await query(
    `SELECT p.*, i.reference AS invoice_reference, s.cashier_name, r.receipt_number
     FROM cashier_pending_payments p JOIN invoices i ON i.id = p.invoice_id AND i.workshop_id = p.workshop_id
     JOIN cashier_sessions s ON s.id = p.session_id AND s.workshop_id = p.workshop_id
     LEFT JOIN pos_checkout_receipts r ON r.id = p.receipt_id AND r.workshop_id = p.workshop_id
     WHERE p.workshop_id = $1 AND ($2 OR p.cashier_id = $3)
     ORDER BY (p.status = 'pending') DESC, p.created_at DESC, p.id LIMIT 50 OFFSET $4`,
    [ctx.workshopId, canReview(req), ctx.actorId, offset(req)]
  );
  sendItems(res, rows);
}));
workspace.post('/pending/:id/decide', requirePermission('cashier_review', 'approve'), wrap(async (ctx, req, res) => {
  res.json(await decidePendingPayment(ctx, req.params.id, req.body));
}));

const receiptSelect = `
  SELECT r.id, r.receipt_number, r.amount, r.remaining_balance, r.snapshot, r.issued_at,
    CASE WHEN coalesce(correction.total, 0) = 0 THEN 'confirmed'
         WHEN correction.total = r.amount THEN 'corrected' ELSE 'partially_corrected' END AS status
  FROM pos_checkout_receipts r LEFT JOIN LATERAL (
    SELECT sum(cr.amount) AS total FROM payments p
    JOIN cashier_requests cr ON cr.payment_id = p.id AND cr.workshop_id = p.workshop_id
    JOIN cashier_effects ef ON ef.request_id = cr.id AND ef.workshop_id = cr.workshop_id
    WHERE p.receipt_id = r.id AND p.workshop_id = r.workshop_id
  ) correction ON true
  WHERE r.workshop_id = $1 AND ($2 OR r.cashier_id = $3)`;

function offset(req) {
  const page = Number(req.query.page ?? 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 20000) throw new ValidationError('Choose a valid page number.');
  return (page - 1) * 50;
}

function historyFilters(req, params) {
  const filters = req.query;
  const clauses = [];
  const add = (key, expression, validate = () => true) => {
    const value = filters[key];
    if (value === undefined || value === '') return;
    if (typeof value !== 'string' || value.length > 120 || !validate(value)) throw new ValidationError(`Invalid ${key} filter.`);
    params.push(value);
    clauses.push(expression.replaceAll('?', `$${params.length}`));
  };
  const date = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  add('from', "(r.issued_at AT TIME ZONE coalesce(r.snapshot->>'timezone','Asia/Karachi'))::date >= ?::date", date);
  add('to', "(r.issued_at AT TIME ZONE coalesce(r.snapshot->>'timezone','Asia/Karachi'))::date <= ?::date", date);
  add('reference', "concat_ws(' ', r.receipt_number, r.snapshot->>'invoiceReference', r.snapshot->>'sourceReference') ILIKE '%' || ? || '%'");
  add('customer', "r.snapshot->>'customer' ILIKE '%' || ? || '%'");
  add('source', "r.snapshot->>'source' = ?", (value) => ['invoice', 'service', 'counter_sale'].includes(value));
  add('method', "EXISTS (SELECT 1 FROM payments p WHERE p.receipt_id = r.id AND p.workshop_id = r.workshop_id AND p.payment_method = ?)", (value) => paymentMethods.includes(value));
  add('status', `(CASE WHEN coalesce(correction.total, 0) = 0 THEN 'confirmed'
    WHEN correction.total = r.amount THEN 'corrected' ELSE 'partially_corrected' END) = ?`,
    (value) => ['confirmed', 'corrected', 'partially_corrected'].includes(value));
  if (canReview(req)) add('cashier', "r.snapshot->>'cashier' ILIKE '%' || ? || '%'");
  return clauses.length ? ` AND ${clauses.join(' AND ')}` : '';
}

workspace.get('/receipts', read, requirePermission('payments', 'view'), wrap(async (ctx, req, res) => {
  const params = [ctx.workshopId, canReview(req), ctx.actorId];
  const filters = historyFilters(req, params);
  params.push(offset(req));
  const { rows } = await query(
    `${receiptSelect}${filters} ORDER BY r.issued_at DESC, r.id LIMIT 50 OFFSET $${params.length}`, params
  );
  sendItems(res, rows);
}));
workspace.get('/receipts/:id', read, requirePermission('payments', 'view'), wrap(async (ctx, req, res) => {
  const { rows: [receipt] } = await query(`${receiptSelect} AND (r.id::text = $4 OR r.receipt_number = $4)`,
    [ctx.workshopId, canReview(req), ctx.actorId, req.params.id]);
  if (!receipt) throw new NotFoundError('Receipt');
  const { rows: payments } = await query(
    `SELECT p.id, p.amount, p.payment_method, p.reference_num, p.cash_tendered, p.cash_change,
       coalesce((SELECT sum(cr.amount) FROM cashier_requests cr JOIN cashier_effects ef ON ef.request_id = cr.id
         WHERE cr.payment_id = p.id AND cr.workshop_id = p.workshop_id),0) AS corrected
     FROM payments p WHERE p.workshop_id = $1 AND p.receipt_id = $2 ORDER BY p.payment_method, p.id`, [ctx.workshopId, receipt.id]
  );
  res.json({ ...receipt, payments });
}));

workspace.get('/requests', read, wrap(async (ctx, req, res) => {
  const { rows } = await query(
    `SELECT cr.*, coalesce(r.snapshot->>'invoiceReference', i.reference) AS invoice_reference,
       p.payment_method, p.reference_num, r.receipt_number, u.full_name AS requester,
       CASE WHEN e.id IS NOT NULL THEN 'completed' ELSE a.status END AS status, a.decision_reason,
       a.decided_at, d.full_name AS decider, e.id AS effect_id, e.applied_at, e.execution_reference
     FROM cashier_requests cr JOIN approval_requests a ON a.id = cr.approval_id AND a.dealership_id = $2
     JOIN users u ON u.id = cr.requested_by LEFT JOIN users d ON d.id = a.decided_by
     LEFT JOIN cashier_effects e ON e.request_id = cr.id AND e.workshop_id = cr.workshop_id
     LEFT JOIN payments p ON p.id = cr.payment_id AND p.workshop_id = cr.workshop_id
     LEFT JOIN invoices i ON i.id = p.invoice_id AND i.workshop_id = p.workshop_id
     LEFT JOIN pos_checkout_receipts r ON r.id = p.receipt_id AND r.workshop_id = p.workshop_id
     WHERE cr.workshop_id = $1 AND ($3 OR cr.requested_by = $4)
     ORDER BY cr.created_at DESC, cr.id LIMIT 50 OFFSET $5`, [ctx.workshopId, ctx.dealershipId, canReview(req), ctx.actorId, offset(req)]
  );
  sendItems(res, rows);
}));
function requestPermission(req, res, next) {
  const resource = ['cash_in', 'cash_out'].includes(req.body.kind) ? 'cashier_movements' : 'cashier_corrections';
  requirePermission(resource, 'create')(req, res, next);
}
workspace.post('/requests', read, requestPermission, wrap(async (ctx, req, res) => {
  res.status(201).json(await requestCorrection(ctx, req.body));
}));
workspace.post('/requests/:id/execute', requirePermission('cashier', 'create'), wrap(async (ctx, req, res) => {
  const { rows: [request] } = await query('SELECT kind FROM cashier_requests WHERE workshop_id = $1 AND id = $2',
    [ctx.workshopId, req.params.id]);
  if (!request) throw new NotFoundError('Correction request');
  const resource = request.kind.startsWith('cash_') ? 'cashier_movements' : 'cashier_corrections';
  await new Promise((resolve, reject) => requirePermission(resource, 'create')(req, res, (err) => err ? reject(err) : resolve()));
  res.json(await executeCorrection(ctx, req.params.id, req.body, canReview(req)));
}));

workspace.get('/journal', review, wrap(async (ctx, req, res) => {
  const { rows } = await query(
    `SELECT j.*, d.name AS debit_name, c.name AS credit_name, i.reference AS invoice_reference
     FROM finance_cashier_journal j JOIN finance_cashier_accounts d ON d.code = j.debit_account
     JOIN finance_cashier_accounts c ON c.code = j.credit_account
     LEFT JOIN invoices i ON i.id = j.invoice_id AND i.workshop_id = j.workshop_id
     WHERE j.workshop_id = $1 ORDER BY j.posted_at DESC, j.id LIMIT 50 OFFSET $2`, [ctx.workshopId, offset(req)]
  );
  sendItems(res, rows);
}));

export default router;

