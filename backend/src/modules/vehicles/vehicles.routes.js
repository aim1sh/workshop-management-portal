import { Router } from 'express';
import { query } from '../../shared/db.js';
import { DEFAULT_WORKSHOP_ID, requirePermission } from '../../middleware/auth.js';

const router = Router();

// GET /api/vehicles
router.get('/', requirePermission('vehicles', 'view'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { search } = req.query;

    let sql = `
      SELECT 
        v.id,
        v.make,
        v.model,
        v.year,
        v.registration,
        v.vin,
        v.current_mileage_km,
        c.full_name as owner_name,
        c.phone as owner_phone
      FROM vehicles v
      LEFT JOIN customer_vehicle_ownerships cvo ON cvo.vehicle_id = v.id AND cvo.is_primary = true
      LEFT JOIN customers c ON c.id = cvo.customer_id
      WHERE v.workshop_id = $1 AND v.is_active = true
    `;
    const params = [workshopId];

    if (search) {
      params.push(`%${search}%`);
      sql += ` AND (v.registration ILIKE $${params.length} OR v.make ILIKE $${params.length} OR v.model ILIKE $${params.length})`;
    }

    sql += ` ORDER BY v.registration ASC`;

    const { rows } = await query(sql, params);
    const items = rows.map(r => ({
      id: r.id,
      plate: r.registration,
      vehicle: `${r.year ? r.year + ' ' : ''}${r.make} ${r.model}`,
      make: r.make,
      model: r.model,
      year: r.year,
      mileage: r.current_mileage_km ? `${r.current_mileage_km.toLocaleString()} km` : '—',
      owner: r.owner_name || 'Walk-in',
      ownerPhone: r.owner_phone || '',
    }));

    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

// POST /api/vehicles
router.post('/', requirePermission('vehicles', 'create'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { make, model, year, plate, customerId, mileage } = req.body;

    const { rows } = await query(
      `INSERT INTO vehicles (workshop_id, make, model, year, registration, current_mileage_km)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [workshopId, make, model, year ? parseInt(year, 10) : null, plate.toUpperCase(), mileage ? parseInt(mileage, 10) : null]
    );

    const vehicleId = rows[0].id;
    if (customerId) {
      await query(
        `INSERT INTO customer_vehicle_ownerships (customer_id, vehicle_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [customerId, vehicleId]
      );
    }

    res.status(201).json({ id: vehicleId, plate, make, model });
  } catch (err) {
    next(err);
  }
});

export default router;
