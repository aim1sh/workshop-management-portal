import { Router } from 'express';
import { query } from '../../shared/db.js';
import { DEFAULT_WORKSHOP_ID } from '../../middleware/auth.js';

const router = Router();

// GET /api/customers
router.get('/', async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { search } = req.query;

    let sql = `
      SELECT 
        c.id,
        c.full_name,
        c.phone,
        c.email,
        c.notes,
        c.total_visits,
        c.created_at,
        COUNT(DISTINCT v.id) as vehicle_count,
        MAX(wo.created_at) as last_visit
      FROM customers c
      LEFT JOIN customer_vehicle_ownerships cvo ON cvo.customer_id = c.id
      LEFT JOIN vehicles v ON v.id = cvo.vehicle_id
      LEFT JOIN work_orders wo ON wo.customer_id = c.id
      WHERE c.workshop_id = $1 AND c.is_active = true
    `;
    const params = [workshopId];

    if (search) {
      params.push(`%${search}%`);
      sql += ` AND (c.full_name ILIKE $${params.length} OR c.phone ILIKE $${params.length})`;
    }

    sql += ` GROUP BY c.id ORDER BY c.full_name ASC`;

    const { rows } = await query(sql, params);
    const items = rows.map((r, i) => ({
      id: r.id,
      name: r.full_name,
      phone: r.phone || '',
      email: r.email || '',
      vehicles: parseInt(r.vehicle_count || 0, 10),
      visits: parseInt(r.total_visits || 0, 10),
      lastVisit: r.last_visit ? new Date(r.last_visit).toISOString().split('T')[0] : '2024-10-24',
      status: 'Active',
      notes: r.notes || '',
    }));

    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

// POST /api/customers
router.post('/', async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { name, phone, email, notes } = req.body;

    const { rows } = await query(
      `INSERT INTO customers (workshop_id, full_name, phone, email, notes)
       VALUES ($1, $2, $3, $4, $5) RETURNING id, full_name, phone, email, created_at`,
      [workshopId, name, phone || null, email || null, notes || null]
    );

    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
});

export default router;
