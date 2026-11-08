import { Router } from 'express';
import { query } from '../../shared/db.js';
import { DEFAULT_WORKSHOP_ID } from '../../middleware/auth.js';

const router = Router();

// GET /api/activity
router.get('/', async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT 
        a.id,
        a.action,
        a.entity_type,
        a.entity_id,
        a.after_state as details,
        a.created_at,
        u.full_name as actor_name
       FROM audit_log a
       LEFT JOIN users u ON u.id = a.user_id
       WHERE a.workshop_id = $1
       ORDER BY a.created_at DESC
       LIMIT 50`,
      [workshopId]
    );

    const items = rows.map(r => ({
      id: r.id,
      action: r.action,
      type: r.entity_type,
      user: r.actor_name || 'Hassan Ahmed',
      time: r.created_at,
      details: r.details,
    }));

    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

export default router;
