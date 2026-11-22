import { Router } from 'express';
import { query, withTransaction } from '../../shared/db.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../../shared/errors.js';
import { cashierContext } from '../cashier/cashierData.js';
import { getNextSequence } from '../../shared/sequence.js';
import { checkout } from '../cashier/checkout.js';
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
    if (req.membership.isPlatformAdmin) throw new ForbiddenError('An active business membership is required.');
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const actorId = req.user?.id || DEFAULT_USER_ID;
    const {
      customerName,
      customerPhone,
      workOrderNumber,
      quantity = 1,
      amount = 0,
      issuedAt,
      dueAt,
      status = 'unpaid',
      notes,
    } = req.body;

    const statusMap = { unpaid: 'issued', issued: 'issued', draft: 'draft' };
    const issuedStatus = statusMap[String(status).toLowerCase()];
    if (!issuedStatus) throw new ValidationError('Choose Draft or Unpaid for a new invoice.');
    const parsedAmount = Number(amount);
    const parsedQuantity = Number(quantity);
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0 || parsedAmount >= 1e10
      || !Number.isFinite(parsedQuantity) || parsedQuantity <= 0 || parsedQuantity >= 1e7) {
      throw new ValidationError('Enter a valid unit price and quantity.');
    }
    const parsedTotal = Math.round(parsedAmount * parsedQuantity * 100) / 100;
    if (parsedTotal >= 1e10) throw new ValidationError('Invoice total exceeds the supported limit.');
    const created = await withTransaction(async (client) => {
      let customerId = null;
      let workOrderId = null;
      if (workOrderNumber) {
        const { rows: [job] } = await client.query(
          `SELECT id, customer_id FROM work_orders WHERE workshop_id = $1
           AND (id::text = $2 OR coalesce(job_reference, 'WO-' || upper(right(replace(id::text,'-',''), 16))) = upper($2))`, [workshopId, workOrderNumber]
        );
        if (!job) throw new NotFoundError('Work order. Enter its cashier job reference or record ID');
        workOrderId = job.id;
        customerId = job.customer_id;
      }
      if (!customerId && customerName) {
        const { rows: custRows } = await client.query(
          `SELECT id FROM customers WHERE workshop_id = $1 AND (full_name ILIKE $2 OR phone = $3) LIMIT 1`,
          [workshopId, customerName, customerPhone || '']
        );
        if (custRows.length > 0) {
          customerId = custRows[0].id;
        } else {
          const { rows: newCust } = await client.query(
            `INSERT INTO customers (workshop_id, full_name, phone) VALUES ($1, $2, $3) RETURNING id`,
            [workshopId, customerName, customerPhone || '0300 0000000']
          );
          customerId = newCust[0].id;
        }
      }

      const reference = await getNextSequence({
        dealershipId: req.dealershipId, departmentCode: 'DEP-ACC', documentType: 'sales_invoice', client,
      });
      const { rows: [invoice] } = await client.query(
        `INSERT INTO invoices (
          workshop_id, customer_id, work_order_id, reference, status, subtotal, total, issued_at, due_at, notes, created_by
        ) VALUES ($1,$2,$3,$4,$5,$6,$6,$7,$8,$9,$10) RETURNING id, reference, total`,
        [workshopId, customerId, workOrderId, reference, issuedStatus, parsedTotal,
          issuedStatus === 'draft' ? null : issuedAt || new Date(),
          dueAt || new Date(Date.now() + 7 * 86400000), notes || null, actorId]
      );
      await client.query(
        `INSERT INTO invoice_line_items (invoice_id, item_type, description, quantity, unit_price, line_total)
         VALUES ($1,'other',$2,$3,$4,$5)`, [invoice.id, workOrderId ? 'Workshop service' : 'Invoice item', parsedQuantity, parsedAmount, parsedTotal]
      );
      return invoice;
    });

    res.status(201).json({
      id: created.reference,
      dbId: created.id,
      customer: customerName,
      customerPhone,
      total: parsedTotal,
      reference: created.reference,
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

// Compatibility entry point for single tenders. The cashier service owns all posting.
router.post('/:id/payments', requirePermission('cashier', 'create'), requirePermission('payments', 'create'), async (req, res) => {
  if (req.membership.isPlatformAdmin) throw new ForbiddenError('An active business membership is required.');
  const { amount, method, reference, idempotencyKey, cashTendered, sessionId, expectedBalance } = req.body;
  const { receipt } = await checkout(cashierContext(req), {
    key: idempotencyKey || req.get('Idempotency-Key'), sessionId, expectedBalance,
    tenders: [{ amount, method: method || 'cash', reference, tendered: cashTendered }],
  }, { invoiceId: req.params.id });
  const [payment] = receipt.payments;
  res.status(201).json({
    paymentId: payment.id, reference: receipt.receipt_number, amount: Number(payment.amount),
    remainingBalance: Number(receipt.remaining_balance),
    invoiceStatus: Number(receipt.remaining_balance) === 0 ? 'paid' : 'partially_paid',
    receipt,
  });
});

export default router;
