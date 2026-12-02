/**
 * Credit Sales & Post-Dated Release Clearance Service (Phase 1 WP-6 / REQ-APP-07).
 * Enforces Director-authorized credit clearance before releasing vehicles with outstanding balances.
 */

import { AppError } from '../../shared/errors.js';
import { query } from '../../shared/db.js';
import { DEFAULT_WORKSHOP_ID } from '../../middleware/auth.js';
import { toMinorUnits, fromMinorUnits, normalizeDate } from './ledgerService.js';

export async function requestCreditClearance({
  dealershipId = DEFAULT_WORKSHOP_ID,
  customerId,
  workOrderId,
  invoiceId,
  creditAmount,
  postDatedChequeRef = null,
  chequeDueDate = null,
  justification,
  user,
}) {
  if (!user || !user.id) {
    throw new AppError('UNAUTHENTICATED', 'User context is required', 401);
  }
  if (!customerId || !workOrderId || !invoiceId) {
    throw new AppError('INVALID_INPUT', 'Customer, work order, and invoice IDs are required', 400);
  }
  if (!justification || String(justification).trim().length < 10) {
    throw new AppError('JUSTIFICATION_REQUIRED', 'A detailed justification of at least 10 characters is required for credit clearance', 400);
  }

  const creditPaisa = toMinorUnits(creditAmount);
  if (creditPaisa <= 0n) {
    throw new AppError('INVALID_MONETARY_BOUNDS', 'Credit clearance amount must be greater than zero', 400);
  }
  const creditStr = fromMinorUnits(creditPaisa);

  const { rows } = await query(
    `INSERT INTO credit_clearances (
       dealership_id, customer_id, work_order_id, invoice_id,
       credit_amount, post_dated_cheque_ref, cheque_due_date,
       justification, status
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending')
     RETURNING *`,
    [
      dealershipId,
      customerId,
      workOrderId,
      invoiceId,
      creditStr,
      postDatedChequeRef,
      chequeDueDate ? normalizeDate(chequeDueDate) : null,
      justification.trim(),
    ]
  );

  return rows[0];
}

export async function approveCreditClearance({
  clearanceId,
  dealershipId = DEFAULT_WORKSHOP_ID,
  user,
}) {
  if (!user || !user.id) {
    throw new AppError('UNAUTHENTICATED', 'User context is required', 401);
  }

  const role = (user.role || user.roleCode || '').toLowerCase();
  const isDirector = ['director', 'owner'].includes(role);

  if (!isDirector) {
    throw new AppError(
      'DIRECTOR_AUTHORITY_REQUIRED',
      'Only a Managing Director or Owner can authorize credit clearance for unpaid repair releases',
      403
    );
  }

  const { rows } = await query(
    `UPDATE credit_clearances
     SET status = 'approved',
         authorized_by = $1,
         authorized_at = NOW(),
         updated_at = NOW()
     WHERE id = $2 AND dealership_id = $3 AND status = 'pending'
     RETURNING *`,
    [user.id, clearanceId, dealershipId]
  );

  if (rows.length === 0) {
    throw new AppError('NOT_FOUND', `Pending credit clearance '${clearanceId}' not found`, 404);
  }

  return rows[0];
}

export async function listCreditClearances({
  dealershipId = DEFAULT_WORKSHOP_ID,
  status,
  workOrderId,
} = {}) {
  let sql = `
    SELECT c.*, cust.full_name as customer_name, cust.phone as customer_phone,
           inv.reference as invoice_number, inv.total as invoice_total, (inv.total - inv.amount_paid) as balance_due,
           u.full_name as authorized_by_name
    FROM credit_clearances c
    JOIN customers cust ON cust.id = c.customer_id
    JOIN invoices inv ON inv.id = c.invoice_id
    LEFT JOIN users u ON u.id = c.authorized_by
    WHERE c.dealership_id = $1
  `;
  const params = [dealershipId];

  if (status) {
    params.push(status);
    sql += ` AND c.status = $${params.length}`;
  }
  if (workOrderId) {
    params.push(workOrderId);
    sql += ` AND c.work_order_id = $${params.length}`;
  }

  sql += ` ORDER BY c.created_at DESC`;

  const { rows } = await query(sql, params);
  return rows;
}
