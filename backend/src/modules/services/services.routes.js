import { Router } from 'express';
import { query } from '../../shared/db.js';
import { DEFAULT_WORKSHOP_ID } from '../../middleware/auth.js';

const router = Router();

// GET /api/services
router.get('/', async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT 
        s.id,
        s.name,
        s.description,
        s.duration_minutes,
        s.base_price,
        s.status,
        c.name as category_name
       FROM services s
       LEFT JOIN service_categories c ON c.id = s.category_id
       WHERE s.workshop_id = $1 AND s.status = 'active'
       ORDER BY s.name ASC`,
      [workshopId]
    );

    const items = rows.map(r => ({
      id: r.id,
      name: r.name,
      category: r.category_name || 'General',
      duration: `${r.duration_minutes} min`,
      price: Number(r.base_price),
      description: r.description || '',
    }));

    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

// POST /api/services
router.post('/', async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { name, category, duration, price, description } = req.body;

    // Check or insert category
    let categoryId = null;
    if (category) {
      const { rows: catRows } = await query(
        `INSERT INTO service_categories (workshop_id, name) VALUES ($1, $2)
         ON CONFLICT (workshop_id, name) DO UPDATE SET name = EXCLUDED.name
         RETURNING id`,
        [workshopId, category]
      );
      categoryId = catRows[0]?.id;
    }

    const { rows } = await query(
      `INSERT INTO services (workshop_id, category_id, name, duration_minutes, base_price, description)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [workshopId, categoryId, name, parseInt(duration, 10) || 60, parseFloat(price) || 0, description || null]
    );

    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
});

export default router;
