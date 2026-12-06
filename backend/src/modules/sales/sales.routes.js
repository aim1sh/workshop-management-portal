import { Router } from 'express';
import { query, withTransaction } from '../../shared/db.js';
import { DEFAULT_WORKSHOP_ID, requirePermission } from '../../middleware/auth.js';
import { requireModule } from '../../middleware/tenantAccess.js';
import { ValidationError, NotFoundError, BusinessRuleError } from '../../shared/errors.js';
import { logAudit } from '../../middleware/audit.js';

const router = Router();

// ==========================================
// 1. Customer Leads / CRM (sales_crm)
// ==========================================
router.get('/leads', requireModule('sales_crm'), requirePermission('customers', 'view'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT l.*, u.full_name AS assigned_name
       FROM sales_leads l
       LEFT JOIN users u ON u.id = l.assigned_to
       WHERE l.dealership_id = $1
       ORDER BY l.created_at DESC`,
      [dealershipId]
    );
    res.json({ total: rows.length, items: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/leads', requireModule('sales_crm'), requirePermission('customers', 'create'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || DEFAULT_WORKSHOP_ID;
    const { leadName, phone, email, interestedModel, source, notes } = req.body || {};
    if (!leadName || !phone || !interestedModel) {
      throw new ValidationError('leadName, phone, and interestedModel are required.');
    }
    const { rows } = await query(
      `INSERT INTO sales_leads (dealership_id, lead_name, phone, email, interested_model, source, assigned_to, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [dealershipId, leadName, phone, email || null, interestedModel, source || 'walk_in', req.user?.id || null, notes || null]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
});

router.patch('/leads/:id', requireModule('sales_crm'), requirePermission('customers', 'edit'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || DEFAULT_WORKSHOP_ID;
    const { status, notes } = req.body || {};
    const { rows } = await query(
      `UPDATE sales_leads
       SET status = COALESCE($3, status), notes = COALESCE($4, notes), updated_at = NOW()
       WHERE id = $1 AND dealership_id = $2
       RETURNING *`,
      [req.params.id, dealershipId, status || null, notes ?? null]
    );
    if (rows.length === 0) throw new NotFoundError('Sales Lead');
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 2. Showroom Stock (showroom_stock)
// ==========================================
router.get('/stock', requireModule('showroom_stock'), requirePermission('vehicles', 'view'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT * FROM showroom_vehicles
       WHERE dealership_id = $1
       ORDER BY created_at DESC`,
      [dealershipId]
    );
    res.json({ total: rows.length, items: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/stock', requireModule('showroom_stock'), requirePermission('vehicles', 'create'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || DEFAULT_WORKSHOP_ID;
    const { make, model, variant, year, color, vin, chassisNumber, engineNumber, costPrice, askingPrice } = req.body || {};
    if (!make || !model || !vin) {
      throw new ValidationError('make, model, and vin are required.');
    }
    const { rows } = await query(
      `INSERT INTO showroom_vehicles (
         dealership_id, make, model, variant, year, color, vin, chassis_number, engine_number, cost_price, asking_price
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [
        dealershipId,
        make,
        model,
        variant || null,
        Number(year) || 2026,
        color || null,
        vin.toUpperCase().trim(),
        chassisNumber || null,
        engineNumber || null,
        Number(costPrice) || 0,
        Number(askingPrice) || 0,
      ]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 3. Vehicle Sales Bookings (sales_bookings)
// ==========================================
router.get('/bookings', requireModule('sales_bookings'), requirePermission('bookings', 'view'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT b.*, c.full_name AS customer_name, c.phone AS customer_phone,
              sv.make, sv.model, sv.variant, sv.vin, sv.color
       FROM vehicle_sales_bookings b
       JOIN customers c ON c.id = b.customer_id
       LEFT JOIN showroom_vehicles sv ON sv.id = b.showroom_vehicle_id
       WHERE b.dealership_id = $1
       ORDER BY b.created_at DESC`,
      [dealershipId]
    );
    res.json({ total: rows.length, items: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/bookings', requireModule('sales_bookings'), requirePermission('bookings', 'create'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || DEFAULT_WORKSHOP_ID;
    const { customerId, showroomVehicleId, totalPrice, advancePaid, notes } = req.body || {};
    if (!customerId) throw new ValidationError('customerId is required.');

    const booking = await withTransaction(async (client) => {
      if (showroomVehicleId) {
        const { rows: svRows } = await client.query(
          `SELECT id, status, asking_price FROM showroom_vehicles WHERE id = $1 AND dealership_id = $2`,
          [showroomVehicleId, dealershipId]
        );
        if (svRows.length === 0) throw new NotFoundError('Showroom Vehicle');
        if (svRows[0].status !== 'in_stock') {
          throw new BusinessRuleError(`Vehicle is currently '${svRows[0].status}' and cannot be booked.`);
        }
        await client.query(
          `UPDATE showroom_vehicles SET status = 'reserved', updated_at = NOW() WHERE id = $1`,
          [showroomVehicleId]
        );
      }

      const pboNumber = `PBO-${Date.now().toString().slice(-6)}`;
      const { rows } = await client.query(
        `INSERT INTO vehicle_sales_bookings (
           dealership_id, pbo_number, customer_id, showroom_vehicle_id, salesperson_id, total_price, advance_paid, status, notes
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING *`,
        [
          dealershipId,
          pboNumber,
          customerId,
          showroomVehicleId || null,
          req.user?.id || null,
          Number(totalPrice) || 0,
          Number(advancePaid) || 0,
          showroomVehicleId ? 'allocated' : 'confirmed',
          notes || null,
        ]
      );
      return rows[0];
    });

    res.status(201).json(booking);
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 4. Refunds & Cancellations (sales_refunds)
// ==========================================
router.get('/refunds', requireModule('sales_refunds'), requirePermission('invoices', 'view'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT r.*, b.pbo_number, c.full_name AS customer_name
       FROM vehicle_booking_refunds r
       JOIN vehicle_sales_bookings b ON b.id = r.booking_id
       JOIN customers c ON c.id = b.customer_id
       WHERE r.dealership_id = $1
       ORDER BY r.created_at DESC`,
      [dealershipId]
    );
    res.json({ total: rows.length, items: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/refunds', requireModule('sales_refunds'), requirePermission('invoices', 'create'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || DEFAULT_WORKSHOP_ID;
    const { bookingId, refundAmount, reason } = req.body || {};
    if (!bookingId || !reason) throw new ValidationError('bookingId and reason are required.');

    const refund = await withTransaction(async (client) => {
      const { rows: bRows } = await client.query(
        `SELECT * FROM vehicle_sales_bookings WHERE id = $1 AND dealership_id = $2`,
        [bookingId, dealershipId]
      );
      if (bRows.length === 0) throw new NotFoundError('Vehicle Sales Booking');
      const bk = bRows[0];
      if (bk.status === 'delivered') {
        throw new BusinessRuleError('Cannot cancel or refund an already delivered vehicle.');
      }

      const { rows: rRows } = await client.query(
        `INSERT INTO vehicle_booking_refunds (dealership_id, booking_id, refund_amount, reason, status, requested_by, approved_by, processed_at)
         VALUES ($1, $2, $3, $4, 'processed', $5, $5, NOW())
         RETURNING *`,
        [dealershipId, bookingId, Number(refundAmount ?? bk.advance_paid) || 0, reason, req.user?.id || null]
      );

      await client.query(
        `UPDATE vehicle_sales_bookings SET status = 'cancelled', updated_at = NOW() WHERE id = $1`,
        [bookingId]
      );

      if (bk.showroom_vehicle_id) {
        await client.query(
          `UPDATE showroom_vehicles SET status = 'in_stock', updated_at = NOW() WHERE id = $1`,
          [bk.showroom_vehicle_id]
        );
      }

      return rRows[0];
    });

    res.status(201).json(refund);
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 5. Vehicle Delivery & Gate Pass (sales_delivery)
// ==========================================
router.get('/deliveries', requireModule('sales_delivery'), requirePermission('vehicles', 'view'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT d.*, b.pbo_number, c.full_name AS customer_name, sv.make, sv.model, sv.vin
       FROM vehicle_deliveries d
       JOIN vehicle_sales_bookings b ON b.id = d.booking_id
       JOIN customers c ON c.id = d.customer_id
       LEFT JOIN showroom_vehicles sv ON sv.id = d.showroom_vehicle_id
       WHERE d.dealership_id = $1
       ORDER BY d.delivered_at DESC`,
      [dealershipId]
    );
    res.json({ total: rows.length, items: rows });
  } catch (err) {
    next(err);
  }
});

router.post('/deliveries', requireModule('sales_delivery'), requirePermission('vehicles', 'create'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || DEFAULT_WORKSHOP_ID;
    const workshopId = req.workshopId || dealershipId;
    const { bookingId, odometerAtDelivery, notes } = req.body || {};
    if (!bookingId) throw new ValidationError('bookingId is required.');

    const delivery = await withTransaction(async (client) => {
      const { rows: bRows } = await client.query(
        `SELECT b.*, sv.make, sv.model, sv.year, sv.vin, sv.color
         FROM vehicle_sales_bookings b
         LEFT JOIN showroom_vehicles sv ON sv.id = b.showroom_vehicle_id
         WHERE b.id = $1 AND b.dealership_id = $2`,
        [bookingId, dealershipId]
      );
      if (bRows.length === 0) throw new NotFoundError('Vehicle Sales Booking');
      const bk = bRows[0];
      if (bk.status === 'cancelled' || bk.status === 'delivered') {
        throw new BusinessRuleError(`Booking is '${bk.status}' and cannot be delivered.`);
      }

      const gatePassNumber = `GP-${Date.now().toString().slice(-6)}`;
      const { rows: dRows } = await client.query(
        `INSERT INTO vehicle_deliveries (
           dealership_id, booking_id, showroom_vehicle_id, customer_id, gate_pass_number, delivered_by, odometer_at_delivery, notes
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [
          dealershipId,
          bookingId,
          bk.showroom_vehicle_id,
          bk.customer_id,
          gatePassNumber,
          req.user?.id || null,
          Number(odometerAtDelivery) || 0,
          notes || null,
        ]
      );

      await client.query(
        `UPDATE vehicle_sales_bookings SET status = 'delivered', updated_at = NOW() WHERE id = $1`,
        [bookingId]
      );

      if (bk.showroom_vehicle_id) {
        // Shared ERP Core: auto-register sold vehicle into Workshop `vehicles` & `customer_vehicle_ownerships`
        let sharedVehicleId = null;
        if (bk.vin) {
          const { rows: vRows } = await client.query(
            `INSERT INTO vehicles (workshop_id, make, model, year, registration, vin, color, current_mileage_km)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
             ON CONFLICT DO NOTHING
             RETURNING id`,
            [
              workshopId,
              bk.make || 'Vehicle',
              bk.model || 'Model',
              bk.year || 2026,
              bk.vin,
              bk.vin,
              bk.color || null,
              Number(odometerAtDelivery) || 0,
            ]
          );
          if (vRows.length > 0) {
            sharedVehicleId = vRows[0].id;
            await client.query(
              `INSERT INTO customer_vehicle_ownerships (customer_id, vehicle_id, is_primary)
               VALUES ($1, $2, TRUE)
               ON CONFLICT DO NOTHING`,
              [bk.customer_id, sharedVehicleId]
            );
          }
        }

        await client.query(
          `UPDATE showroom_vehicles SET status = 'sold', vehicle_id = COALESCE($2, vehicle_id), updated_at = NOW() WHERE id = $1`,
          [bk.showroom_vehicle_id, sharedVehicleId]
        );
      }

      await logAudit({
        workshopId,
        dealershipId,
        departmentCode: 'DEP-SLS',
        actorId: req.user?.id || null,
        action: 'VEHICLE_DELIVERED_GATE_PASS',
        entityType: 'vehicle_delivery',
        entityId: dRows[0].id,
        afterState: { gatePassNumber, bookingId, pboNumber: bk.pbo_number },
        client,
      });

      return dRows[0];
    });

    res.status(201).json(delivery);
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 6. Vehicle Sales Reports (sales_reports)
// ==========================================
router.get('/reports', requireModule('sales_reports'), requirePermission('reports', 'view'), async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || DEFAULT_WORKSHOP_ID;
    const [leadsRes, stockRes, bookingsRes, deliveriesRes] = await Promise.all([
      query(`SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status = 'qualified')::int AS qualified FROM sales_leads WHERE dealership_id = $1`, [dealershipId]),
      query(`SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status = 'in_stock')::int AS in_stock, COALESCE(SUM(asking_price) FILTER (WHERE status = 'in_stock'), 0)::numeric AS stock_value FROM showroom_vehicles WHERE dealership_id = $1`, [dealershipId]),
      query(`SELECT COUNT(*)::int AS total, COALESCE(SUM(total_price) FILTER (WHERE status <> 'cancelled'), 0)::numeric AS total_booked_value, COALESCE(SUM(advance_paid) FILTER (WHERE status <> 'cancelled'), 0)::numeric AS total_advances FROM vehicle_sales_bookings WHERE dealership_id = $1`, [dealershipId]),
      query(`SELECT COUNT(*)::int AS total FROM vehicle_deliveries WHERE dealership_id = $1`, [dealershipId]),
    ]);

    res.json({
      leads: leadsRes.rows[0],
      stock: stockRes.rows[0],
      bookings: bookingsRes.rows[0],
      deliveries: deliveriesRes.rows[0],
    });
  } catch (err) {
    next(err);
  }
});

export default router;
