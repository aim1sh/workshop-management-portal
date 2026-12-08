import { Router } from 'express';
import {
  getChartOfAccounts,
  listJournalEntries,
  getJournalEntryById,
  postJournalEntry,
  getTaxRules,
  updateTaxRule,
  getAccountingPeriods,
  closeAccountingPeriod,
  createAccountingPeriod,
} from './ledgerService.js';
import {
  getTrialBalance,
  getProfitAndLoss,
  getBalanceSheet,
  getSubledgerStatement,
} from './reportingService.js';
import {
  requestCreditClearance,
  approveCreditClearance,
  listCreditClearances,
} from './creditClearanceService.js';
import { DEFAULT_WORKSHOP_ID, requirePermission } from '../../middleware/auth.js';

const router = Router();

/**
 * GET /api/accounts/chart-of-accounts
 * Retrieves the Chart of Accounts tree or list for the active dealership.
 * Supports filtering by category/type, search query, and inclusion of inactive accounts.
 */
router.get('/chart-of-accounts', requirePermission('accounts', 'view'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
    const { search, type, category, includeInactive } = req.query;

    const accounts = await getChartOfAccounts(dealershipId, {
      search,
      type,
      category,
      includeInactive: includeInactive === 'true',
    });

    res.json({
      success: true,
      dealershipId,
      total: accounts.length,
      accounts,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/accounts/journal-entries
 * Lists journal entries with pagination and filters.
 */
router.get('/journal-entries', requirePermission('accounts', 'view'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
    const { departmentCode, startDate, endDate, referenceType, search, limit, offset } = req.query;

    const entries = await listJournalEntries({
      dealershipId,
      departmentCode,
      startDate,
      endDate,
      referenceType,
      search,
      limit,
      offset,
    });

    res.json({
      success: true,
      dealershipId,
      total: entries.length,
      entries,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/accounts/journal-entries/:id
 * Retrieves a single posted journal entry with lines.
 */
router.get('/journal-entries/:id', requirePermission('accounts', 'view'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
    const entry = await getJournalEntryById(req.params.id, dealershipId);

    res.json({
      success: true,
      entry,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/accounts/journal-entries
 * Posts a manual journal entry with double-entry balance validation.
 */
router.post('/journal-entries', requirePermission('accounts', 'create'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
    const departmentCode = req.body.departmentCode || req.departmentCode || 'DEP-ACC';
    const {
      entryDate,
      narration,
      lines,
      allowClosedPeriodOverride,
      overrideReason,
      referenceType = 'manual',
      referenceId = null,
    } = req.body;

    const postedEntry = await postJournalEntry({
      dealershipId,
      departmentCode,
      entryDate,
      referenceType,
      referenceId,
      narration,
      lines,
      user: req.user,
      allowClosedPeriodOverride,
      overrideReason,
      ipAddress: req.ip || req.connection?.remoteAddress,
    });

    res.status(201).json({
      success: true,
      message: 'Journal entry successfully posted',
      entry: postedEntry,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/accounts/tax-rules
 * Retrieves all organization tax rules.
 */
router.get('/tax-rules', requirePermission('accounts', 'view'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
    const taxRules = await getTaxRules(dealershipId);

    res.json({
      success: true,
      dealershipId,
      total: taxRules.length,
      taxRules,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /api/accounts/tax-rules/:id
 * Updates a tax rule's rate and active status.
 */
router.patch('/tax-rules/:id', requirePermission('accounts', 'edit'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
    const { tax_rate_percent, is_active } = req.body;

    const updated = await updateTaxRule(req.params.id, dealershipId, {
      tax_rate_percent,
      is_active,
    });

    res.json({
      success: true,
      message: 'Tax rule updated',
      taxRule: updated,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/accounts/periods
 * Retrieves accounting periods.
 */
router.get('/periods', requirePermission('accounts', 'view'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
    const periods = await getAccountingPeriods(dealershipId);

    res.json({
      success: true,
      periods,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/accounts/periods
 * Creates a new accounting period.
 */
router.post('/periods', requirePermission('accounts', 'create'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
    const { periodName, startDate, endDate } = req.body;

    const period = await createAccountingPeriod({
      dealershipId,
      periodName,
      startDate,
      endDate,
    });

    res.status(201).json({
      success: true,
      period,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/accounts/periods/:id/close
 * Closes an accounting period.
 */
router.post('/periods/:id/close', requirePermission('accounts', 'approve'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
    const closed = await closeAccountingPeriod({
      dealershipId,
      periodId: req.params.id,
      user: req.user,
    });

    res.json({
      success: true,
      message: 'Accounting period closed',
      period: closed,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/accounts/reports/trial-balance
 * Generates double-entry Trial Balance from posted journal entries.
 */
router.get('/reports/trial-balance', requirePermission('accounts', 'view'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
    const { startDate, endDate } = req.query;

    const report = await getTrialBalance({
      dealershipId,
      startDate,
      endDate,
    });

    res.json({
      success: true,
      report,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/accounts/reports/profit-loss
 * Generates Departmental Profit & Loss statement.
 */
router.get('/reports/profit-loss', requirePermission('accounts', 'view'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
    const { startDate, endDate, departmentCode } = req.query;

    const report = await getProfitAndLoss({
      dealershipId,
      startDate,
      endDate,
      departmentCode,
    });

    res.json({
      success: true,
      report,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/accounts/reports/balance-sheet
 * Generates As-Of Balance Sheet with retained earnings.
 */
router.get('/reports/balance-sheet', requirePermission('accounts', 'view'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
    const { asOfDate } = req.query;

    const report = await getBalanceSheet({
      dealershipId,
      asOfDate,
    });

    res.json({
      success: true,
      report,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/accounts/reports/subledger
 * Generates Customer AR or Vendor AP running ledger statement.
 */
router.get('/reports/subledger', requirePermission('accounts', 'view'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
    const { accountCode, partyId, partyType, startDate, endDate } = req.query;

    const report = await getSubledgerStatement({
      dealershipId,
      accountCode: accountCode || '1050',
      partyId,
      partyType,
      startDate,
      endDate,
    });

    res.json({
      success: true,
      report,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/accounts/credit-clearances
 * Lists credit clearances for vehicle release with outstanding balances.
 */
router.get('/credit-clearances', requirePermission('accounts', 'view'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
    const { status, workOrderId } = req.query;

    const clearances = await listCreditClearances({
      dealershipId,
      status,
      workOrderId,
    });

    res.json({
      success: true,
      total: clearances.length,
      clearances,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/accounts/credit-clearances
 * Submits a credit clearance request for an unpaid work order.
 */
router.post('/credit-clearances', requirePermission('accounts', 'create'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
    const { customerId, workOrderId, invoiceId, creditAmount, postDatedChequeRef, chequeDueDate, justification } = req.body;

    const clearance = await requestCreditClearance({
      dealershipId,
      customerId,
      workOrderId,
      invoiceId,
      creditAmount,
      postDatedChequeRef,
      chequeDueDate,
      justification,
      user: req.user,
    });

    res.status(201).json({
      success: true,
      message: 'Credit clearance request submitted for Director authorization',
      clearance,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/accounts/credit-clearances/:id/approve
 * Director authorization for vehicle release with post-dated cheque or credit.
 */
router.post('/credit-clearances/:id/approve', requirePermission('accounts', 'approve'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;

    const clearance = await approveCreditClearance({
      clearanceId: req.params.id,
      dealershipId,
      user: req.user,
    });

    res.json({
      success: true,
      message: 'Credit clearance authorized by Managing Director',
      clearance,
    });
  } catch (err) {
    next(err);
  }
});

export default router;

