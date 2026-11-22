import { query } from './db.js';
import { logAudit } from '../middleware/audit.js';

export const VALID_APPROVAL_CATEGORIES = [
  'discount',
  'reversal',
  'cancellation',
  'write_off',
  'credit_limit',
  'purchase_order',
  'stock_adjustment',
  'part_adjustment',
  'work_order_edit',
];

export const VALID_DECISIONS = ['approved', 'rejected'];

/**
 * Submit a new multi-department approval request
 * @param {Object} params
 */
export async function requestApproval({
  dealershipId = '00000000-0000-0000-0000-000000000001',
  departmentCode = 'DEP-MEC',
  approvalCategory,
  referenceType,
  referenceId,
  requestedBy,
  requestedAmount = 0,
  detailsJson = {},
}) {
  if (!approvalCategory || !referenceType || !referenceId || !requestedBy) {
    const err = new Error('Missing required fields for approval request: category, referenceType, referenceId, and requestedBy are required.');
    err.status = 400;
    throw err;
  }

  const { rows } = await query(
    `INSERT INTO approval_requests (
       dealership_id, department_code, approval_category, reference_type,
       reference_id, requested_by, requested_amount, details_json, status
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending')
     RETURNING *`,
    [
      dealershipId,
      departmentCode,
      approvalCategory,
      referenceType,
      referenceId,
      requestedBy,
      requestedAmount,
      JSON.stringify(detailsJson),
    ]
  );

  const request = rows[0];

  await logAudit({
    dealershipId,
    departmentCode,
    userId: requestedBy,
    action: 'APPROVAL_REQUESTED',
    entityType: 'approval_requests',
    entityId: request.id,
    details: `Submitted ${approvalCategory} approval request for ${referenceType} ${referenceId}`,
    metadata: {
      category: approvalCategory,
      referenceType,
      referenceId,
      requestedAmount,
    },
  });

  return request;
}

/**
 * Make an approval or rejection decision with anti-self-approval enforcement
 * @param {Object} params
 */
export async function decideApproval({
  approvalId,
  decidedBy,
  decision,
  reason,
  dealershipId = '00000000-0000-0000-0000-000000000001',
}) {
  const normalizedDecision = (decision || '').toLowerCase().trim();
  if (!VALID_DECISIONS.includes(normalizedDecision)) {
    const err = new Error(`Invalid decision '${decision}'. Expected 'approved' or 'rejected'.`);
    err.status = 400;
    throw err;
  }

  const cleanReason = (reason || '').trim();
  if (cleanReason.length < 10) {
    const err = new Error('Decision reason must be at least 10 characters explaining the business justification.');
    err.status = 400;
    throw err;
  }

  const { rows: existingRows } = await query(
    `SELECT * FROM approval_requests WHERE id = $1`,
    [approvalId]
  );

  if (existingRows.length === 0) {
    const err = new Error('Approval request not found.');
    err.status = 404;
    throw err;
  }

  const request = existingRows[0];

  if (request.status !== 'pending') {
    const err = new Error(`Approval request has already been ${request.status}.`);
    err.status = 400;
    throw err;
  }

  // Segregation of Duties: Application Level Anti-Self-Approval
  if (request.requested_by === decidedBy) {
    const err = new Error('Segregation of duties violation: Requester cannot approve their own request.');
    err.status = 403;
    throw err;
  }

  const { rows: updatedRows } = await query(
    `UPDATE approval_requests
     SET status = $1,
         decided_by = $2,
         decided_at = NOW(),
         decision_reason = $3,
         updated_at = NOW()
     WHERE id = $4
     RETURNING *`,
    [normalizedDecision, decidedBy, cleanReason, approvalId]
  );

  const updated = updatedRows[0];

  await logAudit({
    dealershipId: updated.dealership_id,
    departmentCode: updated.department_code,
    userId: decidedBy,
    action: `APPROVAL_${normalizedDecision.toUpperCase()}`,
    entityType: 'approval_requests',
    entityId: updated.id,
    beforeState: { status: request.status },
    afterState: { status: updated.status, decided_by: decidedBy, reason: cleanReason },
    metadata: {
      decision: normalizedDecision,
      reason: cleanReason,
      referenceType: updated.reference_type,
      referenceId: updated.reference_id,
      category: updated.approval_category,
    },
  });

  return updated;
}

export default {
  VALID_APPROVAL_CATEGORIES,
  VALID_DECISIONS,
  requestApproval,
  decideApproval,
};

