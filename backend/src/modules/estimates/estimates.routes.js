import { Router } from 'express';
import { query } from '../../shared/db.js';
import { DEFAULT_WORKSHOP_ID, DEFAULT_USER_ID } from '../../middleware/auth.js';
import { logAudit } from '../../middleware/audit.js';

const router = Router();

// GET /api/estimates
router.get('/', async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT 
        e.id,
        e.reference,
        e.status,
        e.subtotal,
        e.tax_amount,
        e.discount_amount,
        e.total,
        e.created_at,
        e.expires_at,
        c.full_name as customer_name,
        CONCAT(v.year, ' ', v.make, ' ', v.model) as vehicle_name,
        v.registration as plate
       FROM estimates e
       JOIN customers c ON c.id = e.customer_id
       JOIN work_orders wo ON wo.id = e.work_order_id
       JOIN vehicles v ON v.id = wo.vehicle_id
       WHERE e.workshop_id = $1
       ORDER BY e.created_at DESC`,
      [workshopId]
    );

    const items = rows.map(r => ({
      id: r.reference,
      dbId: r.id,
      customer: r.customer_name,
      vehicle: `${r.vehicle_name} (${r.plate})`,
      amount: Number(r.total),
      status: r.status.charAt(0).toUpperCase() + r.status.slice(1).replace('_', ' '),
      date: new Date(r.created_at).toISOString().split('T')[0],
      validUntil: r.expires_at ? new Date(r.expires_at).toISOString().split('T')[0] : '2024-11-07',
    }));

    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

// POST /api/estimates/:id/authorizations
router.post('/:id/authorizations', async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const actorId = req.user?.id || DEFAULT_USER_ID;
    const { id } = req.params;
    const { decision, authorizedBy, notes } = req.body;

    const { rows } = await query(
      `SELECT id, work_order_id FROM estimates WHERE workshop_id = $1 AND (reference = $2 OR id::text = $2)`,
      [workshopId, id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Estimate not found' });
    }

    const est = rows[0];
    const newStatus = decision === 'approve' ? 'approved' : 'declined';

    await query(
      `UPDATE estimates SET status = $1, updated_at = NOW() WHERE id = $2`,
      [newStatus, est.id]
    );

    await query(
      `INSERT INTO estimate_authorizations (estimate_id, decision, authorized_by, notes)
       VALUES ($1, $2, $3, $4)`,
      [est.id, decision, authorizedBy || 'Customer', notes || null]
    );

    // If approved, update work order from awaiting_approval to ready_to_start
    if (newStatus === 'approved') {
      await query(
        `UPDATE work_orders SET status = 'ready_to_start', updated_at = NOW()
         WHERE id = $1 AND status = 'awaiting_approval'`,
        [est.work_order_id]
      );
    }

    await logAudit(workshopId, actorId, 'AUTHORIZE_ESTIMATE', 'estimate', est.id, { decision, authorizedBy });

    res.json({ success: true, estimateId: est.id, status: newStatus });
  } catch (err) {
    next(err);
  }
});

export default router;
