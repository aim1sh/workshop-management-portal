import { Router } from 'express';
import { query, withTransaction } from '../../shared/db.js';
import { BusinessRuleError, NotFoundError, ValidationError } from '../../shared/errors.js';
import { logAudit } from '../../middleware/audit.js';
import { DEFAULT_WORKSHOP_ID, DEFAULT_USER_ID, requirePermission } from '../../middleware/auth.js';

const router = Router();

// GET /api/invoices
router.get('/', requirePermission('invoices', 'view'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT 
        i.id,
        i.reference,
        i.status,
        i.subtotal,
        i.tax_amount,
        i.total,
        i.amount_paid,
        (i.total - i.amount_paid) as balance_due,
        i.issued_at as issue_date,
        i.due_at as due_date,
        c.full_name as customer_name,
        c.phone as customer_phone,
        w.name as workshop_name,
        CONCAT(v.year, ' ', v.make, ' ', v.model) as vehicle_name,
        v.registration as plate
       FROM invoices i
       LEFT JOIN customers c ON c.id = i.customer_id
       LEFT JOIN workshops w ON w.id = i.workshop_id
       LEFT JOIN work_orders wo ON wo.id = i.work_order_id
       LEFT JOIN vehicles v ON v.id = wo.vehicle_id
       WHERE i.workshop_id = $1
       ORDER BY i.issued_at DESC`,
      [workshopId]
    );

    const items = rows.map(r => {
      let displayStatus = 'Unpaid';
      if (r.status === 'draft') displayStatus = 'Draft';
      else if (r.status === 'voided') displayStatus = 'Voided';
      else if (Number(r.balance_due) <= 0) displayStatus = 'Paid';
      else if (Number(r.amount_paid) > 0) displayStatus = 'Partially Paid';

      return {
        id: r.reference,
        dbId: r.id,
        customer: r.customer_name || 'Counter Customer',
        customerPhone: r.customer_phone || '—',
        workshopName: r.workshop_name || 'AutoCare Workshop',
        vehicle: r.plate ? `${r.vehicle_name} (${r.plate})` : '—',
        quantity: 1,
        amount: Number(r.subtotal || r.total),
        total: Number(r.total),
        paid: Number(r.amount_paid),
        balance: Number(r.balance_due),
        status: displayStatus,
        date: r.issue_date ? new Date(r.issue_date).toISOString().split('T')[0] : '2024-10-24',
        dueDate: r.due_date ? new Date(r.due_date).toISOString().split('T')[0] : '2024-10-31',
      };
    });

    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

// POST /api/invoices
router.post('/', requirePermission('invoices', 'create'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const actorId = req.user?.id || DEFAULT_USER_ID;
    const {
      customerName,
      customerPhone,
      workshopName,
      workOrderNumber,
      quantity = 1,
      amount = 0,
      total,
      issuedAt,
      dueAt,
      status = 'unpaid',
      notes,
    } = req.body;

    let customerId = null;
    if (customerName) {
      const { rows: custRows } = await query(
        `SELECT id FROM customers WHERE workshop_id = $1 AND (full_name ILIKE $2 OR phone = $3) LIMIT 1`,
        [workshopId, customerName, customerPhone || '']
      );
      if (custRows.length > 0) {
        customerId = custRows[0].id;
      } else {
        const { rows: newCust } = await query(
          `INSERT INTO customers (workshop_id, full_name, phone) VALUES ($1, $2, $3) RETURNING id`,
          [workshopId, customerName, customerPhone || '0300 0000000']
        );
        customerId = newCust[0].id;
      }
    }

    const ref = `INV-${Math.floor(1000 + Math.random() * 9000)}`;
    const parsedAmount = parseFloat(amount) || 0;
    const parsedTotal = total !== undefined ? parseFloat(total) : parsedAmount * (parseFloat(quantity) || 1);

    const { rows: invRows } = await query(
      `INSERT INTO invoices (
        workshop_id, customer_id, reference, status, subtotal, total, amount_paid, issued_at, due_at, notes, created_by
      ) VALUES ($1, $2, $3, $4, $5, $6, 0, $7, $8, $9, $10)
      RETURNING id, reference, total`,
      [
        workshopId,
        customerId,
        ref,
        status.toLowerCase() === 'paid' ? 'issued' : status.toLowerCase(),
        parsedAmount,
        parsedTotal,
        issuedAt ? new Date(issuedAt) : new Date(),
        dueAt ? new Date(dueAt) : new Date(Date.now() + 7 * 86400000),
        notes || (customerPhone ? `Phone: ${customerPhone}` : null),
        actorId,
      ]
    );

    res.status(201).json({
      id: invRows[0].reference,
      dbId: invRows[0].id,
      customer: customerName,
      customerPhone,
      total: parsedTotal,
      reference: invRows[0].reference,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/invoices/summary (Financial metrics invariant check)
router.get('/summary', requirePermission('invoices', 'view'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT 
         COALESCE(SUM(total), 0) as issued_total,
         COALESCE(SUM(amount_paid), 0) as collected_total,
         COALESCE(SUM(total - amount_paid), 0) as outstanding_total
       FROM invoices 
       WHERE workshop_id = $1 AND status != 'draft' AND status != 'voided'`,
      [workshopId]
    );

    res.json({
      issued: Number(rows[0].issued_total),
      collected: Number(rows[0].collected_total),
      outstanding: Number(rows[0].outstanding_total),
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/invoices/:id/payments
router.post('/:id/payments', requirePermission('payments', 'create'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const actorId = req.user?.id || DEFAULT_USER_ID;
    const { id } = req.params;
    const { amount, method, reference, idempotencyKey } = req.body;

    const payAmount = parseFloat(amount);
    if (isNaN(payAmount) || payAmount <= 0) {
      throw new ValidationError('Payment amount must be greater than zero.');
    }

    const { rows: invRows } = await query(
      `SELECT id, total, amount_paid, (total - amount_paid) as balance_due, customer_id FROM invoices 
       WHERE workshop_id = $1 AND (reference = $2 OR id::text = $2)`,
      [workshopId, id]
    );

    if (invRows.length === 0) {
      throw new NotFoundError('Invoice');
    }

    const invoice = invRows[0];
    if (payAmount > Number(invoice.balance_due)) {
      throw new BusinessRuleError(`Payment amount (PKR ${payAmount}) exceeds balance due (PKR ${invoice.balance_due}).`);
    }

    const result = await withTransaction(async (client) => {
      // 1. Check idempotency
      if (idempotencyKey) {
        const { rows: existing } = await client.query(
          `SELECT id, reference, amount FROM payments WHERE idempotency_key = $1`,
          [idempotencyKey]
        );
        if (existing.length > 0) {
          return { cached: true, payment: existing[0] };
        }
      }

      // 2. Insert payment record
      const payRef = reference || `PAY-${Math.floor(502 + Math.random() * 100)}`;
      const { rows: newPay } = await client.query(
        `INSERT INTO payments (workshop_id, invoice_id, customer_id, reference, amount, method, idempotency_key, recorded_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id, reference, amount, paid_at`,
        [workshopId, invoice.id, invoice.customer_id, payRef, payAmount, method || 'cash', idempotencyKey || null, actorId]
      );

      // 3. Update invoice amount_paid
      const newPaid = Number(invoice.amount_paid) + payAmount;
      const newBalance = Number(invoice.total) - newPaid;

      await client.query(
        `UPDATE invoices SET amount_paid = $1, updated_at = NOW() WHERE id = $2`,
        [newPaid, invoice.id]
      );

      return {
        paymentId: newPay[0].id,
        reference: newPay[0].reference,
        amount: Number(newPay[0].amount),
        remainingBalance: newBalance,
        invoiceStatus: newStatus,
      };
    });

    await logAudit(workshopId, actorId, 'COLLECT_PAYMENT', 'payment', result.paymentId, {
      invoiceId: invoice.id,
      amount: payAmount,
    });

    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
