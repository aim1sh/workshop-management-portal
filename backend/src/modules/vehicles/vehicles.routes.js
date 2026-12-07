import { Router } from 'express';
import { query } from '../../shared/db.js';
import { DEFAULT_WORKSHOP_ID, requirePermission } from '../../middleware/auth.js';

const router = Router();

// GET /api/vehicles/search — Rapid search for intake auto-completion
router.get('/search', requirePermission('vehicles', 'view'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const q = (req.query.q || req.query.query || '').trim();
    if (!q) {
      return res.json({ items: [] });
    }

    const { rows } = await query(
      `SELECT 
        v.id as vehicle_id,
        v.make,
        v.model,
        v.year,
        v.registration,
        v.vin,
        v.engine_number,
        v.current_mileage_km,
        c.id as customer_id,
        c.full_name as customer_name,
        c.phone as customer_phone
       FROM vehicles v
       LEFT JOIN customer_vehicle_ownerships cvo ON cvo.vehicle_id = v.id AND cvo.is_primary = true
       LEFT JOIN customers c ON c.id = cvo.customer_id
       WHERE v.workshop_id = $1 AND v.is_active = true
         AND (
           v.registration ILIKE $2 OR 
           c.phone ILIKE $2 OR 
           v.vin ILIKE $2 OR 
           v.engine_number ILIKE $2 OR
           c.full_name ILIKE $2
         )
       ORDER BY v.updated_at DESC
       LIMIT 10`,
      [workshopId, `%${q}%`]
    );

    const items = rows.map(r => ({
      id: r.vehicle_id,
      plate: r.registration,
      make: r.make,
      model: r.model,
      vehicle: `${r.year ? r.year + ' ' : ''}${r.make} ${r.model}`.trim(),
      year: r.year,
      vin: r.vin || '',
      engineNumber: r.engine_number || '',
      mileage: r.current_mileage_km || null,
      customerId: r.customer_id,
      customerName: r.customer_name || 'Walk-in',
      customerPhone: r.customer_phone || '',
    }));

    res.json({ items });
  } catch (err) {
    next(err);
  }
});

// GET /api/vehicles — List all vehicles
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
        v.engine_number,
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
      sql += ` AND (v.registration ILIKE $${params.length} OR v.make ILIKE $${params.length} OR v.model ILIKE $${params.length} OR v.vin ILIKE $${params.length} OR v.engine_number ILIKE $${params.length})`;
    }

    sql += ` ORDER BY v.registration ASC`;

    const { rows } = await query(sql, params);
    const items = rows.map(r => ({
      id: r.id,
      plate: r.registration,
      vehicle: `${r.year ? r.year + ' ' : ''}${r.make} ${r.model}`.trim(),
      make: r.make,
      model: r.model,
      year: r.year,
      vin: r.vin || '',
      engineNumber: r.engine_number || '',
      mileage: r.current_mileage_km ? `${r.current_mileage_km.toLocaleString()} km` : '—',
      currentMileageKm: r.current_mileage_km || null,
      owner: r.owner_name || 'Walk-in',
      ownerPhone: r.owner_phone || '',
    }));

    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

// GET /api/vehicles/:id/history — Real vehicle service history from PostgreSQL
router.get('/:id/history', requirePermission('vehicles', 'view'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { id } = req.params;

    // 1. Locate vehicle by UUID or registration plate
    const { rows: vRows } = await query(
      `SELECT 
        v.id, v.make, v.model, v.year, v.registration, v.vin, v.engine_number, v.current_mileage_km,
        c.id as customer_id, c.full_name as owner_name, c.phone as owner_phone
       FROM vehicles v
       LEFT JOIN customer_vehicle_ownerships cvo ON cvo.vehicle_id = v.id AND cvo.is_primary = true
       LEFT JOIN customers c ON c.id = cvo.customer_id
       WHERE v.workshop_id = $1 AND (v.id::text = $2 OR v.registration ILIKE $2)
       LIMIT 1`,
      [workshopId, id]
    );

    if (vRows.length === 0) {
      return res.json({
        total: 0,
        vehicle: null,
        history: [],
      });
    }

    const vehicle = vRows[0];

    // 2. Query all work orders for this vehicle
    const { rows: woRows } = await query(
      `SELECT 
        wo.id,
        wo.job_reference,
        wo.status,
        wo.priority,
        wo.service_summary,
        wo.customer_complaint,
        wo.internal_notes,
        wo.odometer_in,
        wo.fuel_level,
        wo.due_at,
        wo.created_at,
        wo.completed_at,
        wo.delivered_at,
        u.full_name as technician_name,
        COALESCE(inv.total, est.total, 0) as total_amount,
        inv.reference as invoice_number,
        inv.status as invoice_status
       FROM work_orders wo
       LEFT JOIN users u ON u.id = wo.technician_id
       LEFT JOIN estimates est ON est.work_order_id = wo.id
       LEFT JOIN invoices inv ON inv.work_order_id = wo.id
       WHERE wo.vehicle_id = $1 AND wo.workshop_id = $2
       ORDER BY wo.created_at DESC`,
      [vehicle.id, workshopId]
    );

    if (woRows.length === 0) {
      return res.json({
        total: 0,
        vehicle: {
          id: vehicle.id,
          plate: vehicle.registration,
          vehicle: `${vehicle.year ? vehicle.year + ' ' : ''}${vehicle.make} ${vehicle.model}`.trim(),
          vin: vehicle.vin || '',
          engineNumber: vehicle.engine_number || '',
          mileage: vehicle.current_mileage_km ? `${vehicle.current_mileage_km.toLocaleString()} km` : '—',
          owner: vehicle.owner_name || 'Walk-in',
          ownerPhone: vehicle.owner_phone || '',
        },
        history: [],
      });
    }

    const woIds = woRows.map(r => r.id);

    // 3. Query tasks for these work orders
    const { rows: taskRows } = await query(
      `SELECT work_order_id, title, description, labor_minutes, is_completed
       FROM work_order_tasks
       WHERE work_order_id = ANY($1)
       ORDER BY sort_order ASC`,
      [woIds]
    );

    // 4. Query parts used (from stock_movements issues and estimate_line_items)
    const { rows: partMovements } = await query(
      `SELECT sm.work_order_id, p.name as part_name, p.sku, sm.quantity, sm.unit_cost
       FROM stock_movements sm
       JOIN parts p ON p.id = sm.part_id
       WHERE sm.work_order_id = ANY($1) AND sm.movement_type = 'issue'`,
      [woIds]
    );

    const { rows: estimateParts } = await query(
      `SELECT est.work_order_id, eli.description as part_name, p.sku, eli.quantity, eli.unit_price as unit_cost
       FROM estimate_line_items eli
       JOIN estimates est ON est.id = eli.estimate_id
       LEFT JOIN parts p ON p.id = eli.part_id
       WHERE est.work_order_id = ANY($1) AND eli.item_type = 'part'`,
      [woIds]
    );

    // Map tasks and parts by work_order_id
    const tasksByWo = {};
    taskRows.forEach(t => {
      if (!tasksByWo[t.work_order_id]) tasksByWo[t.work_order_id] = [];
      tasksByWo[t.work_order_id].push({
        title: t.title,
        description: t.description,
        laborMinutes: t.labor_minutes,
        isCompleted: t.is_completed,
      });
    });

    const partsByWo = {};
    [...partMovements, ...estimateParts].forEach(p => {
      if (!partsByWo[p.work_order_id]) partsByWo[p.work_order_id] = [];
      // avoid exact duplicates in display
      const exists = partsByWo[p.work_order_id].some(existing => existing.partName === p.part_name);
      if (!exists) {
        partsByWo[p.work_order_id].push({
          partName: p.part_name,
          sku: p.sku || 'GEN-PART',
          quantity: Number(p.quantity) || 1,
          unitCost: Number(p.unit_cost) || 0,
        });
      }
    });

    const history = woRows.map(wo => ({
      id: wo.job_reference || `WO-${wo.id.replaceAll('-', '').slice(-16).toUpperCase()}`,
      dbId: wo.id,
      jobReference: wo.job_reference || `WO-${wo.id.replaceAll('-', '').slice(-16).toUpperCase()}`,
      serviceSummary: wo.service_summary,
      customerComplaint: wo.customer_complaint || '',
      status: wo.status,
      priority: wo.priority,
      odometer: wo.odometer_in || null,
      fuelLevel: wo.fuel_level || '1/2',
      technician: wo.technician_name || 'Assigned Technician',
      createdAt: wo.created_at,
      completedAt: wo.completed_at,
      deliveredAt: wo.delivered_at,
      totalAmount: Number(wo.total_amount) || 0,
      invoiceNumber: wo.invoice_number || null,
      invoiceStatus: wo.invoice_status || null,
      tasks: tasksByWo[wo.id] || [],
      parts: partsByWo[wo.id] || [],
    }));

    res.json({
      total: history.length,
      vehicle: {
        id: vehicle.id,
        plate: vehicle.registration,
        vehicle: `${vehicle.year ? vehicle.year + ' ' : ''}${vehicle.make} ${vehicle.model}`.trim(),
        make: vehicle.make,
        model: vehicle.model,
        year: vehicle.year,
        vin: vehicle.vin || '',
        engineNumber: vehicle.engine_number || '',
        mileage: vehicle.current_mileage_km ? `${vehicle.current_mileage_km.toLocaleString()} km` : '—',
        owner: vehicle.owner_name || 'Walk-in',
        ownerPhone: vehicle.owner_phone || '',
      },
      history,
    });
  } catch (err) {
    console.error('VEHICLE HISTORY ERROR:', err);
    next(err);
  }
});

// POST /api/vehicles — Register a new vehicle
router.post('/', requirePermission('vehicles', 'create'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { make, model, year, plate, customerId, mileage, vin, engineNumber } = req.body;

    if (!plate || !make || !model) {
      return res.status(400).json({ code: 'VALIDATION_ERROR', message: 'Registration plate, make, and model are required.' });
    }

    // Check if vehicle with plate already exists in workshop
    const { rows: existing } = await query(
      `SELECT id FROM vehicles WHERE workshop_id = $1 AND registration = $2 LIMIT 1`,
      [workshopId, plate.toUpperCase()]
    );

    let vehicleId;
    if (existing.length > 0) {
      vehicleId = existing[0].id;
      await query(
        `UPDATE vehicles SET 
          make = $1, model = $2, 
          year = COALESCE($3, year),
          current_mileage_km = COALESCE($4, current_mileage_km),
          vin = COALESCE($5, vin),
          engine_number = COALESCE($6, engine_number),
          updated_at = NOW()
         WHERE id = $7`,
        [make, model, year ? parseInt(year, 10) : null, mileage ? parseInt(mileage, 10) : null, vin || null, engineNumber || null, vehicleId]
      );
    } else {
      const { rows } = await query(
        `INSERT INTO vehicles (workshop_id, make, model, year, registration, current_mileage_km, vin, engine_number)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [
          workshopId,
          make,
          model,
          year ? parseInt(year, 10) : null,
          plate.toUpperCase(),
          mileage ? parseInt(mileage, 10) : null,
          vin || null,
          engineNumber || null,
        ]
      );
      vehicleId = rows[0].id;
    }

    if (customerId) {
      await query(
        `INSERT INTO customer_vehicle_ownerships (customer_id, vehicle_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [customerId, vehicleId]
      );
    }

    res.status(201).json({ id: vehicleId, plate: plate.toUpperCase(), make, model, vin, engineNumber });
  } catch (err) {
    next(err);
  }
});

export default router;
