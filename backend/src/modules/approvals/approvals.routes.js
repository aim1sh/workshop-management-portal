import { Router } from 'express';
import { query } from '../../shared/db.js';
import { requestApproval, decideApproval } from '../../shared/approvalEngine.js';
import { ForbiddenError, NotFoundError } from '../../shared/errors.js';
import { cashierContext, financeReferenceTypes } from '../cashier/cashierData.js';
import { applyCashierApproval } from '../cashier/reconciliation.js';
import { DEFAULT_WORKSHOP_ID, requirePermission } from '../../middleware/auth.js';

const router = Router();

// GET /api/approvals - List approval requests with filtering
router.get('/', requirePermission('approvals', 'view'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
    const { department, status, category } = req.query;

    let sql = `
      SELECT 
        a.id,
        a.dealership_id,
        a.department_code,
        a.approval_category,
        a.reference_type,
        a.reference_id,
        a.requested_by,
        u_req.full_name as requester_name,
        u_req.email as requester_email,
        a.requested_amount,
        a.details_json,
        a.status,
        a.decided_by,
        u_dec.full_name as decider_name,
        a.decided_at,
        a.decision_reason,
        a.created_at,
        a.updated_at
      FROM approval_requests a
      JOIN users u_req ON u_req.id = a.requested_by
      LEFT JOIN users u_dec ON u_dec.id = a.decided_by
      WHERE a.dealership_id = $1
    `;
    const params = [dealershipId, req.workshopId];
    sql += ` AND (a.reference_type NOT IN ('cashier_request','cashier_closing') OR a.details_json->>'workshopId' = $2::text)`;

    if (department) {
      params.push(department);
      sql += ` AND a.department_code = $${params.length}`;
    }

    if (status) {
      params.push(status);
      sql += ` AND a.status = $${params.length}`;
    }

    if (category) {
      params.push(category);
      sql += ` AND a.approval_category = $${params.length}`;
    }

    sql += ` ORDER BY a.created_at DESC`;

    const { rows } = await query(sql, params);
    res.json({ total: rows.length, items: rows });
  } catch (err) {
    next(err);
  }
});

// GET /api/approvals/:id - Get single approval request
router.get('/:id', requirePermission('approvals', 'view'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
    const { id } = req.params;

    const { rows } = await query(
      `SELECT 
        a.*,
        u_req.full_name as requester_name,
        u_dec.full_name as decider_name
      FROM approval_requests a
      JOIN users u_req ON u_req.id = a.requested_by
      LEFT JOIN users u_dec ON u_dec.id = a.decided_by
      WHERE a.id = $1 AND a.dealership_id = $2
        AND (a.reference_type NOT IN ('cashier_request','cashier_closing') OR a.details_json->>'workshopId' = $3::text)`,
      [id, dealershipId, req.workshopId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Approval request not found.' });
    }

    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// POST /api/approvals - Submit an approval request
router.post('/', requirePermission('approvals', 'create'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
    const departmentCode = req.body.departmentCode || req.departmentCode || req.membership?.department_code || 'DEP-MEC';
    const { category, referenceType, referenceId, amount, details } = req.body;

    if (financeReferenceTypes.includes(referenceType) || ['refund', 'cash_in', 'cash_out', 'cash_discrepancy'].includes(category)) {
      throw new ForbiddenError('Submit financial requests through the cashier workspace.');
    }
    const created = await requestApproval({
      workshopId: req.workshopId,
      dealershipId,
      departmentCode,
      approvalCategory: category,
      referenceType,
      referenceId,
      requestedBy: req.user?.id,
      requestedAmount: amount || 0,
      detailsJson: details || {},
    });

    res.status(201).json(created);
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ error: err.message });
    }
    next(err);
  }
});

// POST /api/approvals/:id/decide - Decide an approval request (anti-self-approval enforced)
router.post('/:id/decide', requirePermission('approvals', 'approve'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
    const { id } = req.params;
    const { decision, reason } = req.body;
    const userId = req.user?.id;
    const userRole = req.membership?.role;

    // Check approval privileges: must be director, owner, manager, service advisor, or role with can_approve
    const isSuper = ['owner', 'director'].includes(userRole);
    const isManager = ['sales_manager', 'service_manager', 'parts_manager', 'accounts_manager', 'general_manager'].includes(userRole);
    const isAdvisor = ['service_advisor', 'service_manager'].includes(userRole);
    const hasApproveAction = req.membership?.actions?.invoices?.approve || 
                             req.membership?.actions?.work_orders?.approve || 
                             req.membership?.actions?.parts?.approve;

    if (!isSuper && !isManager && !isAdvisor && !hasApproveAction) {
      return res.status(403).json({
        error: 'Forbidden: You do not possess approval authorization for operational requests.',
      });
    }

    const ctx = cashierContext(req);
    const updated = await decideApproval({
      workshopId: ctx.workshopId,
      beforeDecision: (request) => {
        if (!financeReferenceTypes.includes(request.reference_type)) return;
        if (request.details_json?.workshopId !== ctx.workshopId) throw new NotFoundError('Approval request');
        if (req.membership.isPlatformAdmin || !(isSuper || req.membership.actions?.cashier_review?.approve)) {
          throw new ForbiddenError('Cashier reconciliation approval permission is required.');
        }
      },
      applyDecision: (client, request) => applyCashierApproval(client, ctx, request),
      approvalId: id,
      decidedBy: userId,
      decision,
      reason,
      dealershipId,
    });

    if (updated.approval_category === 'expense' && updated.reference_id) {
      const nextStatus = decision === 'approved' ? 'approved' : 'rejected';
      await query(
        `UPDATE expenses SET status = $1, updated_at = NOW() WHERE reference = $2 OR id::text = $2`,
        [nextStatus, updated.reference_id]
      );
    }

    // Operational integration: apply approved work order edit
    if (updated.approval_category === 'work_order_edit' && (decision || '').toLowerCase() === 'approved') {
      try {
        const details = typeof updated.details_json === 'string' ? JSON.parse(updated.details_json) : (updated.details_json || {});
        const targetId = updated.reference_id || details?.workOrderId;
        const changes = details?.changes || {};

        if (targetId && changes) {
          if (changes.status) {
            const dbStatus = changes.status.toLowerCase().replace(/[\s-]/g, '_');
            await query(`UPDATE work_orders SET status = $1, updated_at = NOW() WHERE id = $2`, [dbStatus, targetId]);
            await query(
              `INSERT INTO work_order_status_history (work_order_id, to_status, changed_by, notes)
               VALUES ($1, $2, $3, $4)`,
              [targetId, dbStatus, userId, `Status updated via approved edit request by ${req.user?.fullName || 'Service Advisor'}`]
            );
          }
          if (changes.priority) {
            await query(`UPDATE work_orders SET priority = $1, updated_at = NOW() WHERE id = $2`, [changes.priority.toLowerCase(), targetId]);
          }
          if (changes.notes) {
            await query(`UPDATE work_orders SET internal_notes = $1, updated_at = NOW() WHERE id = $2`, [changes.notes, targetId]);
          }
          if (changes.service) {
            await query(`UPDATE work_orders SET service_summary = $1, updated_at = NOW() WHERE id = $2`, [changes.service, targetId]);
          }
          if (changes.technician) {
            const { rows: tRows } = await query(`SELECT id FROM users WHERE full_name ILIKE $1 LIMIT 1`, [changes.technician]);
            if (tRows.length > 0) {
              await query(`UPDATE work_orders SET technician_id = $1, updated_at = NOW() WHERE id = $2`, [tRows[0].id, targetId]);
            }
          }
        }
      } catch (applyWoErr) {
        console.error('[Approvals] Error applying approved work order edit:', applyWoErr);
      }
    }

    // Operational integration: apply approved stock adjustment to physical inventory
    if (updated.approval_category === 'stock_adjustment' && updated.reference_id) {
      try {
        const { applyStockAdjustment } = await import('../inventory/inventoryService.js');
        await applyStockAdjustment({
          adjustmentId: updated.reference_id,
          decision,
          reason,
          decidedBy: userId,
          dealershipId,
        });
      } catch (applyErr) {
        console.error('[Approvals] Error applying stock adjustment:', applyErr);
      }
    }

    res.json(updated);
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ error: err.message });
    }
    next(err);
  }
});

export default router;

