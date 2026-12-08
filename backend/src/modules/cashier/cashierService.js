import { once } from './cashierData.js';
import { getDrawerTotals } from './drawerTotals.js';
/**
 * Cashier Shift Management & Multi-Source Receipts Service (Phase 1 WP-3, 4, 5).
 * Enforces atomic sequential receipts (PP-REC), drawer cash calculations from durable records,
 * cash denomination counting, variance approval workflow, contextual reversals, and bank reconciliation.
 */

import { AppError } from '../../shared/errors.js';
import { query, withTransaction } from '../../shared/db.js';
import { getNextSequence } from '../../shared/sequence.js';
import { toMinorUnits, fromMinorUnits, postSynchronousJournalEntry, normalizeDate } from '../accounts/ledgerService.js';
import { DEFAULT_WORKSHOP_ID } from '../../middleware/auth.js';

/**
 * Helper to fetch chart of accounts ID by account_code.
 */
async function getAccountIdByCode(client, dealershipId, code) {
  const { rows } = await client.query(
    `SELECT id, account_code, account_name, is_active 
     FROM chart_of_accounts 
     WHERE dealership_id = $1 AND account_code = $2`,
    [dealershipId, code]
  );
  if (rows.length === 0) {
    throw new AppError('ACCOUNT_NOT_FOUND', `Chart of Accounts code '${code}' not found for dealership`, 500);
  }
  return rows[0].id;
}

// ============================================================================
// 1. Shift Sessions & Drawer Tracking
// ============================================================================

/**
 * Opens a new cashier shift session (TASK-3.2.1 / REQ-CSH-01).
 */
export async function openCashierSession({
  dealershipId = DEFAULT_WORKSHOP_ID,
  cashierId,
  workshopId,
  openingCash,
  terminalId = 'TERM-01',
}) {
  if (!cashierId) {
    throw new AppError('UNAUTHENTICATED', 'Cashier user context is required', 401);
  }

  const openingPaisa = toMinorUnits(openingCash);
  const openingStr = fromMinorUnits(openingPaisa);

  return withTransaction(async (client) => {
    // Check if cashier already has an active open session
    const { rows: activeRows } = await client.query(
      `SELECT id, session_number, opened_at FROM cashier_sessions WHERE cashier_id = $1 AND status = 'open'`,
      [cashierId]
    );

    if (activeRows.length > 0) {
      throw new AppError(
        'SESSION_ALREADY_OPEN',
        `Cashier already has an active open shift (${activeRows[0].session_number}). Close the current shift before opening a new one.`,
        409
      );
    }

    const sessionNumber = await getNextSequence({
      dealershipId,
      departmentCode: 'DEP-ACC',
      documentType: 'cashier_session',
      client,
    });

    const { rows: sessionRows } = await client.query(
      `INSERT INTO cashier_sessions (
         dealership_id, session_number, cashier_id, terminal_id,
         opening_cash, expected_cash, status, workshop_id, register_name, cashier_name, business_name
       ) SELECT $1, $2, $3, $4, $5, $5, 'open', w.id, $4, u.full_name, w.name
         FROM workshops w JOIN workshop_memberships m ON m.workshop_id=w.id AND m.is_active
         JOIN users u ON u.id=m.user_id AND u.is_active
         WHERE w.id=$6 AND w.dealership_id=$1 AND u.id=$3
       RETURNING *`,
      [dealershipId, sessionNumber, cashierId, terminalId, openingStr, workshopId]
    );

    if (!sessionRows.length) throw new AppError('FORBIDDEN', 'Active workshop membership required', 403);
    return sessionRows[0];
  });
}

/**
 * Retrieves the currently active cashier shift with real-time expected cash calculation.
 */
export async function getCurrentCashierSession({
  dealershipId = DEFAULT_WORKSHOP_ID,
  cashierId,
  workshopId,
}) {
  const { rows: sessionRows } = await query(
    `SELECT s.*, u.full_name as cashier_name
     FROM cashier_sessions s
     JOIN users u ON u.id = s.cashier_id
     WHERE s.dealership_id = $1 AND s.cashier_id = $2 AND s.workshop_id = $3 AND s.status = 'open'
     ORDER BY s.opened_at DESC LIMIT 1`,
    [dealershipId, cashierId, workshopId]
  );

  if (sessionRows.length === 0) {
    return null;
  }

  const session = sessionRows[0];

  const totals = await getDrawerTotals({ query }, session);
  return {
    ...session,
    expected_cash: totals.expected_cash,
    total_cash_receipts: totals.cash_receipts,
    total_digital_receipts: totals.non_cash,
    total_payouts: fromMinorUnits(toMinorUnits(totals.legacy_payouts) + toMinorUnits(totals.cash_out) + toMinorUnits(totals.cash_refunds)),
    receipt_count: totals.receipt_count,
    payout_count: totals.payout_count,
  };
}

/**
 * Issues an authorized cashier drawer payout (TASK-3.2.1 / REQ-CSH-02).
 */
export async function recordCashierPayout({
  dealershipId = DEFAULT_WORKSHOP_ID,
  sessionId,
  payoutType, // 'expense_settlement', 'cash_refund', 'safe_drop'
  amount,
  recipientName,
  referenceType = null,
  referenceId = null,
  user,
}) {
  if (!user || !user.id) {
    throw new AppError('UNAUTHENTICATED', 'User context is required', 401);
  }
  if (!recipientName || !String(recipientName).trim()) {
    throw new AppError('INVALID_INPUT', 'Recipient name is required', 400);
  }

  const amountPaisa = toMinorUnits(amount);
  if (amountPaisa <= 0n) {
    throw new AppError('INVALID_MONETARY_BOUNDS', 'Payout amount must be greater than zero', 400);
  }
  const amountStr = fromMinorUnits(amountPaisa);

  return withTransaction(async (client) => {
    // 1. Verify session is active
    const { rows: sessionRows } = await client.query(
      `SELECT * FROM cashier_sessions WHERE id = $1 AND dealership_id = $2 AND cashier_id=$3 AND status = 'open' FOR UPDATE`,
      [sessionId, dealershipId, user.id]
    );

    if (sessionRows.length === 0) {
      throw new AppError('NO_ACTIVE_SESSION', 'An active open cashier shift session is required for drawer payouts', 422);
    }

    // 2. Generate payout reference
    const payoutNumber = await getNextSequence({
      dealershipId,
      departmentCode: 'DEP-ACC',
      documentType: 'cashier_payout',
      client,
    });

    // 3. Determine double-entry accounts
    const cashDrawerAccId = await getAccountIdByCode(client, dealershipId, '1011'); // Cash Drawer
    let debitAccountId;

    if (payoutType === 'safe_drop') {
      debitAccountId = await getAccountIdByCode(client, dealershipId, '1010'); // Safe Cash
    } else if (payoutType === 'cash_refund') {
      debitAccountId = await getAccountIdByCode(client, dealershipId, '1050'); // Accounts Receivable
    } else {
      // Default expense settlement -> Workshop Supplies or General Expense
      debitAccountId = await getAccountIdByCode(client, dealershipId, '6020'); // Workshop Supplies
    }

    // 4. Post synchronous balanced GL entry: Debit DebitAccount, Credit Cash Drawer (1011)
    const journalEntry = await postSynchronousJournalEntry(client, {
      dealershipId,
      departmentCode: 'DEP-ACC',
      entryDate: normalizeDate(new Date()),
      referenceType: 'cashier_payout',
      referenceId: sessionId,
      narration: `Cashier Payout [${payoutNumber}]: ${payoutType} to ${recipientName}`,
      user,
      lines: [
        { accountId: debitAccountId, debitAmount: amountStr, creditAmount: '0.00', description: `Payout: ${payoutType}` },
        { accountId: cashDrawerAccId, debitAmount: '0.00', creditAmount: amountStr, description: `Cashier Drawer Payout ${payoutNumber}` },
      ],
    });

    // 5. Insert durable cashier payout record
    const { rows: payoutRows } = await client.query(
      `INSERT INTO cashier_payouts (
         dealership_id, session_id, payout_number, payout_type,
         reference_type, reference_id, amount, recipient_name,
         journal_entry_id, created_by
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [
        dealershipId,
        sessionId,
        payoutNumber,
        payoutType,
        referenceType,
        referenceId,
        amountStr,
        recipientName.trim(),
        journalEntry.id,
        user.id,
      ]
    );

    return {
      payout: payoutRows[0],
      journalEntry,
    };
  });
}

// ============================================================================
// 2. Multi-Source Multi-Instrument Receipts
// ============================================================================

/**
 * Issues an immutable, sequential money receipt (TASK-4.1.1 / REQ-CSH-04, 05, 06).
 */
export async function issueCashierReceipt({
  dealershipId = DEFAULT_WORKSHOP_ID,
  sessionId = null,
  workshopId,
  payerId = null,
  customerName = 'Walk-in Customer',
  departmentCode = 'DEP-ACC',
  sourceType = 'mechanical_invoice',
  sourceId = null,
  amount,
  paymentMethod = 'cash', // 'cash', 'pay_order', 'bank_draft', 'ibft', 'card'
  instrumentReference = null,
  bankAccountId = null,
  bankName = null,
  bankBranch = null,
  notes = null,
  user,
  idempotencyKey = null,
}) {
  if (!user || !user.id) {
    throw new AppError('UNAUTHENTICATED', 'User context is required', 401);
  }

  const amountPaisa = toMinorUnits(amount);
  if (amountPaisa <= 0n) {
    throw new AppError('INVALID_MONETARY_BOUNDS', 'Receipt amount must be greater than zero', 400);
  }
  const amountStr = fromMinorUnits(amountPaisa);

  return withTransaction(async (client) => {
    const perform = async () => {
      // 1. Get or verify cashier session
      let targetSessionId = sessionId;
      if (!targetSessionId) {
        const { rows: activeSessionRows } = await client.query(
          `SELECT id FROM cashier_sessions WHERE cashier_id = $1 AND status = 'open' LIMIT 1`,
          [user.id]
        );
        if (activeSessionRows.length === 0) {
          throw new AppError(
            'NO_ACTIVE_SHIFT',
            'Cannot issue receipts without an active open cashier shift session. Open a shift first.',
            422
          );
        }
        targetSessionId = activeSessionRows[0].id;
      }

      // Lock the same shift and invoice rows used by POS checkout.
      const { rows: [activeSession] } = await client.query(
        `SELECT id FROM cashier_sessions WHERE id = $1 AND dealership_id = $2
         AND cashier_id = $3 AND workshop_id=$4 AND status = 'open' FOR UPDATE`,
        [targetSessionId, dealershipId, user.id, workshopId]
      );
      if (!activeSession) throw new AppError('NO_ACTIVE_SHIFT', 'Use your own open shift', 409);
      if (!sourceId && ['mechanical_invoice','bnp_invoice','parts_counter'].includes(sourceType)) throw new AppError('INVALID_INVOICE','Select an issued invoice',422);
      if (sourceId && ['mechanical_invoice', 'bnp_invoice', 'parts_counter'].includes(sourceType)) {
        const { rows: [invoice] } = await client.query(
          `SELECT i.id, i.status, i.total, i.amount_paid,
            COALESCE((SELECT SUM(p.amount) FROM cashier_pending_payments p
              WHERE p.invoice_id=i.id AND p.status='pending'),0) AS reserved
           FROM invoices i JOIN workshops w ON w.id=i.workshop_id
           WHERE i.id=$1 AND w.dealership_id=$2 AND w.id=$3
             AND (SELECT count(*) FROM journal_entries j WHERE j.dealership_id=$2 AND j.reference_type='invoice' AND j.reference_id=i.id AND j.status='posted')=1 FOR UPDATE OF i`,
          [sourceId, dealershipId, workshopId]
        );
        if (!invoice || invoice.status !== 'issued') throw new AppError('INVALID_INVOICE','Use an issued invoice from this dealership',422);
        if (amountPaisa > toMinorUnits(invoice.total) - toMinorUnits(invoice.amount_paid) - toMinorUnits(invoice.reserved)) {
          throw new AppError('OVERPAYMENT','Receipt exceeds available invoice balance',409);
        }
      }

      // 2. Generate atomic sequential receipt reference: PP-REC-2026-XXXX
      const receiptNumber = await getNextSequence({
        dealershipId,
        departmentCode: 'DEP-ACC',
        documentType: 'money_receipt',
        client,
      });

      // 3. Determine double-entry debit & credit accounts
      let debitAccountId;
      let bankAccount = null;

      if (paymentMethod === 'cash') {
        debitAccountId = await getAccountIdByCode(client, dealershipId, '1011'); // Cash Drawer
      } else {
        if (!bankAccountId) {
          throw new AppError('BANK_ACCOUNT_REQUIRED', 'Select a deposit bank account for this receipt', 422);
        }
        const { rows } = await client.query(
          `SELECT b.id, b.gl_account_id, b.bank_name
           FROM bank_accounts b
           JOIN chart_of_accounts a ON a.id = b.gl_account_id AND a.dealership_id = b.dealership_id
           WHERE b.dealership_id = $1 AND b.is_active = TRUE AND a.is_active = TRUE AND b.id = $2`,
          [dealershipId, bankAccountId]
        );
        bankAccount = rows[0];
        if (!bankAccount) {
          throw new AppError('INVALID_BANK_ACCOUNT', 'Select an active deposit bank account for this dealership', 422);
        }
        debitAccountId = bankAccount.gl_account_id;
      }

      // Determine credit account based on source type
      let creditAccountId;
      if (sourceType === 'general_advance' || sourceType === 'sales_booking_deposit') {
        creditAccountId = await getAccountIdByCode(client, dealershipId, '2020'); // Customer Advance Deposits
      } else {
        creditAccountId = await getAccountIdByCode(client, dealershipId, '1050'); // Accounts Receivable - Customers
      }

      // 4. Synchronously post GL entry: Debit Cash/Bank, Credit AR/Advance
      const journalEntry = await postSynchronousJournalEntry(client, {
        dealershipId,
        departmentCode,
        entryDate: normalizeDate(new Date()),
        referenceType: 'cashier_receipt',
        referenceId: null, // will link after insert
        narration: `Receipt ${receiptNumber}: ${customerName} (${paymentMethod.toUpperCase()}) for ${sourceType}`,
        user,
        lines: [
          { accountId: debitAccountId, debitAmount: amountStr, creditAmount: '0.00', description: `Collection via ${paymentMethod}` },
          { accountId: creditAccountId, debitAmount: '0.00', creditAmount: amountStr, partyType: 'customer', partyId: payerId, description: `Receipt ${receiptNumber}` },
        ],
      });

      // 5. Insert immutable cashier receipt
      const { rows: receiptRows } = await client.query(
        `INSERT INTO cashier_receipts (
           dealership_id, session_id, receipt_number, payer_id, customer_name,
           department_code, source_type, source_id, amount, payment_method,
           instrument_reference, bank_account_id, bank_name, bank_branch,
           notes, status, created_by, journal_entry_id
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, 'issued', $16, $17)
         RETURNING *`,
        [
          dealershipId,
          targetSessionId,
          receiptNumber,
          payerId,
          customerName.trim(),
          departmentCode,
          sourceType,
          sourceId,
          amountStr,
          paymentMethod,
          instrumentReference,
          bankAccountId,
          bankName,
          bankBranch,
          notes,
          user.id,
          journalEntry.id,
        ]
      );
      const receipt = receiptRows[0];

      // 6. If bank/card, record in bank_transactions
      if (paymentMethod !== 'cash' && bankAccountId) {
        await client.query(
          `INSERT INTO bank_transactions (
             dealership_id, bank_account_id, transaction_date, instrument_type,
             instrument_reference, source_type, source_id, debit_amount, credit_amount, journal_entry_id
           ) VALUES ($1, $2, CURRENT_DATE, $3, $4, 'cashier_receipt', $5, $6, 0.00, $7)`,
          [
            dealershipId,
            bankAccountId,
            paymentMethod,
            instrumentReference || receiptNumber,
            receipt.id,
            amountStr,
            journalEntry.id,
          ]
        );
      }

      // 7. If linked to an invoice, update invoice payment status
      if (sourceId && ['mechanical_invoice', 'bnp_invoice', 'parts_counter'].includes(sourceType)) {
        await client.query(
          `UPDATE invoices
           SET amount_paid = amount_paid + $1,
               updated_at = NOW()
           WHERE id = $2`,
          [amountStr, sourceId]
        );
      }

      const response = {
        receipt,
        journalEntry,
      };

      return response;
    };
    if (!idempotencyKey) return perform();
    const prior = await client.query('SELECT 1 FROM idempotency_records WHERE key=$1', [idempotencyKey]);
    if (prior.rowCount) throw new AppError('RECEIPT_ALREADY_PROCESSED', 'This historical request has already been processed. Review the original receipt.', 409);
    return once(client, { workshopId, actorId: user.id }, idempotencyKey, {
      action: 'legacy_receipt', sessionId, payerId, customerName, departmentCode, sourceType,
      sourceId, amount: amountStr, paymentMethod, instrumentReference, bankAccountId, bankName, bankBranch, notes,
    }, perform);
  });
}

// ============================================================================
// 3. Shift Closing, Denomination Sheet & Discrepancy Approval
// ============================================================================

/**
 * Closes a cashier shift session (TASK-5.1.1 / DEC-07 / UX Denomination Sheet).
 */
export async function closeCashierSession({
  sessionId,
  dealershipId = DEFAULT_WORKSHOP_ID,
  actualCashCounted,
  denominationBreakdown = {},
  discrepancyReason = null,
  user,
}) {
  if (!user || !user.id) {
    throw new AppError('UNAUTHENTICATED', 'User context is required to close shift', 401);
  }

  const actualPaisa = toMinorUnits(actualCashCounted);
  const actualStr = fromMinorUnits(actualPaisa);

  return withTransaction(async (client) => {
    const { rows: sRows } = await client.query(
      `SELECT * FROM cashier_sessions WHERE id = $1 AND dealership_id = $2 FOR UPDATE`,
      [sessionId, dealershipId]
    );

    if (sRows.length === 0) {
      throw new AppError('NOT_FOUND', `Cashier session '${sessionId}' not found`, 404);
    }
    const session = sRows[0];

    if (session.status !== 'open') {
      throw new AppError('INVALID_STATE', `Session is already in '${session.status}' status`, 400);
    }

    if (session.cashier_id !== user.id) {
      throw new AppError('FORBIDDEN', 'Only the cashier who opened this shift may submit its closing count', 403);
    }
    const totals = await getDrawerTotals(client, session);
    if (totals.pending_count) {
      throw new AppError('PENDING_PAYMENTS', 'Resolve pending payments before closing the shift', 409);
    }
    const expectedStr = totals.expected_cash;
    const expectedPaisa = expectedStr.startsWith('-') ? -toMinorUnits(expectedStr.slice(1)) : toMinorUnits(expectedStr);
    const deltaPaisa = actualPaisa - expectedPaisa;
    const deltaStr = fromMinorUnits(deltaPaisa);

    // If balanced (delta == 0), close immediately
    if (deltaPaisa === 0n) {
      const { rows: closedRows } = await client.query(
        `UPDATE cashier_sessions
         SET closed_at = NOW(),
             expected_cash = $1,
             actual_cash = $2,
             discrepancy = 0.00,
             denomination_breakdown = $3,
             status = 'closed'
         WHERE id = $4
         RETURNING *`,
        [expectedStr, actualStr, JSON.stringify(denominationBreakdown), session.id]
      );

      return {
        session: closedRows[0],
        status: 'closed',
        variance: '0.00',
        message: 'Shift closed cleanly with zero cash discrepancy',
      };
    }

    // If variance exists (DEC-07):
    if (!discrepancyReason || String(discrepancyReason).trim().length < 10) {
      throw new AppError(
        'EXPLANATION_REQUIRED',
        'Mandatory explanation of at least 10 characters required for shift cash variance',
        400
      );
    }

    // Shift transitions to 'pending_approval' (requires Accounts Manager sign-off before closing & posting variance)
    const { rows: pendingRows } = await client.query(
      `UPDATE cashier_sessions
       SET closed_at = NOW(),
           expected_cash = $1,
           actual_cash = $2,
           discrepancy = $3,
           discrepancy_reason = $4,
           denomination_breakdown = $5,
           status = 'pending_approval'
       WHERE id = $6
       RETURNING *`,
      [
        expectedStr,
        actualStr,
        deltaStr,
        discrepancyReason.trim(),
        JSON.stringify(denominationBreakdown),
        session.id,
      ]
    );

    return {
      session: pendingRows[0],
      status: 'pending_approval',
      variance: deltaStr,
      message: `Shift recorded with variance of PKR ${deltaStr}. Awaiting Accounts Manager approval.`,
    };
  });
}

/**
 * Approves a shift discrepancy and posts variance GL entry to Cash Short/Over (5090).
 */
export async function approveCashierDiscrepancy({
  sessionId,
  dealershipId = DEFAULT_WORKSHOP_ID,
  user,
  notes = null,
}) {
  if (!user || !user.id) {
    throw new AppError('UNAUTHENTICATED', 'User context is required', 401);
  }

  return withTransaction(async (client) => {
    const { rows: sRows } = await client.query(
      `SELECT * FROM cashier_sessions WHERE id = $1 AND dealership_id = $2 FOR UPDATE`,
      [sessionId, dealershipId]
    );

    if (sRows.length === 0) {
      throw new AppError('NOT_FOUND', `Session '${sessionId}' not found`, 404);
    }
    const session = sRows[0];

    if (session.status !== 'pending_approval') {
      throw new AppError('INVALID_STATE', `Session is not pending approval (current: ${session.status})`, 400);
    }

    // POS closings use the common approval record. Do not post the same variance
    // again through the legacy manager action.
    const { rowCount: posClosing } = await client.query('SELECT 1 FROM cashier_closings WHERE session_id=$1 LIMIT 1', [session.id]);
    if (posClosing) throw new AppError('POS_APPROVAL_REQUIRED', 'Review this shift through the cashier closing approval request', 409);

    // Anti-self-approval: Cashier who submitted cannot approve their own shift discrepancy
    if (session.cashier_id === user.id) {
      throw new AppError(
        'ANTI_SELF_APPROVAL_VIOLATION',
        'Cashier cannot approve their own shift discrepancy. Accounts Manager required.',
        403
      );
    }

    const variance = String(session.discrepancy);
    const deltaPaisa = variance.startsWith('-') ? -toMinorUnits(variance.slice(1)) : toMinorUnits(variance);
    const absDeltaPaisa = deltaPaisa < 0n ? -deltaPaisa : deltaPaisa;
    const absDeltaStr = fromMinorUnits(absDeltaPaisa);

    const cashDrawerAccId = await getAccountIdByCode(client, dealershipId, '1011');
    const varianceAccId = await getAccountIdByCode(client, dealershipId, '5090'); // Cash Short / Over

    let lines;
    if (deltaPaisa < 0n) {
      // Shortage: Dr Cash Short / Over 5090, Cr Cash Drawer 1011
      lines = [
        { accountId: varianceAccId, debitAmount: absDeltaStr, creditAmount: '0.00', description: `Shift shortage write-off (${session.session_number})` },
        { accountId: cashDrawerAccId, debitAmount: '0.00', creditAmount: absDeltaStr, description: `Drawer cash adjustment` },
      ];
    } else {
      // Overage: Dr Cash Drawer 1011, Cr Cash Short / Over 5090
      lines = [
        { accountId: cashDrawerAccId, debitAmount: absDeltaStr, creditAmount: '0.00', description: `Drawer cash overage` },
        { accountId: varianceAccId, debitAmount: '0.00', creditAmount: absDeltaStr, description: `Shift overage recognition (${session.session_number})` },
      ];
    }

    const journalEntry = await postSynchronousJournalEntry(client, {
      dealershipId,
      departmentCode: 'DEP-ACC',
      entryDate: normalizeDate(new Date()),
      referenceType: 'shift_variance',
      referenceId: session.id,
      narration: `Shift Discrepancy Write-Off [${session.session_number}]: Variance PKR ${session.discrepancy}. Approved by ${user.fullName || user.email}`,
      user,
      lines,
    });

    const { rows: updatedRows } = await client.query(
      `UPDATE cashier_sessions
       SET status = 'closed',
           reconciled_by = $1,
           reconciled_at = NOW(),
           variance_journal_entry_id = $2
       WHERE id = $3
       RETURNING *`,
      [user.id, journalEntry.id, session.id]
    );

    return {
      session: updatedRows[0],
      journalEntry,
    };
  });
}

// ============================================================================
// 4. Receipt Reversals Workflow
// ============================================================================

/**
 * Requests a receipt reversal (TASK-5.3.1 / Anti-Self-Approval).
 */
export async function requestReceiptReversal({
  receiptId,
  dealershipId = DEFAULT_WORKSHOP_ID,
  reversalType = 'cash_refund', // 'cash_refund', 'bank_reversal', 'deposit_return', 'misallocated_invoice'
  reason,
  user,
}) {
  if (!user || !user.id) {
    throw new AppError('UNAUTHENTICATED', 'User context is required', 401);
  }
  if (!reason || String(reason).trim().length < 5) {
    throw new AppError('REASON_REQUIRED', 'Reversal reason is required (minimum 5 characters)', 400);
  }

  return withTransaction(async client => {
    const { rows: rRows } = await client.query(
      `SELECT * FROM cashier_receipts WHERE id = $1 AND dealership_id = $2 FOR UPDATE`,
      [receiptId, dealershipId]
    );

    if (rRows.length === 0) {
      throw new AppError('NOT_FOUND', `Receipt '${receiptId}' not found`, 404);
    }
    const receipt = rRows[0];

    if (receipt.status === 'reversed') {
      throw new AppError('ALREADY_REVERSED', 'Receipt has already been reversed', 409);
    }

    // Check if existing pending reversal exists
    const { rows: existRows } = await client.query(
      `SELECT * FROM cashier_reversals WHERE receipt_id = $1 AND status = 'pending'`,
      [receiptId]
    );
    if (existRows.length > 0) {
      throw new AppError('REVERSAL_ALREADY_PENDING', 'A reversal request is already pending approval for this receipt', 409);
    }

    const { rows: reversalRows } = await client.query(
      `INSERT INTO cashier_reversals (
         dealership_id, receipt_id, reversal_type, reason, status, requested_by
       ) VALUES ($1, $2, $3, $4, 'pending', $5)
       RETURNING *`,
      [dealershipId, receiptId, reversalType, reason.trim(), user.id]
    );

    return reversalRows[0];
  });
}

/**
 * Approves a receipt reversal and posts reverse GL journal entry.
 */
export async function approveReceiptReversal({
  reversalId,
  dealershipId = DEFAULT_WORKSHOP_ID,
  user,
}) {
  if (!user || !user.id) {
    throw new AppError('UNAUTHENTICATED', 'User context is required', 401);
  }

  return withTransaction(async (client) => {
    const { rows: revRows } = await client.query(
      `SELECT r.*, cr.status AS receipt_status, cr.receipt_number, cr.amount, cr.payment_method,
              cr.bank_account_id, cr.instrument_reference, cr.journal_entry_id, cr.source_id, cr.source_type
       FROM cashier_reversals r
       JOIN cashier_receipts cr ON cr.id = r.receipt_id
       WHERE r.id = $1 AND r.dealership_id = $2 FOR UPDATE`,
      [reversalId, dealershipId]
    );

    if (revRows.length === 0) {
      throw new AppError('NOT_FOUND', `Reversal request '${reversalId}' not found`, 404);
    }
    const reversal = revRows[0];

    if (reversal.status !== 'pending' || reversal.receipt_status !== 'issued') {
      throw new AppError('INVALID_STATE', `Reversal request is already '${reversal.status}'`, 400);
    }

    // Anti-self-approval: Requester cannot approve their own reversal
    if (reversal.requested_by === user.id) {
      throw new AppError(
        'ANTI_SELF_APPROVAL_VIOLATION',
        'Staff who requested the reversal cannot approve it. Accounts Manager required.',
        403
      );
    }

    // Reverse original journal entry lines
    const { rows: originalLines } = await client.query(
      `SELECT * FROM journal_lines WHERE entry_id = $1`,
      [reversal.journal_entry_id]
    );

    // Swap debits and credits
    const reversalLines = originalLines.map((l) => ({
      accountId: l.account_id,
      debitAmount: String(l.credit_amount),
      creditAmount: String(l.debit_amount),
      partyType: l.party_type,
      partyId: l.party_id,
      description: `Reversal of Receipt ${reversal.receipt_number}: ${l.description || ''}`,
    }));

    const reversingJournal = await postSynchronousJournalEntry(client, {
      dealershipId,
      departmentCode: 'DEP-ACC',
      entryDate: normalizeDate(new Date()),
      referenceType: 'receipt_reversal',
      referenceId: reversal.receipt_id,
      narration: `Reversal of Receipt #${reversal.receipt_number}: ${reversal.reason}`,
      user,
      lines: reversalLines,
    });

    // Mark receipt as reversed
    await client.query(
      `UPDATE cashier_receipts SET status = 'reversed' WHERE id = $1`,
      [reversal.receipt_id]
    );

    // If bank/card receipt, record reversing withdrawal in bank_transactions so bank register balance matches GL
    if (reversal.payment_method !== 'cash' && reversal.bank_account_id) {
      await client.query(
        `INSERT INTO bank_transactions (
           dealership_id, bank_account_id, transaction_date, instrument_type,
           instrument_reference, source_type, source_id, debit_amount, credit_amount, journal_entry_id
         ) VALUES ($1, $2, CURRENT_DATE, $3, $4, 'receipt_reversal', $5, 0.00, $6, $7)`,
        [
          dealershipId,
          reversal.bank_account_id,
          reversal.payment_method,
          reversal.instrument_reference || reversal.receipt_number,
          reversal.id,
          reversal.amount,
          reversingJournal.id,
        ]
      );
    }

    // If linked to an invoice, restore invoice balance
    if (reversal.source_id && ['mechanical_invoice', 'bnp_invoice', 'parts_counter'].includes(reversal.source_type)) {
      await client.query(
        `UPDATE invoices
         SET amount_paid = GREATEST(0.00, amount_paid - $1),
             updated_at = NOW()
         WHERE id = $2`,
        [reversal.amount, reversal.source_id]
      );
    }

    // Mark reversal as approved
    const { rows: updatedRev } = await client.query(
      `UPDATE cashier_reversals
       SET status = 'approved',
           approved_by = $1,
           reversed_at = NOW(),
           reversing_journal_entry_id = $2
       WHERE id = $3
       RETURNING *`,
      [user.id, reversingJournal.id, reversal.id]
    );

    return {
      reversal: updatedRev[0],
      reversingJournal,
    };
  });
}

// ============================================================================
// 5. Bank Accounts & Transaction Registers
// ============================================================================

export async function listReceiptBankAccounts(dealershipId) {
  const { rows } = await query(
    `SELECT b.id, b.bank_name, b.account_title, RIGHT(b.account_number, 4) AS account_last_four
     FROM bank_accounts b
     JOIN chart_of_accounts a ON a.id = b.gl_account_id AND a.dealership_id = b.dealership_id
     WHERE b.dealership_id = $1 AND b.is_active = TRUE AND a.is_active = TRUE
     ORDER BY b.bank_name, b.account_title, b.id`,
    [dealershipId]
  );
  return rows;
}

export async function listBankAccounts(dealershipId = DEFAULT_WORKSHOP_ID) {
  const { rows } = await query(
    `SELECT b.*, a.account_code, a.account_name,
            (SELECT COALESCE(SUM(t.debit_amount - t.credit_amount), 0) FROM bank_transactions t WHERE t.bank_account_id = b.id) as ledger_balance
     FROM bank_accounts b
     JOIN chart_of_accounts a ON a.id = b.gl_account_id
     WHERE b.dealership_id = $1 AND b.is_active = TRUE
     ORDER BY b.bank_name ASC`,
    [dealershipId]
  );
  return rows;
}

export async function listBankTransactions({
  dealershipId = DEFAULT_WORKSHOP_ID,
  bankAccountId,
  reconciled,
  limit = 50,
  offset = 0,
}) {
  let sql = `
    SELECT t.*, u.full_name as reconciled_by_name
    FROM bank_transactions t
    LEFT JOIN users u ON u.id = t.reconciled_by
    WHERE t.dealership_id = $1
  `;
  const params = [dealershipId];

  if (bankAccountId) {
    params.push(bankAccountId);
    sql += ` AND t.bank_account_id = $${params.length}`;
  }
  if (reconciled !== undefined) {
    params.push(reconciled === 'true');
    sql += ` AND t.reconciled = $${params.length}`;
  }

  sql += ` ORDER BY t.transaction_date DESC, t.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
  params.push(Number(limit) || 50, Number(offset) || 0);

  const { rows } = await query(sql, params);
  return rows;
}

export async function reconcileBankTransaction({ transactionId, dealershipId = DEFAULT_WORKSHOP_ID, user }) {
  if (!user || !user.id) {
    throw new AppError('UNAUTHENTICATED', 'User context is required', 401);
  }

  const { rows } = await query(
    `UPDATE bank_transactions
     SET reconciled = TRUE, reconciled_at = NOW(), reconciled_by = $1
     WHERE id = $2 AND dealership_id = $3
     RETURNING *`,
    [user.id, transactionId, dealershipId]
  );

  if (rows.length === 0) {
    throw new AppError('NOT_FOUND', `Bank transaction '${transactionId}' not found`, 404);
  }

  return rows[0];
}

/**
 * Lists cashier receipts with pagination and filters.
 */
export async function listCashierReceipts({
  dealershipId = DEFAULT_WORKSHOP_ID,
  sessionId,
  paymentMethod,
  sourceType,
  status,
  limit = 50,
  offset = 0,
} = {}) {
  let sql = `
    SELECT r.*, u.full_name as cashier_name,
           rev.status as reversal_status, rev.id as reversal_id, rev.requested_by as reversal_requested_by
    FROM cashier_receipts r
    LEFT JOIN users u ON u.id = r.created_by
    LEFT JOIN LATERAL (
      SELECT id, status, requested_by
      FROM cashier_reversals
      WHERE receipt_id = r.id
      ORDER BY created_at DESC
      LIMIT 1
    ) rev ON TRUE
    WHERE r.dealership_id = $1
  `;
  const params = [dealershipId];

  if (sessionId) {
    params.push(sessionId);
    sql += ` AND r.session_id = $${params.length}`;
  }
  if (paymentMethod) {
    params.push(paymentMethod);
    sql += ` AND r.payment_method = $${params.length}`;
  }
  if (sourceType) {
    params.push(sourceType);
    sql += ` AND r.source_type = $${params.length}`;
  }
  if (status) {
    params.push(status);
    sql += ` AND r.status = $${params.length}`;
  }

  sql += ` ORDER BY r.receipt_date DESC, r.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
  params.push(Number(limit) || 50, Number(offset) || 0);

  const { rows } = await query(sql, params);
  return rows;
}
