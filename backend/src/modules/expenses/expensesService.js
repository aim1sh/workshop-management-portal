/**
 * Operating Expenses & Vendor Payables Service (Phase 1 WP-2).
 * Enforces tiered approval routing, strict anti-self-approval, accrual accounting
 * (Dr Expense / Cr AP), and separate vendor bill settlement (Dr AP / Cr Bank or Safe).
 */

import { AppError } from '../../shared/errors.js';
import { query, withTransaction } from '../../shared/db.js';
import { toMinorUnits, fromMinorUnits, postSynchronousJournalEntry, normalizeDate } from '../accounts/ledgerService.js';
import { DEFAULT_WORKSHOP_ID } from '../../middleware/auth.js';

export const EXPENSE_THRESHOLDS = {
  DIRECT_APPROVAL_MAX_PAISA: 2_500_000n, // PKR 25,000.00
  MANAGER_APPROVAL_MAX_PAISA: 5_000_000n, // PKR 50,000.00
};

/**
 * Helper to retrieve chart of accounts ID by account_code.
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

/**
 * Records an operating expense / vendor bill.
 */
export async function recordExpense({
  dealershipId = DEFAULT_WORKSHOP_ID,
  workshopId = DEFAULT_WORKSHOP_ID,
  departmentCode = 'DEP-ACC',
  categoryId = null,
  vendorId = null,
  reference,
  description,
  amount,
  expenseDate = null,
  notes = null,
  user,
  expenseAccountId = null,
}) {
  if (!user || !user.id) {
    throw new AppError('UNAUTHENTICATED', 'User context is required', 401);
  }
  if (!description || String(description).trim().length === 0) {
    throw new AppError('INVALID_INPUT', 'Expense description is required', 400);
  }

  const amountPaisa = toMinorUnits(amount);
  if (amountPaisa <= 0n) {
    throw new AppError('INVALID_MONETARY_BOUNDS', 'Expense amount must be greater than zero', 400);
  }
  const amountStr = fromMinorUnits(amountPaisa);
  const dateStr = normalizeDate(expenseDate);
  const userRole = (user.role || user.roleCode || '').toLowerCase();

  return withTransaction(async (client) => {
    // Generate reference if not supplied
    let billRef = reference;
    if (!billRef || !String(billRef).trim()) {
      const { rows: countRows } = await client.query(
        `SELECT COUNT(*) FROM expenses WHERE dealership_id = $1`,
        [dealershipId]
      );
      const seq = Number(countRows[0].count) + 1;
      billRef = `EXP-${new Date().getFullYear()}-${String(seq).padStart(4, '0')}`;
    }

    // Determine expense GL account (default to 6010 Utilities if not specified)
    let glExpenseAccId = expenseAccountId;
    if (!glExpenseAccId) {
      glExpenseAccId = await getAccountIdByCode(client, dealershipId, '6010');
    }

    // Determine initial status based on tiered thresholds & role
    let initialStatus = 'pending_approval';
    const isAuthorizedRole = ['director', 'owner', 'accounts_manager'].includes(userRole);

    if (amountPaisa <= EXPENSE_THRESHOLDS.DIRECT_APPROVAL_MAX_PAISA && isAuthorizedRole) {
      initialStatus = 'approved';
    }

    // Insert expense record
    const { rows: expRows } = await client.query(
      `INSERT INTO expenses (
         dealership_id, workshop_id, category_id, vendor_id, reference,
         description, amount, expense_date, status, notes, recorded_by,
         department_code, account_id, payment_status, amount_paid
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'unpaid', 0.00)
       RETURNING *`,
      [
        dealershipId,
        workshopId,
        categoryId,
        vendorId,
        billRef.trim(),
        description.trim(),
        amountStr,
        dateStr,
        initialStatus,
        notes,
        user.id,
        departmentCode,
        glExpenseAccId,
      ]
    );
    const expense = expRows[0];

    // If auto-approved, post accrual GL entry and insert vendor_payables record immediately
    if (initialStatus === 'approved') {
      const apAccountId = await getAccountIdByCode(client, dealershipId, '2010'); // Accounts Payable

      // Double-entry GL posting: Dr Expense, Cr Accounts Payable (Physical cash is untouched!)
      const journalEntry = await postSynchronousJournalEntry(client, {
        dealershipId,
        departmentCode,
        entryDate: dateStr,
        referenceType: 'expense_bill',
        referenceId: expense.id,
        narration: `Accrual Vendor Bill: ${expense.reference} - ${expense.description}`,
        user,
        lines: [
          { accountId: glExpenseAccId, debitAmount: amountStr, creditAmount: '0.00', description: expense.description },
          { accountId: apAccountId, debitAmount: '0.00', creditAmount: amountStr, partyType: 'vendor', partyId: vendorId, description: `AP for ${billRef}` },
        ],
      });

      // Insert vendor_payables record if vendor is specified
      let payable = null;
      if (vendorId) {
        const { rows: payRows } = await client.query(
          `INSERT INTO vendor_payables (
             dealership_id, vendor_id, expense_id, bill_number, bill_date,
             due_date, total_amount, amount_paid, status, notes
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, 0.00, 'unpaid', $8)
           RETURNING *`,
          [
            dealershipId,
            vendorId,
            expense.id,
            billRef,
            dateStr,
            dateStr,
            amountStr,
            notes,
          ]
        );
        payable = payRows[0];
      }

      // Update expense with journal_entry_id
      await client.query(
        `UPDATE expenses SET journal_entry_id = $1 WHERE id = $2`,
        [journalEntry.id, expense.id]
      );
      expense.journal_entry_id = journalEntry.id;
      expense.payable = payable;
    }

    return expense;
  });
}

/**
 * Approves an expense claim (TASK-2.2.1 / Anti-Self-Approval).
 */
export async function approveExpense({
  expenseId,
  dealershipId = DEFAULT_WORKSHOP_ID,
  user,
  notes = null,
}) {
  if (!user || !user.id) {
    throw new AppError('UNAUTHENTICATED', 'User context is required for approval', 401);
  }

  return withTransaction(async (client) => {
    const { rows: expRows } = await client.query(
      `SELECT * FROM expenses WHERE id = $1 AND dealership_id = $2 FOR UPDATE`,
      [expenseId, dealershipId]
    );

    if (expRows.length === 0) {
      throw new AppError('NOT_FOUND', `Expense '${expenseId}' not found`, 404);
    }
    const expense = expRows[0];

    if (expense.status !== 'pending_approval') {
      throw new AppError('INVALID_STATE', `Expense is already in '${expense.status}' status`, 400);
    }

    // Strict Anti-Self-Approval Enforcement
    if (expense.recorded_by === user.id) {
      throw new AppError(
        'ANTI_SELF_APPROVAL_VIOLATION',
        'Compliance Violation: A user cannot approve their own expense submission',
        403
      );
    }

    const amountPaisa = toMinorUnits(expense.amount);
    const userRole = (user.role || user.roleCode || '').toLowerCase();
    const isDirector = ['director', 'owner'].includes(userRole);
    const isAccountsManager = ['accounts_manager'].includes(userRole);

    // Tiered approval permission check:
    // If > 50,000 PKR, requires Director
    if (amountPaisa > EXPENSE_THRESHOLDS.MANAGER_APPROVAL_MAX_PAISA && !isDirector) {
      throw new AppError(
        'INSUFFICIENT_APPROVAL_AUTHORITY',
        `Expenses exceeding PKR 50,000.00 require Managing Director approval. Current role: '${userRole}'`,
        403
      );
    }

    if (!isDirector && !isAccountsManager) {
      throw new AppError('INSUFFICIENT_APPROVAL_AUTHORITY', 'Only Accounts Managers or Directors may approve expenses', 403);
    }

    // Post Accrual GL Journal Entry: Dr Expense, Cr Accounts Payable (2010)
    const glExpenseAccId = expense.account_id || (await getAccountIdByCode(client, dealershipId, '6010'));
    const apAccountId = await getAccountIdByCode(client, dealershipId, '2010');
    const amountStr = fromMinorUnits(amountPaisa);

    const journalEntry = await postSynchronousJournalEntry(client, {
      dealershipId,
      departmentCode: expense.department_code || 'DEP-ACC',
      entryDate: normalizeDate(expense.expense_date),
      referenceType: 'expense_bill',
      referenceId: expense.id,
      narration: `Approved Vendor Bill: ${expense.reference} - ${expense.description}`,
      user,
      lines: [
        { accountId: glExpenseAccId, debitAmount: amountStr, creditAmount: '0.00', description: expense.description },
        { accountId: apAccountId, debitAmount: '0.00', creditAmount: amountStr, partyType: 'vendor', partyId: expense.vendor_id, description: `AP for ${expense.reference}` },
      ],
    });

    // Create vendor_payables record if vendor is assigned
    let payable = null;
    if (expense.vendor_id) {
      const { rows: payRows } = await client.query(
        `INSERT INTO vendor_payables (
           dealership_id, vendor_id, expense_id, bill_number, bill_date,
           due_date, total_amount, amount_paid, status, notes
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, 0.00, 'unpaid', $8)
         RETURNING *`,
        [
          dealershipId,
          expense.vendor_id,
          expense.id,
          expense.reference,
          expense.expense_date,
          expense.expense_date,
          amountStr,
          notes,
        ]
      );
      payable = payRows[0];
    }

    // Update expense to approved
    const { rows: updatedRows } = await client.query(
      `UPDATE expenses
       SET status = 'approved', journal_entry_id = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [journalEntry.id, expense.id]
    );

    return {
      ...updatedRows[0],
      payable,
      journalEntry,
    };
  });
}

/**
 * Rejects an expense claim.
 */
export async function rejectExpense({
  expenseId,
  dealershipId = DEFAULT_WORKSHOP_ID,
  user,
  reason,
}) {
  if (!user || !user.id) {
    throw new AppError('UNAUTHENTICATED', 'User context is required', 401);
  }
  if (!reason || String(reason).trim().length < 5) {
    throw new AppError('REASON_REQUIRED', 'Rejection reason is required (minimum 5 characters)', 400);
  }

  const { rows } = await query(
    `UPDATE expenses
     SET status = 'rejected', notes = CONCAT(COALESCE(notes, ''), ' [Rejected: ', $1::text, ']'), updated_at = NOW()
     WHERE id = $2 AND dealership_id = $3 AND status = 'pending_approval'
     RETURNING *`,
    [reason.trim(), expenseId, dealershipId]
  );

  if (rows.length === 0) {
    throw new AppError('NOT_FOUND_OR_INVALID_STATUS', `Pending expense '${expenseId}' not found`, 404);
  }

  return rows[0];
}

/**
 * Settles a vendor payable bill (full or partial payment) via Bank or Safe (TASK-2.2.2).
 */
export async function settleVendorBill({
  payableId,
  dealershipId = DEFAULT_WORKSHOP_ID,
  paymentAmount,
  paymentMethod = 'bank', // 'bank' or 'safe'
  bankAccountId = null,
  user,
  notes = null,
}) {
  if (!user || !user.id) {
    throw new AppError('UNAUTHENTICATED', 'User context is required', 401);
  }

  const payPaisa = toMinorUnits(paymentAmount);
  if (payPaisa <= 0n) {
    throw new AppError('INVALID_MONETARY_BOUNDS', 'Payment amount must be greater than zero', 400);
  }
  const payStr = fromMinorUnits(payPaisa);

  return withTransaction(async (client) => {
    // 1. Lock payable row
    const { rows: payRows } = await client.query(
      `SELECT * FROM vendor_payables WHERE id = $1 AND dealership_id = $2 FOR UPDATE`,
      [payableId, dealershipId]
    );

    if (payRows.length === 0) {
      throw new AppError('NOT_FOUND', `Vendor payable '${payableId}' not found`, 404);
    }
    const payable = payRows[0];

    const totalPaisa = toMinorUnits(payable.total_amount);
    const paidPaisa = toMinorUnits(payable.amount_paid);
    const outstandingPaisa = totalPaisa - paidPaisa;

    if (outstandingPaisa <= 0n || payable.status === 'paid') {
      throw new AppError('ALREADY_PAID', 'This vendor bill has already been fully paid', 400);
    }

    if (payPaisa > outstandingPaisa) {
      throw new AppError(
        'OVERPAYMENT_REJECTED',
        `Payment amount (PKR ${payStr}) cannot exceed outstanding payable balance (PKR ${fromMinorUnits(outstandingPaisa)})`,
        422
      );
    }

    // 2. Determine Credit GL account (Bank Current A/C 1012 or Safe Cash 1010)
    const apAccountId = await getAccountIdByCode(client, dealershipId, '2010');
    let creditAccountId;
    let paymentInstrument = 'bank_transfer';

    if (paymentMethod === 'bank') {
      creditAccountId = await getAccountIdByCode(client, dealershipId, '1012'); // Bank Current Account
    } else {
      creditAccountId = await getAccountIdByCode(client, dealershipId, '1010'); // Safe Cash
      paymentInstrument = 'safe_drop';
    }

    // 3. Post Synchronous GL entry: Debit Accounts Payable (2010), Credit Bank / Safe
    const journalEntry = await postSynchronousJournalEntry(client, {
      dealershipId,
      departmentCode: 'DEP-ACC',
      entryDate: normalizeDate(new Date()),
      referenceType: 'vendor_settlement',
      referenceId: payable.id,
      narration: `Vendor Settlement: Bill #${payable.bill_number} - Payment PKR ${payStr}`,
      user,
      lines: [
        { accountId: apAccountId, debitAmount: payStr, creditAmount: '0.00', partyType: 'vendor', partyId: payable.vendor_id, description: `Settle Bill #${payable.bill_number}` },
        { accountId: creditAccountId, debitAmount: '0.00', creditAmount: payStr, description: `Settlement payout via ${paymentMethod}` },
      ],
    });

    // 4. If paid via bank, record in bank_transactions
    if (paymentMethod === 'bank' && bankAccountId) {
      await client.query(
        `INSERT INTO bank_transactions (
           dealership_id, bank_account_id, transaction_date, instrument_type,
           instrument_reference, source_type, source_id, debit_amount, credit_amount, journal_entry_id
         ) VALUES ($1, $2, CURRENT_DATE, $3, $4, 'vendor_payable', $5, 0.00, $6, $7)`,
        [
          dealershipId,
          bankAccountId,
          paymentInstrument,
          payable.bill_number,
          payable.id,
          payStr,
          journalEntry.id,
        ]
      );
    }

    // 5. Update vendor_payables
    const newPaidPaisa = paidPaisa + payPaisa;
    const newStatus = newPaidPaisa >= totalPaisa ? 'paid' : 'partially_paid';

    const { rows: updatedPayRows } = await client.query(
      `UPDATE vendor_payables
       SET amount_paid = $1, status = $2, updated_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [fromMinorUnits(newPaidPaisa), newStatus, payable.id]
    );

    // 6. Update matching expense
    if (payable.expense_id) {
      await client.query(
        `UPDATE expenses
         SET amount_paid = amount_paid + $1,
             payment_status = $2,
             status = CASE WHEN $2 = 'paid' THEN 'paid' ELSE 'partially_paid' END,
             updated_at = NOW()
         WHERE id = $3`,
        [payStr, newStatus, payable.expense_id]
      );
    }

    return {
      payable: updatedPayRows[0],
      journalEntry,
    };
  });
}

/**
 * Lists expenses with filtering and supplier information.
 */
export async function listExpenses({
  dealershipId = DEFAULT_WORKSHOP_ID,
  status,
  departmentCode,
  vendorId,
  limit = 50,
  offset = 0,
} = {}) {
  let sql = `
    SELECT e.*, s.name as vendor_name, u.full_name as recorded_by_name,
           a.account_code, a.account_name
    FROM expenses e
    LEFT JOIN suppliers s ON s.id = e.vendor_id
    LEFT JOIN users u ON u.id = e.recorded_by
    LEFT JOIN chart_of_accounts a ON a.id = e.account_id
    WHERE e.dealership_id = $1
  `;
  const params = [dealershipId];

  if (status) {
    params.push(status);
    sql += ` AND e.status = $${params.length}`;
  }
  if (departmentCode) {
    params.push(departmentCode);
    sql += ` AND e.department_code = $${params.length}`;
  }
  if (vendorId) {
    params.push(vendorId);
    sql += ` AND e.vendor_id = $${params.length}`;
  }

  sql += ` ORDER BY e.expense_date DESC, e.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
  params.push(Number(limit) || 50, Number(offset) || 0);

  const { rows } = await query(sql, params);
  return rows;
}

/**
 * Lists vendor payables subledger items.
 */
export async function listVendorPayables({
  dealershipId = DEFAULT_WORKSHOP_ID,
  status,
  vendorId,
  limit = 50,
  offset = 0,
} = {}) {
  let sql = `
    SELECT p.*, s.name as vendor_name, s.phone as vendor_phone
    FROM vendor_payables p
    JOIN suppliers s ON s.id = p.vendor_id
    WHERE p.dealership_id = $1
  `;
  const params = [dealershipId];

  if (status) {
    params.push(status);
    sql += ` AND p.status = $${params.length}`;
  }
  if (vendorId) {
    params.push(vendorId);
    sql += ` AND p.vendor_id = $${params.length}`;
  }

  sql += ` ORDER BY p.bill_date DESC, p.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
  params.push(Number(limit) || 50, Number(offset) || 0);

  const { rows } = await query(sql, params);
  return rows;
}

