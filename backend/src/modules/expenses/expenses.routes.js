import { Router } from 'express';
import {
  recordExpense,
  approveExpense,
  rejectExpense,
  settleVendorBill,
  listExpenses,
  listVendorPayables,
} from './expensesService.js';
import { DEFAULT_WORKSHOP_ID, requirePermission } from '../../middleware/auth.js';

const router = Router();

/**
 * GET /api/expenses
 * Retrieves expenses for the active dealership.
 */
router.get('/', requirePermission('expenses', 'view'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
    const { status, departmentCode, vendorId, limit, offset } = req.query;

    const expenses = await listExpenses({
      dealershipId,
      status,
      departmentCode,
      vendorId,
      limit,
      offset,
    });

    res.json({
      success: true,
      dealershipId,
      total: expenses.length,
      expenses,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/expenses
 * Records an operating expense / vendor bill with tiered approval checks.
 */
router.post('/', requirePermission('expenses', 'create'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const departmentCode = req.body.departmentCode || req.departmentCode || 'DEP-ACC';
    const {
      categoryId,
      vendorId,
      reference,
      description,
      amount,
      expenseDate,
      notes,
      expenseAccountId,
    } = req.body;

    const expense = await recordExpense({
      dealershipId,
      workshopId,
      departmentCode,
      categoryId,
      vendorId,
      reference,
      description,
      amount,
      expenseDate,
      notes,
      user: req.user,
      expenseAccountId,
    });

    res.status(201).json({
      success: true,
      message: expense.status === 'approved' ? 'Expense recorded and approved' : 'Expense recorded and submitted for approval',
      expense,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/expenses/:id/approve
 * Approves a pending expense claim with strict anti-self-approval enforcement.
 */
router.post('/:id/approve', requirePermission('expenses', 'approve'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
    const { notes } = req.body;

    const result = await approveExpense({
      expenseId: req.params.id,
      dealershipId,
      user: req.user,
      notes,
    });

    res.json({
      success: true,
      message: 'Expense approved and accrual journal entry posted',
      ...result,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/expenses/:id/reject
 * Rejects a pending expense claim with a mandatory reason.
 */
router.post('/:id/reject', requirePermission('expenses', 'approve'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
    const { reason } = req.body;

    const result = await rejectExpense({
      expenseId: req.params.id,
      dealershipId,
      user: req.user,
      reason,
    });

    res.json({
      success: true,
      message: 'Expense claim rejected',
      expense: result,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/expenses/payables
 * Retrieves vendor payables subledger items.
 */
router.get('/payables', requirePermission('expenses', 'view'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
    const { status, vendorId, limit, offset } = req.query;

    const payables = await listVendorPayables({
      dealershipId,
      status,
      vendorId,
      limit,
      offset,
    });

    res.json({
      success: true,
      dealershipId,
      total: payables.length,
      payables,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/expenses/payables/:id/settle
 * Settles a vendor payable bill (Dr AP 2010, Cr Bank 1012 or Safe 1010).
 */
router.post('/payables/:id/settle', requirePermission('expenses', 'approve'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
    const { paymentAmount, paymentMethod, bankAccountId, notes } = req.body;

    const result = await settleVendorBill({
      payableId: req.params.id,
      dealershipId,
      paymentAmount,
      paymentMethod,
      bankAccountId,
      user: req.user,
      notes,
    });

    res.json({
      success: true,
      message: 'Vendor bill settled successfully',
      ...result,
    });
  } catch (err) {
    next(err);
  }
});

export default router;

