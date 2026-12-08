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
    customerId: row.customer_id,
    phone: row.customer_phone || '',
    email: row.customer_email || '',
    vehicle: row.vehicle_name,
    vehicleId: row.vehicle_id,
    year: row.vehicle_year || '',
    make: row.vehicle_make || '',
    model: row.vehicle_model || '',
    plate: row.registration,
    service: row.service_name,
    serviceId: row.service_id,
    serviceDescription: row.service_description || '',
    servicePrice: row.service_price ? parseFloat(row.service_price) : 0,
    time: row.custom_time || time,
    date: row.custom_date || date,
    scheduledAt: row.scheduled_at,
    durationMinutes: row.duration_minutes || 60,
    technician: row.technician_name || 'Unassigned',
    technicianId: row.technician_id,
    status: statusMap[row.status] || row.status,
    rawStatus: row.status,
    source: row.source === 'portal' || row.source === 'PitPerks' ? 'Portal' : 'Manual',
    notes: row.customer_notes || '',
    internalNotes: row.internal_notes || '',
    customerComplaint: row.customer_complaint || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    workOrderId: row.work_order_id || null,
    workOrderReference: row.work_order_reference || null,
    invoiceReference: row.invoice_reference || null,
    invoiceAmount: row.invoice_amount ? parseFloat(row.invoice_amount) : null,
    paymentStatus: row.payment_status || null,
  };
}

const BOOKINGS_BASE_CTE = `
  WITH numbered_bookings AS (
    SELECT 
      b.id,
      b.workshop_id,
      b.scheduled_at,
      b.duration_minutes,
      b.status,
      b.source,
      b.service_name,
      b.customer_notes,
      b.internal_notes,
      b.created_at,
      b.updated_at,
      c.id as customer_id,
      c.full_name as customer_name,
      c.phone as customer_phone,
      c.email as customer_email,
      v.id as vehicle_id,
      CONCAT(v.year, ' ', v.make, ' ', v.model) as vehicle_name,
      v.registration,
      v.year as vehicle_year,
      v.make as vehicle_make,
      v.model as vehicle_model,
      u.id as technician_id,
      u.full_name as technician_name,
      s.id as service_id,
      s.description as service_description,
      s.base_price as service_price,
      wo.id as work_order_id,
      wo.job_reference as work_order_reference,
      wo.customer_complaint as customer_complaint,
      inv.reference as invoice_reference,
      inv.total as invoice_amount,
      inv.amount_paid as invoice_amount_paid,
      CASE 
        WHEN inv.id IS NULL THEN NULL
        WHEN inv.amount_paid >= inv.total AND inv.total > 0 THEN 'Paid'
        WHEN inv.amount_paid > 0 THEN 'Partially Paid'
        WHEN inv.status = 'paid' THEN 'Paid'
        ELSE 'Unpaid'
      END as payment_status,
      TO_CHAR(b.scheduled_at AT TIME ZONE 'Asia/Karachi', 'HH24:MI') as time_str,
      TO_CHAR(b.scheduled_at AT TIME ZONE 'Asia/Karachi', 'YYYY-MM-DD') as date_str,
      'BK-' || (1047 + ROW_NUMBER() OVER (PARTITION BY b.workshop_id ORDER BY b.created_at ASC, b.id ASC)) as ref_id
    FROM bookings b
    JOIN customers c ON c.id = b.customer_id
    JOIN vehicles v ON v.id = b.vehicle_id
    LEFT JOIN services s ON s.id = b.service_id
    LEFT JOIN users u ON u.id = b.technician_id
    LEFT JOIN work_orders wo ON wo.booking_id = b.id
    LEFT JOIN invoices inv ON inv.work_order_id = wo.id
    WHERE b.workshop_id = $1
  )
`;

// GET /api/bookings
router.get('/', requirePermission('bookings', 'view'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { status, date, search, sort = 'created_at_desc' } = req.query;

    let sql = `
      ${BOOKINGS_BASE_CTE}
      SELECT * FROM numbered_bookings
      WHERE 1=1
    `;
    const params = [workshopId];

    if (status) {
      const dbStatus = status.toLowerCase().replace(/[\s-]/g, '_');
      params.push(dbStatus);
      sql += ` AND status = $${params.length}`;
    }

    if (date) {
      params.push(date);
      sql += ` AND scheduled_at::date = $${params.length}::date`;
    }

    if (search) {
      params.push(`%${search}%`);
      sql += ` AND (customer_name ILIKE $${params.length} OR registration ILIKE $${params.length} OR service_name ILIKE $${params.length} OR ref_id ILIKE $${params.length})`;
    }

    // Default newest created first
    if (sort === 'scheduled_asc') {
      sql += ` ORDER BY scheduled_at ASC, created_at DESC`;
    } else if (sort === 'scheduled_desc') {
      sql += ` ORDER BY scheduled_at DESC, created_at DESC`;
    } else if (sort === 'created_at_asc') {
      sql += ` ORDER BY created_at ASC, scheduled_at ASC`;
    } else {
      sql += ` ORDER BY created_at DESC, scheduled_at DESC`;
    }

    const { rows } = await query(sql, params);
    const items = rows.map((r) => formatBooking(r));

    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

// GET /api/bookings/:id
router.get('/:id', requirePermission('bookings', 'view'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { id } = req.params;

    const sql = `
      ${BOOKINGS_BASE_CTE}
      SELECT * FROM numbered_bookings
      WHERE id::text = $2 OR ref_id = UPPER($2)
    `;

    const { rows } = await query(sql, [workshopId, id]);
    if (rows.length === 0) {
      throw new NotFoundError('Booking');
    }

    const booking = formatBooking(rows[0]);

    // Fetch timeline from booking_status_history
    const { rows: historyRows } = await query(
      `SELECT h.id, h.from_status, h.to_status, h.notes, h.changed_at, u.full_name as changed_by_name
       FROM booking_status_history h
       LEFT JOIN users u ON u.id = h.changed_by
       WHERE h.booking_id = $1
       ORDER BY h.changed_at ASC`,
      [booking.dbId]
    );

    const statusMap = {
      pending: 'Pending',
      confirmed: 'Confirmed',
      checked_in: 'Checked In',
      in_progress: 'In Progress',
      completed: 'Completed',
      cancelled: 'Cancelled',
      no_show: 'No-show',
    };

    const timeline = historyRows.map((h) => ({
      id: h.id,
      fromStatus: statusMap[h.from_status] || h.from_status,
      toStatus: statusMap[h.to_status] || h.to_status,
      notes: h.notes,
      changedAt: h.changed_at,
      changedBy: h.changed_by_name || 'Staff',
    }));

    if (timeline.length === 0 && booking.createdAt) {
      timeline.push({
        id: 'init',
        fromStatus: null,
        toStatus: 'Pending',
        notes: 'Initial booking created',
        changedAt: booking.createdAt,
        changedBy: 'System',
      });
    }

    booking.timeline = timeline;
    res.json(booking);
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

    const bookingDate = date || new Date().toISOString().split('T')[0];
    const bookingTime = time || '10:00';
    // Format timestamp in Asia/Karachi timezone
    const scheduledTimestamp = `${bookingDate}T${bookingTime}:00+05:00`;

    // 1. Resolve technician user ID
    let technicianId = null;
    if (technician && technician !== 'Unassigned') {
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
         RETURNING id, created_at`,
        [workshopId, customerId, vehicleId, technicianId, serviceName, scheduledTimestamp, notes || null, actorId]
      );

      const bookingId = bookingRows[0].id;
      const createdAt = bookingRows[0].created_at;

      // 6. Record history
      await client.query(
        `INSERT INTO booking_status_history (booking_id, from_status, to_status, changed_by, notes)
         VALUES ($1, NULL, 'pending', $2, 'Initial booking creation')`,
        [bookingId, actorId]
      );

      const { rows: countRows } = await client.query(
        `SELECT COUNT(*)::int as count FROM bookings WHERE workshop_id = $1`,
        [workshopId]
      );
      const refId = `BK-${1047 + countRows[0].count}`;

      return {
        id: refId,
        dbId: bookingId,
        customer,
        customerId,
        phone: phone || '0300 0000000',
        vehicle: vehicle || 'Unknown Vehicle',
        vehicleId,
        plate: plate.toUpperCase(),
        service: serviceName,
        time: bookingTime,
        date: bookingDate,
        technician: technician || 'Unassigned',
        technicianId,
        status: 'Pending',
        rawStatus: 'pending',
        source: 'Manual',
        notes: notes || '',
        createdAt,
        scheduledAt: scheduledTimestamp,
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
    const { status, technician, time, date, internalNotes, internal_notes, customerNotes, customer_notes } = req.body;

    const findSql = `
      ${BOOKINGS_BASE_CTE}
      SELECT * FROM numbered_bookings
      WHERE id::text = $2 OR ref_id = UPPER($2)
    `;
    const { rows: found } = await query(findSql, [workshopId, id]);
    if (found.length === 0) {
      throw new NotFoundError('Booking');
    }
    const target = found[0];
    const realId = target.id;

    // 1. Status Transition with Business Logic validation
    if (status) {
      const dbStatus = status.toLowerCase().replace(/[\s-]/g, '_');
      const validStatuses = ['pending', 'confirmed', 'checked_in', 'in_progress', 'completed', 'cancelled', 'no_show'];
      if (!validStatuses.includes(dbStatus)) {
        throw new ValidationError(`Invalid booking status: ${status}`);
      }

      const currentStatus = target.status;
      if (currentStatus === 'completed' && dbStatus === 'pending') {
        throw new BusinessRuleError('A completed booking cannot be reverted to pending.');
      }
      if (currentStatus === 'cancelled' && (dbStatus === 'in_progress' || dbStatus === 'completed')) {
        throw new BusinessRuleError('A cancelled booking cannot be directly marked as in progress or completed.');
      }

      if (currentStatus !== dbStatus) {
        await query(
          `UPDATE bookings SET status = $1, updated_at = NOW() WHERE id = $2 AND workshop_id = $3`,
          [dbStatus, realId, workshopId]
        );
        await query(
          `INSERT INTO booking_status_history (booking_id, from_status, to_status, changed_by, notes)
           VALUES ($1, $2, $3, $4, $5)`,
          [realId, currentStatus, dbStatus, actorId, req.body.statusNotes || `Status updated to ${status}`]
        );
      }
    }

    // 2. Reassign technician
    if (technician !== undefined) {
      let newTechId = null;
      let newTechName = 'Unassigned';
      if (technician && technician !== 'Unassigned') {
        const { rows: techRows } = await query(
          `SELECT u.id, u.full_name FROM users u
           JOIN workshop_memberships m ON m.user_id = u.id AND m.workshop_id = $1
           WHERE u.full_name ILIKE $2 OR u.id::text = $2 LIMIT 1`,
          [workshopId, technician]
        );
        if (techRows.length > 0) {
          newTechId = techRows[0].id;
          newTechName = techRows[0].full_name;

          // Conflict check (45 min)
          const targetSched = target.scheduled_at;
          const { rows: conflicts } = await query(
            `SELECT id FROM bookings
             WHERE workshop_id = $1
               AND technician_id = $2
               AND id != $3
               AND status NOT IN ('cancelled', 'no_show')
               AND ABS(EXTRACT(EPOCH FROM (scheduled_at - $4::timestamptz))) < 45 * 60`,
            [workshopId, newTechId, realId, targetSched]
          );
          if (conflicts.length > 0) {
            throw new BusinessRuleError(`Scheduling conflict: ${newTechName} already has an active booking within 45 minutes.`);
          }
        }
      }

      if (target.technician_id !== newTechId) {
        await query(
          `UPDATE bookings SET technician_id = $1, updated_at = NOW() WHERE id = $2 AND workshop_id = $3`,
          [newTechId, realId, workshopId]
        );
        await query(
          `INSERT INTO booking_status_history (booking_id, to_status, changed_by, notes)
           VALUES ($1, $2, $3, $4)`,
          [realId, target.status, actorId, `Technician assigned to ${newTechName}`]
        );
      }
    }

    // 3. Reschedule Appointment Date / Time
    if (date || time) {
      const dt = new Date(target.scheduled_at);
      const currDate = dt.toISOString().split('T')[0];
      const currTime = dt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
      const newDate = date || currDate;
      const newTime = time || currTime;
      const newSchedTimestamp = `${newDate}T${newTime}:00+05:00`;

      // Check conflict if technician assigned
      const techId = target.technician_id;
      if (techId) {
        const { rows: conflicts } = await query(
          `SELECT id FROM bookings
           WHERE workshop_id = $1
             AND technician_id = $2
             AND id != $3
             AND status NOT IN ('cancelled', 'no_show')
             AND ABS(EXTRACT(EPOCH FROM (scheduled_at - $4::timestamptz))) < 45 * 60`,
          [workshopId, techId, realId, newSchedTimestamp]
        );
        if (conflicts.length > 0) {
          throw new BusinessRuleError('Scheduling conflict: technician already has an active booking within 45 minutes.');
        }
      }

      await query(
        `UPDATE bookings SET scheduled_at = $1, updated_at = NOW() WHERE id = $2 AND workshop_id = $3`,
        [newSchedTimestamp, realId, workshopId]
      );
      await query(
        `INSERT INTO booking_status_history (booking_id, to_status, changed_by, notes)
         VALUES ($1, $2, $3, $4)`,
        [realId, target.status, actorId, `Rescheduled to ${newDate} at ${newTime}`]
      );
    }

    // 4. Update internal / customer notes
    const inNotes = internalNotes !== undefined ? internalNotes : internal_notes;
    if (inNotes !== undefined) {
      await query(
        `UPDATE bookings SET internal_notes = $1, updated_at = NOW() WHERE id = $2 AND workshop_id = $3`,
        [inNotes, realId, workshopId]
      );
    }
    const custNotes = customerNotes !== undefined ? customerNotes : customer_notes;
    if (custNotes !== undefined) {
      await query(
        `UPDATE bookings SET customer_notes = $1, updated_at = NOW() WHERE id = $2 AND workshop_id = $3`,
        [custNotes, realId, workshopId]
      );
    }

    // Return the updated booking with timeline
    const { rows: updatedRows } = await query(findSql, [workshopId, realId]);
    const updated = formatBooking(updatedRows[0]);

    const { rows: historyRows } = await query(
      `SELECT h.id, h.from_status, h.to_status, h.notes, h.changed_at, u.full_name as changed_by_name
       FROM booking_status_history h
       LEFT JOIN users u ON u.id = h.changed_by
       WHERE h.booking_id = $1
       ORDER BY h.changed_at ASC`,
      [realId]
    );

    const statusMap = {
      pending: 'Pending',
      confirmed: 'Confirmed',
      checked_in: 'Checked In',
      in_progress: 'In Progress',
      completed: 'Completed',
      cancelled: 'Cancelled',
      no_show: 'No-show',
    };

    updated.timeline = historyRows.map((h) => ({
      id: h.id,
      fromStatus: statusMap[h.from_status] || h.from_status,
      toStatus: statusMap[h.to_status] || h.to_status,
      notes: h.notes,
      changedAt: h.changed_at,
      changedBy: h.changed_by_name || 'Staff',
    }));

    await logAudit(workshopId, actorId, 'UPDATE_BOOKING', 'booking', realId, {
      id: updated.id,
      status: updated.status,
    });

    res.json({ success: true, booking: updated });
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
