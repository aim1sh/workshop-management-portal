import { Router } from 'express';
import { query } from '../../shared/db.js';
import { DEFAULT_WORKSHOP_ID } from '../../middleware/auth.js';

const router = Router();

// GET /api/employees
router.get('/', async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT 
        u.id,
        u.full_name as name,
        u.email,
        ep.phone,
        m.role,
        COALESCE(ep.specialty, 'General automotive') as specialty,
        COUNT(wo.id) FILTER (WHERE wo.status NOT IN ('delivered', 'ready_for_pickup')) as active_jobs
       FROM users u
       JOIN workshop_memberships m ON m.user_id = u.id AND m.workshop_id = $1
       LEFT JOIN employee_profiles ep ON ep.user_id = u.id AND ep.workshop_id = $1
       LEFT JOIN work_orders wo ON wo.technician_id = u.id AND wo.workshop_id = $1
       WHERE m.is_active = true AND m.role != 'owner'
       GROUP BY u.id, u.full_name, u.email, ep.phone, m.role, ep.specialty
       ORDER BY u.full_name ASC`,
      [workshopId]
    );

    const items = rows.map(r => ({
      id: r.id,
      name: r.name,
      role: r.role.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase()),
      specialty: r.specialty,
      activeJobs: parseInt(r.active_jobs || 0, 10),
      phone: r.phone || '0300 1234567',
      email: r.email,
      status: 'Active',
    }));

    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

// GET /api/technicians (Legacy compatibility)
router.get('/technicians-list', async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT u.full_name FROM users u
       JOIN workshop_memberships m ON m.user_id = u.id AND m.workshop_id = $1
       WHERE m.role IN ('technician', 'lead_technician') AND m.is_active = true
       ORDER BY u.full_name ASC`,
      [workshopId]
    );

    res.json(rows.map(r => r.full_name));
  } catch (err) {
    next(err);
  }
});

export default router;
