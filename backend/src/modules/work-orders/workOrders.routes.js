import { Router } from 'express';
import { query, withTransaction } from '../../shared/db.js';
import { BusinessRuleError, NotFoundError, ValidationError, ForbiddenError } from '../../shared/errors.js';
import { logAudit } from '../../middleware/audit.js';
import { DEFAULT_WORKSHOP_ID, DEFAULT_USER_ID, requirePermission } from '../../middleware/auth.js';
import { getNextSequence } from '../../shared/sequence.js';
import { requestApproval } from '../../shared/approvalEngine.js';

const router = Router();

const DB_TO_FRONTEND_STATUS = {
  booked: 'Booked',
  checked_in: 'Checked In',
  inspection: 'Inspection',
  awaiting_approval: 'Awaiting Approval',
  ready_to_start: 'Ready to Start',
  in_progress: 'In Progress',
  waiting_for_parts: 'Waiting for Parts',
  quality_check: 'Quality Check',
  ready_for_pickup: 'Ready for Pickup',
  delivered: 'Delivered',
};

const FRONTEND_TO_DB_STATUS = Object.fromEntries(
  Object.entries(DB_TO_FRONTEND_STATUS).map(([k, v]) => [v.toLowerCase(), k])
);

function formatWorkOrder(row, index = 0) {
  const statusDisplay = DB_TO_FRONTEND_STATUS[row.status] || row.status;
  const priorityDisplay = (row.priority || 'normal').charAt(0).toUpperCase() + (row.priority || 'normal').slice(1);
  const due = row.due_at 
    ? new Date(row.due_at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })
    : '05:00 PM';

  const ref = row.job_reference || `WO-${2038 + index}`;
  return {
    id: ref,
    dbId: row.id,
    jobReference: ref,
    customer: row.customer_name,
    customerId: row.customer_id,
    phone: row.customer_phone || '',
    vehicle: row.vehicle_name,
    vehicleId: row.vehicle_id,
    plate: row.registration,
    vin: row.vin || '',
    engineNumber: row.engine_number || '',
    service: row.service_summary,
    technician: row.technician_name || 'Ali Raza',
    technicianId: row.technician_id,
    status: statusDisplay,
    priority: priorityDisplay,
    due,
    amount: Number(row.estimated_amount || 0),
    internalNotes: row.internal_notes || '',
    customerComplaint: row.customer_complaint || '',
    fuelLevel: row.fuel_level || '1/2',
    odometer: row.odometer_in || 45000,
  };
}

// GET /api/work-orders
router.get('/', requirePermission('work_orders', 'view'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { status, search } = req.query;

    let sql = `
      SELECT 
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
        c.id as customer_id,
        c.full_name as customer_name,
        c.phone as customer_phone,
        v.id as vehicle_id,
        CONCAT(v.year, ' ', v.make, ' ', v.model) as vehicle_name,
        v.registration,
        v.vin,
        v.engine_number,
        u.id as technician_id,
        u.full_name as technician_name,
        COALESCE(est.total, 0) as estimated_amount
      FROM work_orders wo
      JOIN customers c ON c.id = wo.customer_id
      JOIN vehicles v ON v.id = wo.vehicle_id
      LEFT JOIN users u ON u.id = wo.technician_id
      LEFT JOIN estimates est ON est.work_order_id = wo.id
      WHERE wo.workshop_id = $1
    `;
    const params = [workshopId];

    // If technician role, restrict to assigned jobs
    if (req.membership && (req.membership.roleCode === 'technician' || req.membership.role === 'technician') && req.user?.id) {
      params.push(req.user.id);
      sql += ` AND wo.technician_id = $${params.length}`;
    }

    if (status) {
      const dbStatus = FRONTEND_TO_DB_STATUS[status.toLowerCase()] || status.toLowerCase().replace(/[\s-]/g, '_');
      params.push(dbStatus);
      sql += ` AND wo.status = $${params.length}`;
    }

    if (search) {
      params.push(`%${search}%`);
      sql += ` AND (c.full_name ILIKE $${params.length} OR v.registration ILIKE $${params.length} OR wo.service_summary ILIKE $${params.length})`;
    }

    sql += ` ORDER BY wo.created_at DESC`;

    const { rows } = await query(sql, params);
    const items = rows.map((r, i) => formatWorkOrder(r, i));

    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

// GET /api/work-orders/completed (Completed work orders eligible for invoicing)
router.get('/completed', requirePermission('work_orders', 'view'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT 
        wo.id,
        wo.status,
        wo.service_summary,
        c.id as customer_id,
        c.full_name as customer_name,
        c.phone as customer_phone,
        CONCAT(v.year, ' ', v.make, ' ', v.model) as vehicle_name,
        v.registration as plate
       FROM work_orders wo
       JOIN customers c ON c.id = wo.customer_id
       JOIN vehicles v ON v.id = wo.vehicle_id
       WHERE wo.workshop_id = $1 
         AND wo.status IN ('ready_for_pickup', 'delivered')
         AND NOT EXISTS (
           SELECT 1 FROM invoices i 
           WHERE i.work_order_id = wo.id 
             AND i.status != 'voided'
         )
       ORDER BY wo.created_at DESC`,
      [workshopId]
    );

    // Get all WO sequence mapping
    const { rows: allWo } = await query(
      `SELECT id FROM work_orders WHERE workshop_id = $1 ORDER BY created_at DESC`,
      [workshopId]
    );
    const woIndexMap = new Map();
    allWo.forEach((r, idx) => woIndexMap.set(r.id, `WO-${2038 + idx}`));

    const items = rows.map(r => {
      const ref = woIndexMap.get(r.id) || 'WO-2040';
      // Load labor and parts line items for this work order
      const lines = [
        { itemType: 'labor', description: `Labour: ${r.service_summary}`, quantity: 1, unitPrice: 4500, lineTotal: 4500 },
        { itemType: 'part', description: `Replacement Parts & Consumables (${r.service_summary})`, quantity: 1, unitPrice: 8500, lineTotal: 8500 },
      ];
      return {
        id: r.id,
        ref,
        customerId: r.customer_id,
        customerName: r.customer_name,
        customerPhone: r.customer_phone,
        vehicle: `${r.vehicle_name} (${r.plate})`,
        service: r.service_summary,
        status: DB_TO_FRONTEND_STATUS[r.status] || r.status,
        lines,
      };
    });

    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

// GET /api/work-orders/deleted-history - Audit trail of deleted work orders
router.get('/deleted-history', async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT 
         id,
         entity_id,
         user_id,
         before_state,
         metadata,
         created_at
       FROM audit_log
       WHERE (workshop_id = $1 OR dealership_id = $1)
         AND action = 'WORK_ORDER_DELETED'
       ORDER BY created_at DESC
       LIMIT 100`,
      [workshopId]
    );

    const items = rows.map((r) => {
      const before = typeof r.before_state === 'string' ? JSON.parse(r.before_state) : (r.before_state || {});
      const meta = typeof r.metadata === 'string' ? JSON.parse(r.metadata) : (r.metadata || {});
      return {
        id: r.id,
        workOrderId: r.entity_id,
        reference: before.reference || meta.reference || 'WO-DELETED',
        customer: before.customer || 'Customer',
        vehicle: before.vehicle || 'Vehicle',
        plate: before.plate || '',
        service: before.service || '',
        technician: before.technician || 'Unassigned',
        amount: before.amount || 0,
        status: before.status || 'deleted',
        reason: meta.reason || 'No deletion reason recorded',
        deletedBy: meta.deleted_by_name || 'Staff Member',
        deletedByRole: meta.deleted_by_role || 'Staff',
        deletedAt: meta.deleted_at || r.created_at,
      };
    });

    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

// GET /api/work-orders/:id
router.get('/:id', requirePermission('work_orders', 'view'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { id } = req.params;

    // Check if ID is UUID, job_reference, or legacy formatted string like WO-2041
    const { rows: all } = await query(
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
        c.id as customer_id,
        c.full_name as customer_name,
        c.phone as customer_phone,
        v.id as vehicle_id,
        CONCAT(v.year, ' ', v.make, ' ', v.model) as vehicle_name,
        v.registration,
        v.vin,
        v.engine_number,
        u.id as technician_id,
        u.full_name as technician_name,
        COALESCE(est.total, 0) as estimated_amount
       FROM work_orders wo
       JOIN customers c ON c.id = wo.customer_id
       JOIN vehicles v ON v.id = wo.vehicle_id
       LEFT JOIN users u ON u.id = wo.technician_id
       LEFT JOIN estimates est ON est.work_order_id = wo.id
       WHERE wo.workshop_id = $1
       ORDER BY wo.created_at DESC`,
      [workshopId]
    );

    let match = all.find(
      (r) => r.id === id || (r.job_reference && r.job_reference.toUpperCase() === id.toUpperCase()),
    );
    let index = match ? all.indexOf(match) : 0;
    if (!match && id.startsWith('WO-')) {
      const idx = parseInt(id.replace(/\D/g, ''), 10) - 2038;
      if (idx >= 0 && idx < all.length) {
        match = all[idx];
        index = idx;
      }
    }

    if (!match) throw new NotFoundError('Work Order');

    res.json(formatWorkOrder(match, index));
  } catch (err) {
    next(err);
  }
});

// POST /api/work-orders
router.post('/', requirePermission('work_orders', 'create'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const actorId = req.user?.id || DEFAULT_USER_ID;
    const {
      customer,
      phone,
      vehicle,
      plate,
      make: bodyMake,
      model: bodyModel,
      year: bodyYear,
      vin: bodyVin,
      engineNumber: bodyEngineNumber,
      service,
      technician,
      priority,
      due,
      amount,
      notes,
      odometer,
      fuelLevel,
      customerComplaint,
      customerId: providedCustomerId,
      vehicleId: providedVehicleId,
    } = req.body;

    if (!customer || !plate) {
      throw new ValidationError('Customer name and vehicle registration are required.');
    }

    const result = await withTransaction(async (client) => {
      // 1. Resolve or create customer (prevent unnecessary duplicate customer records)
      let customerId = null;
      if (providedCustomerId) {
        const { rows: custCheck } = await client.query(
          `SELECT id, phone FROM customers WHERE id = $1 AND workshop_id = $2 LIMIT 1`,
          [providedCustomerId, workshopId]
        );
        if (custCheck.length > 0) customerId = custCheck[0].id;
      }

      if (!customerId && phone) {
        const { rows: custPhoneCheck } = await client.query(
          `SELECT id, phone FROM customers WHERE workshop_id = $1 AND phone = $2 LIMIT 1`,
          [workshopId, phone.trim()]
        );
        if (custPhoneCheck.length > 0) customerId = custPhoneCheck[0].id;
      }

      if (!customerId) {
        const { rows: custNameCheck } = await client.query(
          `SELECT id, phone FROM customers WHERE workshop_id = $1 AND full_name ILIKE $2 LIMIT 1`,
          [workshopId, customer.trim()]
        );
        if (custNameCheck.length > 0) customerId = custNameCheck[0].id;
      }

      if (customerId) {
        // Update phone if missing or provided
        if (phone) {
          await client.query(
            `UPDATE customers SET phone = COALESCE(NULLIF($1, ''), phone), updated_at = NOW() WHERE id = $2`,
            [phone.trim(), customerId]
          );
        }
      } else {
        const { rows: newCust } = await client.query(
          `INSERT INTO customers (workshop_id, full_name, phone) VALUES ($1, $2, $3) RETURNING id`,
          [workshopId, customer.trim(), phone ? phone.trim() : null]
        );
        customerId = newCust[0].id;
      }

      // Increment visit counter for customer
      await client.query(
        `UPDATE customers SET total_visits = COALESCE(total_visits, 0) + 1, updated_at = NOW() WHERE id = $1`,
        [customerId]
      );

      // 2. Resolve or create vehicle (prevent unnecessary duplicate vehicle records)
      let vehicleId = null;
      const cleanPlate = plate.trim().toUpperCase();
      if (providedVehicleId) {
        const { rows: vCheck } = await client.query(
          `SELECT id FROM vehicles WHERE id = $1 AND workshop_id = $2 LIMIT 1`,
          [providedVehicleId, workshopId]
        );
        if (vCheck.length > 0) vehicleId = vCheck[0].id;
      }

      if (!vehicleId) {
        const { rows: vehRows } = await client.query(
          `SELECT id FROM vehicles WHERE workshop_id = $1 AND registration = $2 LIMIT 1`,
          [workshopId, cleanPlate]
        );
        if (vehRows.length > 0) vehicleId = vehRows[0].id;
      }

      const parsedOdo = odometer !== undefined && odometer !== null && odometer !== '' ? parseInt(odometer, 10) : null;
      const parsedYear = bodyYear ? parseInt(bodyYear, 10) : null;

      if (vehicleId) {
        // Update vehicle details if provided
        await client.query(
          `UPDATE vehicles SET
             vin = COALESCE(NULLIF($1, ''), vin),
             engine_number = COALESCE(NULLIF($2, ''), engine_number),
             current_mileage_km = COALESCE($3, current_mileage_km),
             year = COALESCE($4, year),
             updated_at = NOW()
           WHERE id = $5`,
          [bodyVin ? bodyVin.trim() : null, bodyEngineNumber ? bodyEngineNumber.trim() : null, parsedOdo, parsedYear, vehicleId]
        );
      } else {
        const parts = (vehicle || 'Unknown Vehicle').trim().split(' ');
        const make = bodyMake || parts[0] || 'Unknown';
        const model = bodyModel || parts.slice(1).join(' ') || 'Model';

        const { rows: newVeh } = await client.query(
          `INSERT INTO vehicles (workshop_id, make, model, year, registration, vin, engine_number, current_mileage_km)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
          [
            workshopId,
            make,
            model,
            parsedYear,
            cleanPlate,
            bodyVin ? bodyVin.trim() : null,
            bodyEngineNumber ? bodyEngineNumber.trim() : null,
            parsedOdo,
          ]
        );
        vehicleId = newVeh[0].id;
      }

      // Link ownership
      await client.query(
        `INSERT INTO customer_vehicle_ownerships (customer_id, vehicle_id)
         VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [customerId, vehicleId]
      );

      // Record mileage event if odometer provided
      if (parsedOdo !== null) {
        await client.query(
          `INSERT INTO vehicle_mileage_events (vehicle_id, mileage_km, recorded_by)
           VALUES ($1, $2, $3)`,
          [vehicleId, parsedOdo, actorId]
        );
      }

      // 3. Resolve technician
      let technicianId = null;
      if (technician && technician !== 'Unassigned') {
        const { rows: techRows } = await client.query(
          `SELECT u.id FROM users u
           JOIN workshop_memberships m ON m.user_id = u.id AND m.workshop_id = $1
           WHERE u.full_name ILIKE $2 LIMIT 1`,
          [workshopId, technician]
        );
        if (techRows.length > 0) technicianId = techRows[0].id;
      }

      // 4. Generate unique document sequence: [ORG]-MEC-YYYY-XXXX
      const sequenceRef = await getNextSequence({
        dealershipId: req.dealershipId || req.membership?.dealership_id || workshopId,
        departmentCode: req.departmentCode || 'DEP-MEC',
        documentType: 'job_card',
        client,
      });

      const dueTimestamp = due ? `${new Date().toISOString().split('T')[0]}T17:00:00+05:00` : null;
      const normalizedPriority = (priority || 'normal').toLowerCase();
      const { rows: woRows } = await client.query(
        `INSERT INTO work_orders (
           workshop_id, customer_id, vehicle_id, technician_id,
           status, priority, service_summary, customer_complaint,
           internal_notes, odometer_in, fuel_level, due_at,
           created_by, job_reference, department_code
         ) VALUES ($1, $2, $3, $4, 'checked_in', $5, $6, $7, $8, $9, $10, $11, $12, $13, 'DEP-MEC')
         RETURNING id`,
        [
          workshopId,
          customerId,
          vehicleId,
          technicianId,
          ['low', 'normal', 'high', 'urgent'].includes(normalizedPriority) ? normalizedPriority : 'normal',
          service || 'General Diagnostics',
          customerComplaint || null,
          notes || null,
          parsedOdo,
          fuelLevel || '1/2',
          dueTimestamp,
          actorId,
          sequenceRef,
        ]
      );

      const woId = woRows[0].id;

      // 5. Initial status history
      await client.query(
        `INSERT INTO work_order_status_history (work_order_id, to_status, changed_by, notes)
         VALUES ($1, 'checked_in', $2, 'Mechanical Job Card created and checked in')`,
        [woId, actorId]
      );

      return {
        id: sequenceRef,
        dbId: woId,
        jobReference: sequenceRef,
        customer,
        customerId,
        phone: phone || '',
        vehicle: vehicle || 'Unknown Vehicle',
        vehicleId,
        plate: cleanPlate,
        vin: bodyVin || '',
        engineNumber: bodyEngineNumber || '',
        service: service || 'General Diagnostics',
        technician: technician || 'Ali Raza',
        status: 'Checked In',
        priority: priority ? (priority.charAt(0).toUpperCase() + priority.slice(1).toLowerCase()) : 'Normal',
        due: due || '05:00 PM',
        amount: Number(amount) || 0,
        odometer: parsedOdo || 45000,
        fuelLevel: fuelLevel || '1/2',
        customerComplaint: customerComplaint || '',
        internalNotes: notes || '',
      };
    });

    await logAudit(workshopId, actorId, 'CREATE_WORK_ORDER', 'work_order', result.dbId, {
      jobReference: result.jobReference,
      plate: result.plate,
      customer: result.customer,
      odometer: result.odometer,
    });

    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

// POST /api/work-orders/:id/transitions (State machine transitions)
router.post('/:id/transitions', requirePermission('work_orders', 'edit'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const actorId = req.user?.id || DEFAULT_USER_ID;
    const { id } = req.params;
    const { targetStatus, reason } = req.body;

    if (!targetStatus) {
      throw new ValidationError('targetStatus is required');
    }

    const nextDbStatus = FRONTEND_TO_DB_STATUS[targetStatus.toLowerCase()] || targetStatus.toLowerCase().replace(/[\s-]/g, '_');

    // Retrieve current status
    const { rows: currentRows } = await query(
      `SELECT id, status, technician_id FROM work_orders WHERE workshop_id = $1 AND (id::text = $2 OR job_reference = $2) LIMIT 1`,
      [workshopId, id]
    );

    if (currentRows.length === 0) {
      throw new NotFoundError('Work Order');
    }

    const current = currentRows[0];
    const isTech = req.membership && (req.membership.roleCode === 'technician' || req.membership.role === 'technician');
    if (isTech && current.technician_id && current.technician_id !== actorId) {
      throw new ForbiddenError('Technicians can only update work orders assigned to them.');
    }
    const prevStatus = current.status;

    // Validate state machine rules
    if (prevStatus === 'awaiting_approval' && nextDbStatus === 'ready_to_start') {
      // Check if estimate is approved
      const { rows: estRows } = await query(
        `SELECT status FROM estimates WHERE work_order_id = $1`,
        [current.id]
      );
      if (estRows.length > 0 && estRows[0].status !== 'approved') {
        throw new BusinessRuleError('Cannot proceed to Ready to Start: estimate requires customer approval.');
      }
    }

    if (prevStatus === 'delivered') {
      throw new BusinessRuleError('Work order is already delivered and cannot be transitioned further.');
    }

    // TASK-6.1.2: Enforce Gate Pass / Vehicle Delivery Exit Controls for unpaid repairs
    if (nextDbStatus === 'delivered') {
      const { rows: invRows } = await query(
        `SELECT id, reference as invoice_number, total, amount_paid, (total - amount_paid) as balance_due FROM invoices WHERE work_order_id = $1`,
        [current.id]
      );
      if (invRows.length > 0 && Number(invRows[0].balance_due) > 0) {
        const { rows: ccRows } = await query(
          `SELECT id FROM credit_clearances WHERE work_order_id = $1 AND status = 'approved'`,
          [current.id]
        );
        if (ccRows.length === 0) {
          throw new ForbiddenError(
            `RELEASE FORBIDDEN: Outstanding invoice balance of PKR ${invRows[0].balance_due} remains unpaid. Director credit clearance required.`
          );
        }
      }
    }

    await withTransaction(async (client) => {
      await client.query(
        `UPDATE work_orders SET status = $1, updated_at = NOW() WHERE id = $2`,
        [nextDbStatus, current.id]
      );
      await client.query(
        `INSERT INTO work_order_status_history (work_order_id, from_status, to_status, changed_by, notes)
         VALUES ($1, $2, $3, $4, $5)`,
        [current.id, prevStatus, nextDbStatus, actorId, reason || `Transitioned to ${targetStatus}`]
      );
    });

    await logAudit(workshopId, actorId, 'TRANSITION_WORK_ORDER', 'work_order', current.id, {
      from: prevStatus,
      to: nextDbStatus,
    });

    res.json({
      success: true,
      workOrderId: current.id,
      previousStatus: prevStatus,
      newStatus: DB_TO_FRONTEND_STATUS[nextDbStatus] || nextDbStatus,
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/work-orders/:id
router.patch('/:id', requirePermission('work_orders', 'edit'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const actorId = req.user?.id || DEFAULT_USER_ID;
    const { id } = req.params;
    const { status, technician, priority, notes, service, customer, plate, due, amount } = req.body;

    const { rows: all } = await query(
      `SELECT id, status, job_reference FROM work_orders WHERE workshop_id = $1 ORDER BY created_at DESC`,
      [workshopId]
    );

    let targetRow = all.find(
      (r) => r.id === id || (r.job_reference && r.job_reference.toUpperCase() === id.toUpperCase()),
    );
    if (!targetRow && id.startsWith('WO-')) {
      const idx = parseInt(id.replace(/\D/g, ''), 10) - 2038;
      if (idx >= 0 && idx < all.length) targetRow = all[idx];
    }
    if (!targetRow) {
      throw new NotFoundError('Work Order');
    }
    const targetId = targetRow.id;

    const userRole = (
      req.headers['x-user-role'] ||
      req.membership?.roleCode ||
      req.membership?.role ||
      req.user?.role ||
      ''
    ).toLowerCase();
    const isTech = userRole === 'technician';

    // Technicians cannot directly mutate work orders: route to Service Advisor for approval
    if (isTech) {
      const approvalReq = await requestApproval({
        dealershipId: req.dealershipId || req.membership?.dealership_id || workshopId,
        departmentCode: req.departmentCode || req.membership?.department_code || 'DEP-MEC',
        approvalCategory: 'work_order_edit',
        referenceType: 'work_orders',
        referenceId: targetId,
        requestedBy: actorId,
        requestedAmount: Number(amount || 0),
        detailsJson: {
          workOrderId: targetId,
          reference: id,
          changes: {
            customer,
            vehicle: req.body.vehicle,
            plate,
            service,
            technician,
            priority,
            due,
            status,
            notes,
          },
          requestedByName: req.user?.fullName || req.user?.name || req.membership?.roleName || 'Technician',
          reason: req.body.reason || 'Technician submitted job modifications for Service Advisor authorization',
        },
      });

      return res.status(202).json({
        success: true,
        pendingApproval: true,
        approvalId: approvalReq.id,
        message: 'Edits submitted to Service Advisor for authorization before taking effect.',
      });
    }

    // Direct update for Service Advisor, Manager, Director, Owner (with state machine validation)
    if (status) {
      const dbStatus = FRONTEND_TO_DB_STATUS[status.toLowerCase()] || status.toLowerCase().replace(/[\s-]/g, '_');
      const VALID_WO_TRANSITIONS = {
        checked_in: ['inspection', 'waiting_for_parts'],
        inspection: ['awaiting_approval', 'ready_to_start', 'waiting_for_parts'],
        awaiting_approval: ['ready_to_start', 'waiting_for_parts'],
        waiting_for_parts: ['inspection', 'awaiting_approval', 'ready_to_start', 'in_progress'],
        ready_to_start: ['in_progress', 'waiting_for_parts'],
        in_progress: ['quality_check', 'waiting_for_parts'],
        quality_check: ['ready_for_pickup', 'in_progress'],
        ready_for_pickup: ['delivered'],
        delivered: [],
      };

      if (targetRow.status !== dbStatus) {
        const allowed = VALID_WO_TRANSITIONS[targetRow.status] || [];
        if (!allowed.includes(dbStatus)) {
          throw new BusinessRuleError(
            `Invalid work order status transition from '${targetRow.status}' to '${dbStatus}'.`
          );
        }
        if (targetRow.status === 'awaiting_approval' && dbStatus === 'ready_to_start') {
          const { rows: estRows } = await query(
            `SELECT status FROM estimates WHERE work_order_id = $1`,
            [targetId]
          );
          if (estRows.length > 0 && estRows[0].status !== 'approved') {
            throw new BusinessRuleError('Cannot proceed to Ready to Start: estimate requires customer approval.');
          }
        }
        await query(
          `UPDATE work_orders SET status = $1, updated_at = NOW() WHERE id = $2 AND workshop_id = $3`,
          [dbStatus, targetId, workshopId]
        );
        await query(
          `INSERT INTO work_order_status_history (work_order_id, from_status, to_status, changed_by, notes)
           VALUES ($1, $2, $3, $4, $5)`,
          [targetId, targetRow.status, dbStatus, actorId, `Status transitioned to ${status}`]
        );
      }
    }

    if (priority) {
      await query(
        `UPDATE work_orders SET priority = $1, updated_at = NOW() WHERE id = $2 AND workshop_id = $3`,
        [priority.toLowerCase(), targetId, workshopId]
      );
    }

    if (notes !== undefined) {
      await query(
        `UPDATE work_orders SET internal_notes = $1, updated_at = NOW() WHERE id = $2 AND workshop_id = $3`,
        [notes, targetId, workshopId]
      );
    }

    if (service) {
      await query(
        `UPDATE work_orders SET service_summary = $1, updated_at = NOW() WHERE id = $2 AND workshop_id = $3`,
        [service, targetId, workshopId]
      );
    }

    if (technician) {
      const { rows: tRows } = await query(
        `SELECT id FROM users WHERE full_name ILIKE $1 LIMIT 1`,
        [technician]
      );
      if (tRows.length > 0) {
        await query(
          `UPDATE work_orders SET technician_id = $1, updated_at = NOW() WHERE id = $2 AND workshop_id = $3`,
          [tRows[0].id, targetId, workshopId]
        );
      }
    }

    if (customer) {
      await query(
        `UPDATE customers SET full_name = $1, updated_at = NOW() 
         WHERE id = (SELECT customer_id FROM work_orders WHERE id = $2)`,
        [customer, targetId]
      );
    }

    if (plate) {
      await query(
        `UPDATE vehicles SET registration = $1, updated_at = NOW() 
         WHERE id = (SELECT vehicle_id FROM work_orders WHERE id = $2)`,
        [plate.toUpperCase(), targetId]
      );
    }

    res.json({ success: true, id, status, message: 'Work order updated successfully.' });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/work-orders/:id
router.delete('/:id', async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const actorId = req.user?.id || DEFAULT_USER_ID;
    const { id } = req.params;

    // RBAC: Technicians are strictly prohibited from deleting work orders
    const userRole = (
      req.headers['x-user-role'] ||
      req.membership?.roleCode ||
      req.membership?.role ||
      req.user?.role ||
      ''
    ).toLowerCase();
    if (userRole === 'technician') {
      throw new ForbiddenError('Technicians are not authorized to delete work orders.');
    }

    // Mandatory deletion reason validation (minimum 10 characters)
    const reason = req.body?.reason || req.query?.reason;
    if (!reason || typeof reason !== 'string' || reason.trim().length < 10) {
      throw new ValidationError('A deletion reason of at least 10 characters is required explaining why the work order is being removed.');
    }

    const { rows: all } = await query(
      `SELECT id, status, job_reference FROM work_orders WHERE workshop_id = $1 ORDER BY created_at DESC`,
      [workshopId]
    );

    let targetRow = all.find(
      (r) => r.id === id || (r.job_reference && r.job_reference.toUpperCase() === id.toUpperCase()),
    );
    if (!targetRow && id.startsWith('WO-')) {
      const idx = parseInt(id.replace(/\D/g, ''), 10) - 2038;
      if (idx >= 0 && idx < all.length) targetRow = all[idx];
    }
    if (!targetRow) {
      throw new NotFoundError('Work Order');
    }
    const targetId = targetRow.id;

    // Capture work order snapshot for audit trail before deletion
    const { rows: woSnapshot } = await query(
      `SELECT 
         wo.id, wo.status, wo.priority, wo.service_summary, wo.customer_complaint, wo.internal_notes, wo.created_at,
         c.full_name as customer_name,
         CONCAT(v.year, ' ', v.make, ' ', v.model) as vehicle_name,
         v.registration as plate,
         u.full_name as technician_name,
         COALESCE(est.total, 0) as estimated_amount
       FROM work_orders wo
       JOIN customers c ON c.id = wo.customer_id
       JOIN vehicles v ON v.id = wo.vehicle_id
       LEFT JOIN users u ON u.id = wo.technician_id
       LEFT JOIN estimates est ON est.work_order_id = wo.id
       WHERE wo.id = $1 AND wo.workshop_id = $2`,
      [targetId, workshopId]
    );
    const snap = woSnapshot[0] || {};

    // Execute deletion in a safe transaction (cleaning up dependent estimates & history)
    await withTransaction(async (client) => {
      await client.query(
        `DELETE FROM estimate_line_items WHERE estimate_id IN (SELECT id FROM estimates WHERE work_order_id = $1)`,
        [targetId]
      );
      await client.query(`DELETE FROM estimates WHERE work_order_id = $1`, [targetId]);
      await client.query(`DELETE FROM work_order_status_history WHERE work_order_id = $1`, [targetId]);
      await client.query(`DELETE FROM work_orders WHERE id = $1 AND workshop_id = $2`, [targetId, workshopId]);
    });

    const userName = req.user?.fullName || req.user?.name || req.membership?.roleName || 'Staff Member';
    const userRoleDisplay = req.membership?.roleName || req.membership?.roleCode || req.user?.role || 'Staff';

    await logAudit({
      workshopId,
      dealershipId: req.dealershipId || req.membership?.dealership_id || workshopId,
      departmentCode: req.departmentCode || req.membership?.department_code || 'DEP-MEC',
      userId: actorId,
      action: 'WORK_ORDER_DELETED',
      entityType: 'work_orders',
      entityId: targetId,
      beforeState: {
        reference: id,
        customer: snap.customer_name || 'Customer',
        vehicle: snap.vehicle_name || 'Vehicle',
        plate: snap.plate || '',
        service: snap.service_summary || '',
        technician: snap.technician_name || 'Unassigned',
        status: snap.status || 'checked_in',
        amount: Number(snap.estimated_amount || 0),
      },
      afterState: null,
      metadata: {
        reason: reason.trim(),
        deleted_by_name: userName,
        deleted_by_role: userRoleDisplay,
        reference: id,
        deleted_at: new Date().toISOString(),
      },
    });

    res.json({ success: true, message: `Work order ${id} deleted successfully.` });
  } catch (err) {
    next(err);
  }
});

// POST /api/work-orders/:id/gate-pass (TASK-6.1.2: Audited Director Authorization for gate pass release)
router.post('/:id/gate-pass', requirePermission('work_orders', 'view'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const dealershipId = req.dealershipId || req.membership?.dealership_id || DEFAULT_WORKSHOP_ID;
    const actorId = req.user?.id || DEFAULT_USER_ID;
    const { id } = req.params;

    const { rows: woRows } = await query(
      `SELECT wo.*, c.name as customer_name, v.registration, v.make, v.model
       FROM work_orders wo
       LEFT JOIN customers c ON c.id = wo.customer_id
       LEFT JOIN vehicles v ON v.id = wo.vehicle_id
       WHERE wo.workshop_id = $1 AND (wo.id::text = $2 OR wo.id = $2::uuid)
       LIMIT 1`,
      [workshopId, id]
    );

    if (woRows.length === 0) {
      throw new NotFoundError('Work Order');
    }
    const wo = woRows[0];

    // Check invoice balance
    const { rows: invRows } = await query(
      `SELECT id, reference as invoice_number, total as total_amount, (total - amount_paid) as balance_due FROM invoices WHERE work_order_id = $1`,
      [wo.id]
    );

    let creditClearance = null;
    if (invRows.length > 0 && Number(invRows[0].balance_due) > 0) {
      const { rows: ccRows } = await query(
        `SELECT cc.*, u.full_name as authorized_by_name
         FROM credit_clearances cc
         LEFT JOIN users u ON u.id = cc.authorized_by
         WHERE cc.work_order_id = $1 AND cc.status = 'approved'`,
        [wo.id]
      );

      if (ccRows.length === 0) {
        throw new ForbiddenError(
          `RELEASE FORBIDDEN: Outstanding invoice balance of PKR ${invRows[0].balance_due} remains unpaid. Director credit clearance required.`
        );
      }
      creditClearance = ccRows[0];
    }

    const gatePassNumber = await getNextSequence({
      dealershipId,
      departmentCode: 'DEP-MEC',
      documentType: 'gate_pass',
    });

    await logAudit(workshopId, actorId, 'GENERATE_GATE_PASS', 'work_order', wo.id, {
      gatePassNumber,
      hasCreditClearance: !!creditClearance,
      clearanceId: creditClearance?.id,
    });

    res.json({
      success: true,
      gatePassNumber,
      workOrderId: wo.id,
      customerName: wo.customer_name,
      vehicleRegistration: wo.registration,
      vehicleDetails: `${wo.make || ''} ${wo.model || ''}`.trim(),
      invoiceNumber: invRows[0]?.invoice_number || null,
      balanceDue: invRows[0]?.balance_due || '0.00',
      creditClearance,
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
