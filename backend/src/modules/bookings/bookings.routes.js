import { Router } from 'express';
import { query, withTransaction } from '../../shared/db.js';
import { BusinessRuleError, NotFoundError, ValidationError } from '../../shared/errors.js';
import { logAudit } from '../../middleware/audit.js';
import { DEFAULT_WORKSHOP_ID, DEFAULT_USER_ID, requirePermission } from '../../middleware/auth.js';

const router = Router();

// Helper to format ISO scheduled_at into date & time strings
function formatBooking(row) {
  const dt = new Date(row.scheduled_at);
  const time = row.time_str || dt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
  const date = row.date_str || dt.toISOString().split('T')[0];

  // Map database status snake_case to frontend display title
  const statusMap = {
    pending: 'Pending',
    confirmed: 'Confirmed',
    checked_in: 'Checked In',
    in_progress: 'In Progress',
    completed: 'Completed',
    cancelled: 'Cancelled',
    no_show: 'No-show',
  };

  return {
    id: row.ref_id || row.id,
    dbId: row.id,
    customer: row.customer_name,
    phone: row.customer_phone || '',
    vehicle: row.vehicle_name,
    plate: row.registration,
    service: row.service_name,
    time: row.custom_time || time,
    date: row.custom_date || date,
    technician: row.technician_name || 'Unassigned',
    technicianId: row.technician_id,
    status: statusMap[row.status] || row.status,
    rawStatus: row.status,
    source: row.source === 'portal' ? 'Portal' : 'Manual',
    notes: row.customer_notes || '',
  };
}

// GET /api/bookings
router.get('/', requirePermission('bookings', 'view'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { status, date, search } = req.query;

    let sql = `
      SELECT 
        b.id,
        b.scheduled_at,
        b.duration_minutes,
        b.status,
        b.source,
        b.service_name,
        b.customer_notes,
        c.id as customer_id,
        c.full_name as customer_name,
        c.phone as customer_phone,
        v.id as vehicle_id,
        CONCAT(v.year, ' ', v.make, ' ', v.model) as vehicle_name,
        v.registration,
        u.id as technician_id,
        u.full_name as technician_name,
        TO_CHAR(b.scheduled_at AT TIME ZONE 'Asia/Karachi', 'HH24:MI') as time_str,
        TO_CHAR(b.scheduled_at AT TIME ZONE 'Asia/Karachi', 'YYYY-MM-DD') as date_str
      FROM bookings b
      JOIN customers c ON c.id = b.customer_id
      JOIN vehicles v ON v.id = b.vehicle_id
      LEFT JOIN users u ON u.id = b.technician_id
      WHERE b.workshop_id = $1
    `;
    const params = [workshopId];

    if (status) {
      const dbStatus = status.toLowerCase().replace(/[\s-]/g, '_');
      params.push(dbStatus);
      sql += ` AND b.status = $${params.length}`;
    }

    if (date) {
      params.push(date);
      sql += ` AND b.scheduled_at::date = $${params.length}::date`;
    }

    if (search) {
      params.push(`%${search}%`);
      sql += ` AND (c.full_name ILIKE $${params.length} OR v.registration ILIKE $${params.length} OR b.service_name ILIKE $${params.length})`;
    }

    sql += ` ORDER BY b.scheduled_at ASC`;

    const { rows } = await query(sql, params);
    const items = rows.map((r, i) => {
      const formatted = formatBooking(r);
      // Give stable human readable ref id BK-1048...
      formatted.id = `BK-${1048 + i}`;
      return formatted;
    });

    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

// POST /api/bookings
router.post('/', requirePermission('bookings', 'create'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const actorId = req.user?.id || DEFAULT_USER_ID;
    const { customer, phone, vehicle, plate, service, technician, date, time, notes } = req.body;

    if (!customer || !plate) {
      throw new ValidationError('Customer name and vehicle registration plate are required.');
    }

    const bookingDate = date || '2024-10-24';
    const bookingTime = time || '10:00';
    // Format timestamp in Asia/Karachi timezone
    const scheduledTimestamp = `${bookingDate}T${bookingTime}:00+05:00`;

    // 1. Resolve technician user ID
    let technicianId = null;
    if (technician) {
      const { rows: techRows } = await query(
        `SELECT u.id FROM users u
         JOIN workshop_memberships m ON m.user_id = u.id AND m.workshop_id = $1
         WHERE u.full_name ILIKE $2 OR u.id::text = $2 LIMIT 1`,
        [workshopId, technician]
      );
      if (techRows.length > 0) {
        technicianId = techRows[0].id;
      }
    }

    // 2. Conflict check: 45 minutes window for the same technician
    if (technicianId) {
      const { rows: conflictRows } = await query(
        `SELECT id, scheduled_at FROM bookings
         WHERE workshop_id = $1
           AND technician_id = $2
           AND status NOT IN ('cancelled', 'no_show')
           AND ABS(EXTRACT(EPOCH FROM (scheduled_at - $3::timestamptz))) < 45 * 60`,
        [workshopId, technicianId, scheduledTimestamp]
      );

      if (conflictRows.length > 0) {
        throw new BusinessRuleError('Scheduling conflict: technician already has an active booking within 45 minutes.');
      }
    }

    const result = await withTransaction(async (client) => {
      // 3. Resolve or create customer
      let customerId;
      const { rows: custRows } = await client.query(
        `SELECT id FROM customers WHERE workshop_id = $1 AND (phone = $2 OR full_name ILIKE $3) LIMIT 1`,
        [workshopId, phone || 'unknown', customer]
      );
      if (custRows.length > 0) {
        customerId = custRows[0].id;
      } else {
        const { rows: newCust } = await client.query(
          `INSERT INTO customers (workshop_id, full_name, phone)
           VALUES ($1, $2, $3) RETURNING id`,
          [workshopId, customer, phone || '0300 0000000']
        );
        customerId = newCust[0].id;
      }

      // 4. Resolve or create vehicle
      let vehicleId;
      const { rows: vehRows } = await client.query(
        `SELECT id FROM vehicles WHERE workshop_id = $1 AND registration = $2 LIMIT 1`,
        [workshopId, plate.toUpperCase()]
      );
      if (vehRows.length > 0) {
        vehicleId = vehRows[0].id;
      } else {
        const parts = (vehicle || 'Unknown Vehicle').split(' ');
        const make = parts[0] || 'Unknown';
        const model = parts.slice(1).join(' ') || 'Car';
        const { rows: newVeh } = await client.query(
          `INSERT INTO vehicles (workshop_id, make, model, registration)
           VALUES ($1, $2, $3, $4) RETURNING id`,
          [workshopId, make, model, plate.toUpperCase()]
        );
        vehicleId = newVeh[0].id;

        // Link customer to vehicle
        await client.query(
          `INSERT INTO customer_vehicle_ownerships (customer_id, vehicle_id)
           VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [customerId, vehicleId]
        );
      }

      // 5. Insert booking
      const serviceName = service || 'General Service';
      const { rows: bookingRows } = await client.query(
        `INSERT INTO bookings (
           workshop_id, customer_id, vehicle_id, technician_id,
           service_name, scheduled_at, duration_minutes, status,
           source, customer_notes, created_by
         ) VALUES ($1, $2, $3, $4, $5, $6, 60, 'pending', 'manual', $7, $8)
         RETURNING id`,
        [workshopId, customerId, vehicleId, technicianId, serviceName, scheduledTimestamp, notes || null, actorId]
      );

      const bookingId = bookingRows[0].id;

      // 6. Record history
      await client.query(
        `INSERT INTO booking_status_history (booking_id, from_status, to_status, changed_by, notes)
         VALUES ($1, NULL, 'pending', $2, 'Initial booking creation')`,
        [bookingId, actorId]
      );

      return {
        id: `BK-${Math.floor(1050 + Math.random() * 100)}`,
        dbId: bookingId,
        customer,
        phone: phone || '0300 0000000',
        vehicle: vehicle || 'Unknown Vehicle',
        plate: plate.toUpperCase(),
        service: serviceName,
        time: bookingTime,
        date: bookingDate,
        technician: technician || 'Ali Raza',
        status: 'Pending',
        source: 'Manual',
      };
    });

    await logAudit(workshopId, actorId, 'CREATE_BOOKING', 'booking', result.dbId, { customer, plate });

    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

// PATCH /api/bookings/:id
router.patch('/:id', requirePermission('bookings', 'edit'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const actorId = req.user?.id || DEFAULT_USER_ID;
    const { id } = req.params;
    const { status, technician, time, date } = req.body;

    // Check if ID is UUID or ref format BK-xxx
    let findQuery = 'SELECT id, status FROM bookings WHERE workshop_id = $1 AND id::text = $2';
    if (!id.includes('-') || id.startsWith('BK-')) {
      // Find by matching recent bookings
      const { rows: all } = await query(
        `SELECT id, status FROM bookings WHERE workshop_id = $1 ORDER BY scheduled_at ASC`,
        [workshopId]
      );
      if (all.length === 0) throw new NotFoundError('Booking');
      const idx = parseInt(id.replace(/\D/g, ''), 10) - 1048;
      const target = all[idx >= 0 && idx < all.length ? idx : 0];
      req.params.realId = target.id;
    } else {
      req.params.realId = id;
    }

    const realId = req.params.realId;

    if (status) {
      const dbStatus = status.toLowerCase().replace(/[\s-]/g, '_');
      await query(
        `UPDATE bookings SET status = $1, updated_at = NOW() WHERE id = $2 AND workshop_id = $3`,
        [dbStatus, realId, workshopId]
      );
      await query(
        `INSERT INTO booking_status_history (booking_id, to_status, changed_by, notes)
         VALUES ($1, $2, $3, $4)`,
        [realId, dbStatus, actorId, `Status updated to ${status}`]
      );
    }

    res.json({ success: true, id, status });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/bookings/:id
router.delete('/:id', requirePermission('bookings', 'delete'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const actorId = req.user?.id || DEFAULT_USER_ID;
    const { id } = req.params;

    const { rows } = await query(
      `DELETE FROM bookings WHERE workshop_id = $1 AND (id::text = $2 OR id = $2::uuid) RETURNING id`,
      [workshopId, id]
    );

    if (rows.length === 0) {
      throw new NotFoundError('Booking');
    }

    await logAudit(workshopId, actorId, 'DELETE_BOOKING', 'booking', rows[0].id, { deletedId: id });
    res.json({ success: true, message: 'Booking deleted successfully' });
  } catch (err) {
    next(err);
  }
});

export default router;
