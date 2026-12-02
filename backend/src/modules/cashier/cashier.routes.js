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
import { DEFAULT_WORKSHOP_ID, requirePermission } from '../../middleware/auth.js';
import { query } from '../../shared/db.js';
import { ForbiddenError } from '../../shared/errors.js';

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
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
    const { openingCash, terminalId } = req.body;

    const session = await openCashierSession({
      dealershipId,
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
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;

    const session = await getCurrentCashierSession({
      dealershipId,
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
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
    const { status, limit = 50, offset = 0 } = req.query;

    let sql = `
      SELECT s.*, u.full_name as cashier_name, r.full_name as reconciled_by_name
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
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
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
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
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
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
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
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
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
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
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
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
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
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;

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
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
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
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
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
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;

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

export default router;

