import { Router } from 'express';
import { query, withTransaction } from '../../shared/db.js';
import { BusinessRuleError, ForbiddenError, NotFoundError, ValidationError } from '../../shared/errors.js';
import { logAudit } from '../../middleware/audit.js';
import { cashierContext } from '../cashier/cashierData.js';
import { getNextSequence } from '../../shared/sequence.js';
import { checkout } from '../cashier/checkout.js';
import { DEFAULT_WORKSHOP_ID, DEFAULT_USER_ID, requirePermission } from '../../middleware/auth.js';
import { requestApproval } from '../../shared/approvalEngine.js';

import { postSynchronousJournalEntry, toMinorUnits, fromMinorUnits } from '../accounts/ledgerService.js';

const router = Router();

async function recognizeInvoice(client, req, invoice, customerId, lines, tax, discount, issuedAt) {
  const revenue = new Map();
  const codes = { labor: '4010', part: '4020' };
  for (const line of lines) {
    const amount = toMinorUnits(line.lineTotal);
    if (!amount) continue;
    const code = codes[line.itemType];
    if (!code) throw new ValidationError('Select a revenue classification before issuing this invoice.');
    revenue.set(code, (revenue.get(code) || 0n) + amount);
  }
  if (Number(discount)) {
    if (revenue.size !== 1) throw new ValidationError('An invoice spanning revenue accounts requires an approved discount allocation.');
    const [code, gross] = revenue.entries().next().value;
    if (toMinorUnits(discount) > gross) throw new ValidationError('Discount exceeds the revenue amount.');
    revenue.set(code, gross - toMinorUnits(discount));
  }
  if (Number(tax)) revenue.set('2050', toMinorUnits(tax));
  if (!toMinorUnits(invoice.total)) return;
  const { rows } = await client.query(
    'SELECT id, account_code FROM chart_of_accounts WHERE dealership_id=$1 AND is_active AND account_code=ANY($2)',
    [req.dealershipId, ['1050', ...revenue.keys()]]
  );
  const accounts = new Map(rows.map(row => [row.account_code, row.id]));
  await postSynchronousJournalEntry(client, {
    dealershipId: req.dealershipId, departmentCode: 'DEP-ACC', entryDate: issuedAt,
    referenceType: 'invoice', referenceId: invoice.id, narration: 'Issue invoice ' + invoice.reference, user: req.user,
    lines: [
      { accountId: accounts.get('1050'), debitAmount: invoice.total, ...(customerId && { partyType: 'customer', partyId: customerId }) },
      ...Array.from(revenue).filter(([, amount]) => amount > 0n).map(([code, amount]) =>
        ({ accountId: accounts.get(code), creditAmount: fromMinorUnits(amount) })),
    ],
  });
}

// Configurable limit for discount approvals
const DISCOUNT_APPROVAL_THRESHOLD = 5000;

// Helper to determine derived status
function deriveInvoiceStatus(dbStatus, total, amountPaid) {
  if (dbStatus === 'draft') return 'Draft';
  if (dbStatus === 'voided') return 'Void';
  const paid = Number(amountPaid || 0);
  const tot = Number(total || 0);
  if (paid >= tot && tot > 0) return 'Paid';
  if (paid > 0) return 'Partially Paid';
  return 'Unpaid';
}

// GET /api/invoices
router.get('/', requirePermission('invoices', 'view'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT 
        i.id,
        i.reference,
        i.status as db_status,
        i.subtotal,
        i.tax_amount,
        i.discount_amount,
        i.total,
        i.amount_paid,
        (i.total - i.amount_paid) as balance_due,
        i.issued_at as issue_date,
        i.due_at as due_date,
        i.void_reason,
        i.voided_at,
        i.work_order_id,
        c.id as customer_id,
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
       ORDER BY i.issued_at DESC NULLS LAST, i.created_at DESC`,
      [workshopId]
    );

    // Also get all work order sequence IDs to map work order reference
    const { rows: woRows } = await query(
      `SELECT id FROM work_orders WHERE workshop_id = $1 ORDER BY created_at DESC`,
      [workshopId]
    );
    const woIndexMap = new Map();
    woRows.forEach((r, idx) => {
      woIndexMap.set(r.id, `WO-${2038 + idx}`);
    });

    const items = rows.map(r => {
      const displayStatus = deriveInvoiceStatus(r.db_status, r.total, r.amount_paid);
      const woRef = r.work_order_id ? (woIndexMap.get(r.work_order_id) || 'WO-2041') : '—';

      return {
        id: r.reference,
        dbId: r.id,
        workOrderId: r.work_order_id,
        workOrderRef: woRef,
        customerId: r.customer_id,
        customer: r.customer_name || 'Counter Customer',
        customerPhone: r.customer_phone || '—',
        workshopName: r.workshop_name || 'AutoCare Workshop',
        vehicle: r.plate ? `${r.vehicle_name} (${r.plate})` : '—',
        plate: r.plate || '',
        quantity: 1,
        subtotal: Number(r.subtotal || 0),
        taxAmount: Number(r.tax_amount || 0),
        discountAmount: Number(r.discount_amount || 0),
        amount: Number(r.total),
        total: Number(r.total),
        paid: Number(r.amount_paid),
        balance: Math.max(0, Number(r.balance_due)),
        status: displayStatus,
        rawStatus: r.db_status,
        date: r.issue_date ? new Date(r.issue_date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
        dueDate: r.due_date ? new Date(r.due_date).toISOString().split('T')[0] : '2024-10-31',
        voidReason: r.void_reason || null,
        voidedAt: r.voided_at || null,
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
    if (Object.hasOwn(req.body, 'lineItems')) return next('route');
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
         VALUES ($1,$6,$2,$3,$4,$5)`, [invoice.id, workOrderId ? 'Workshop service' : 'Invoice item', parsedQuantity, parsedAmount, parsedTotal, req.body.itemType || 'other']
      );
      if (issuedStatus === 'issued') await recognizeInvoice(client, req, invoice, customerId,
        [{ itemType: req.body.itemType, lineTotal: parsedTotal }], 0, 0, issuedAt || new Date());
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
      outstanding: Math.max(0, Number(rows[0].outstanding_total)),
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/invoices/:id (Detailed view with line items and payments)
router.get('/:id', requirePermission('invoices', 'view'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { id } = req.params;

    const { rows: invRows } = await query(
      `SELECT 
        i.*,
        c.full_name as customer_name,
        c.phone as customer_phone,
        c.email as customer_email,
        CONCAT(v.year, ' ', v.make, ' ', v.model) as vehicle_name,
        v.registration as plate
       FROM invoices i
       JOIN customers c ON c.id = i.customer_id
       LEFT JOIN work_orders wo ON wo.id = i.work_order_id
       LEFT JOIN vehicles v ON v.id = wo.vehicle_id
       WHERE i.workshop_id = $1 AND (i.reference = $2 OR i.id::text = $2)`,
      [workshopId, id]
    );

    if (invRows.length === 0) {
      throw new NotFoundError('Invoice');
    }

    const inv = invRows[0];

    // Fetch line items
    const { rows: lineRows } = await query(
      `SELECT id, item_type, description, quantity, unit_price, line_total, sort_order
       FROM invoice_line_items
       WHERE invoice_id = $1
       ORDER BY sort_order ASC, id ASC`,
      [inv.id]
    );

    // Fetch payments
    const { rows: payRows } = await query(
      `SELECT p.id, p.reference_num as reference, p.amount, p.payment_method as method, p.paid_at, p.notes
       FROM payments p
       WHERE p.invoice_id = $1
       ORDER BY p.paid_at DESC`,
      [inv.id]
    );

    const displayStatus = deriveInvoiceStatus(inv.status, inv.total, inv.amount_paid);

    res.json({
      id: inv.reference,
      dbId: inv.id,
      customer: inv.customer_name,
      customerPhone: inv.customer_phone,
      customerEmail: inv.customer_email,
      vehicle: inv.plate ? `${inv.vehicle_name} (${inv.plate})` : '—',
      plate: inv.plate,
      subtotal: Number(inv.subtotal),
      taxAmount: Number(inv.tax_amount),
      discountAmount: Number(inv.discount_amount),
      total: Number(inv.total),
      paid: Number(inv.amount_paid),
      balance: Math.max(0, Number(inv.total) - Number(inv.amount_paid)),
      status: displayStatus,
      rawStatus: inv.status,
      issuedAt: inv.issued_at,
      dueAt: inv.due_at,
      voidReason: inv.void_reason,
      voidedAt: inv.voided_at,
      notes: inv.notes,
      lines: lineRows.map(l => ({
        id: l.id,
        itemType: l.item_type,
        description: l.description,
        quantity: Number(l.quantity),
        unitPrice: Number(l.unit_price),
        lineTotal: Number(l.line_total),
      })),
      payments: payRows.map(p => ({
        id: p.id,
        reference: p.reference,
        amount: Number(p.amount),
        method: p.method,
        date: p.paid_at ? new Date(p.paid_at).toISOString().split('T')[0] : '',
        notes: p.notes,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/invoices (Create new invoice)
router.post('/', requirePermission('invoices', 'create'), async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const actorId = req.user?.id || DEFAULT_USER_ID;
    const {
      customerId,
      workOrderId,
      issueDate,
      dueDate,
      lineItems = [],
      discountAmount = 0,
      taxAmount = 0,
      notes = '',
      idempotencyKey,
    } = req.body;

    if (req.membership.isPlatformAdmin) throw new ForbiddenError('An active business membership is required.');
    if (!customerId) {
      throw new ValidationError('Customer selection is required.');
    }

    if (!Array.isArray(lineItems) || lineItems.length === 0) {
      throw new ValidationError('Invoice must contain at least one line item.');
    }

    // Date validations
    const issuedAt = issueDate ? new Date(issueDate) : new Date();
    const dueAt = dueDate ? new Date(dueDate) : new Date(issuedAt.getTime() + 7 * 86400000);

    if (dueAt < issuedAt) {
      throw new ValidationError('Due date must be on or after issue date.');
    }

    // Line item calculations and validations
    let calculatedSubtotal = 0;
    const validatedLines = [];

    for (const item of lineItems) {
      const qty = parseFloat(item.quantity) || 1;
      const price = parseFloat(item.unitPrice) || 0;
      if (qty <= 0) {
        throw new ValidationError('Line item quantity must be greater than zero.');
      }
      if (price < 0) {
        throw new ValidationError('Line item unit price cannot be negative.');
      }
      const lineTotal = Math.round(qty * price * 100) / 100;
      calculatedSubtotal += lineTotal;
      validatedLines.push({
        itemType: item.itemType || 'labor',
        description: (item.description || 'Service Line Item').trim(),
        quantity: qty,
        unitPrice: price,
        lineTotal,
      });
    }

    const numDiscount = Math.max(0, parseFloat(discountAmount) || 0);
    const numTax = Math.max(0, parseFloat(taxAmount) || 0);
    const calculatedTotal = Math.max(0, calculatedSubtotal - numDiscount + numTax);

    const result = await withTransaction(async (client) => {
      const customer = await client.query('SELECT id FROM customers WHERE id=$1 AND workshop_id=$2', [customerId, workshopId]);
      if (!customer.rowCount) throw new NotFoundError('Customer');
      if (workOrderId) {
        const job = await client.query('SELECT id FROM work_orders WHERE id=$1 AND workshop_id=$2 AND customer_id=$3 FOR UPDATE',
          [workOrderId, workshopId, customerId]);
        if (!job.rowCount) throw new NotFoundError('Customer work order');
      }
      // Prevent duplicate invoices for the same work order
      if (workOrderId) {
        const { rows: existing } = await client.query(
          `SELECT id, reference FROM invoices WHERE workshop_id = $1 AND work_order_id = $2 AND status != 'voided'`,
          [workshopId, workOrderId]
        );
        if (existing.length > 0) {
          throw new ValidationError(`Work order is already invoiced under reference ${existing[0].reference}.`);
        }
      }

      // Prevent duplicate double-submissions within 30 seconds
      const { rows: dupCheck } = await client.query(
        `SELECT id, reference FROM invoices 
         WHERE workshop_id = $1 
           AND customer_id = $2 
           AND subtotal = $3 
           AND total = $4 
           AND status != 'voided'
           AND created_at > NOW() - INTERVAL '30 seconds'`,
        [workshopId, customerId, calculatedSubtotal, calculatedTotal]
      );
      if (dupCheck.length > 0) {
        throw new ValidationError(`Duplicate invoice submission detected: an identical invoice was just created under ${dupCheck[0].reference}.`);
      }

      const invoiceRef = await getNextSequence({
        dealershipId: req.dealershipId, departmentCode: 'DEP-ACC', documentType: 'sales_invoice', client,
      });

      // 2. Insert invoice record
      const { rows: newInv } = await client.query(
        `INSERT INTO invoices (
          workshop_id, customer_id, work_order_id, reference, status,
          subtotal, tax_amount, discount_amount, total, amount_paid,
          issued_at, due_at, notes, created_by
        ) VALUES ($1, $2, $3, $4, 'issued', $5, $6, $7, $8, 0, $9, $10, $11, $12)
        RETURNING id, reference, total, created_at`,
        [
          workshopId,
          customerId,
          workOrderId || null,
          invoiceRef,
          calculatedSubtotal,
          numTax,
          numDiscount,
          calculatedTotal,
          issuedAt.toISOString(),
          dueAt.toISOString(),
          notes || null,
          actorId,
        ]
      );

      const createdInvoice = newInv[0];

      // 3. Insert line items
      for (let i = 0; i < validatedLines.length; i++) {
        const line = validatedLines[i];
        await client.query(
          `INSERT INTO invoice_line_items (
            invoice_id, item_type, description, quantity, unit_price, line_total, sort_order
          ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [createdInvoice.id, line.itemType, line.description, line.quantity, line.unitPrice, line.lineTotal, i + 1]
        );
      }

      await recognizeInvoice(client, req, createdInvoice, customerId, validatedLines, numTax, numDiscount, issuedAt);
      return {
        id: createdInvoice.reference,
        dbId: createdInvoice.id,
        reference: createdInvoice.reference,
        total: calculatedTotal,
        subtotal: calculatedSubtotal,
        discountAmount: numDiscount,
        taxAmount: numTax,
        status: 'Unpaid',
        approvalRequested: numDiscount > DISCOUNT_APPROVAL_THRESHOLD,
      };
    });

    // 4. Check discount approval threshold: if discount > limit, trigger approval outside transaction
    let approvalId = null;
    if (result.approvalRequested) {
      try {
        const appReq = await requestApproval({
          dealershipId: req.dealershipId || workshopId,
          departmentCode: 'DEP-ACC',
          approvalCategory: 'discount',
          referenceType: 'invoice',
          referenceId: result.dbId,
          requestedBy: actorId,
          requestedAmount: result.discountAmount,
          detailsJson: {
            invoiceReference: result.reference,
            invoiceTotal: result.total,
            discountAmount: result.discountAmount,
            subtotal: result.subtotal,
          },
        });
        approvalId = appReq.id;
      } catch (appErr) {
        console.warn('[INVOICE] Discount approval request warning:', appErr.message);
      }
    }
    result.approvalId = approvalId;

    await logAudit({
      workshopId,
      dealershipId: req.dealershipId || workshopId,
      departmentCode: 'DEP-ACC',
      actorId,
      action: 'INVOICE_CREATED',
      entityType: 'invoice',
      entityId: result.dbId,
      afterState: {
        reference: result.reference,
        total: result.total,
        discount: result.discountAmount,
        approvalRequested: result.approvalRequested,
      },
      metadata: {
        customerId,
        workOrderId,
        lineItemCount: validatedLines.length,
      },
    });

    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

// POST /api/invoices/:id/payments (Collect and record invoice payment)
router.post('/:id/payments', requirePermission('payments', 'create'), requirePermission('cashier', 'create'), async (req, res, next) => {
  try {
    const { amount, method, reference, date, idempotencyKey, cashTendered, sessionId, expectedBalance } = req.body;
    const effectiveIdempotencyKey = String(idempotencyKey || req.get('Idempotency-Key') || '').trim();
    if (!effectiveIdempotencyKey) {
      throw new ValidationError('Idempotency key is required (Idempotency-Key header or idempotencyKey field).');
    }

    if (req.membership?.isPlatformAdmin) throw new ForbiddenError('An active business membership is required.');
    const { receipt } = await checkout(cashierContext(req), {
      key: idempotencyKey || req.get('Idempotency-Key'), sessionId, expectedBalance,
      tenders: [{ amount, method: method || 'cash', reference, tendered: cashTendered }],
    }, { invoiceId: req.params.id });
    const [payment] = receipt.payments;
    return res.status(201).json({
      paymentId: payment.id, reference: receipt.receipt_number, receiptNumber: receipt.receipt_number, amount: Number(payment.amount),
      remainingBalance: Number(receipt.remaining_balance),
      invoiceStatus: Number(receipt.remaining_balance) === 0 ? 'paid' : 'partially_paid',
      receipt,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/invoices/:id/void (Void invoice with mandatory >= 10 char reason and GL reversal)
router.post('/:id/void', requirePermission('invoices', 'edit'), async (req, res, next) => {
  try {
    if (req.membership?.isPlatformAdmin) throw new ForbiddenError('An active business membership is required.');
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const dealershipId = req.dealershipId || workshopId;
    const actorId = req.user?.id || DEFAULT_USER_ID;
    const { id } = req.params;
    const { reason } = req.body;

    const cleanReason = (reason || '').trim();
    if (cleanReason.length < 10) {
      throw new ValidationError('Void reason must be at least 10 characters explaining the justification.');
    }

    const invoice = await withTransaction(async (client) => {
      const { rows: invRows } = await client.query(
        `SELECT id, reference, total, amount_paid, status FROM invoices
         WHERE workshop_id = $1 AND (reference = $2 OR id::text = $2)
         ORDER BY (id::text = $2) DESC LIMIT 1 FOR UPDATE`,
        [workshopId, id]
      );

      if (invRows.length === 0) {
        throw new NotFoundError('Invoice');
      }

      const inv = invRows[0];

      if (inv.status === 'voided') {
        throw new BusinessRuleError('Invoice is already voided.');
      }

      if (Number(inv.amount_paid) > 0) {
        throw new BusinessRuleError('Cannot void an invoice with recorded payments. Reverse payments first.');
      }

      const { rowCount: pendingPayments } = await client.query(
        `SELECT 1 FROM cashier_pending_payments WHERE workshop_id = $1 AND invoice_id = $2 AND status = 'pending' LIMIT 1`,
        [workshopId, inv.id]
      );
      if (pendingPayments) {
        throw new BusinessRuleError('Cannot void an invoice with pending payment verifications. Resolve pending payments first.');
      }

      const { rowCount: activeCounterSale } = await client.query(
        `SELECT 1 FROM counter_sales WHERE dealership_id = $1 AND invoice_id = $2 AND status <> 'cancelled' LIMIT 1`,
        [dealershipId, inv.id]
      );
      if (activeCounterSale) {
        throw new BusinessRuleError('Cannot void an active counter-sale invoice without reversing stock movements first.');
      }

      const { rows: recEntries } = await client.query(
        `SELECT id, department_code FROM journal_entries
         WHERE dealership_id = $1 AND reference_type = 'invoice' AND reference_id = $2 AND status = 'posted'`,
        [dealershipId, inv.id]
      );
      if (recEntries.length > 1) {
        throw new BusinessRuleError('Invoice has multiple recognition journals and requires manual accounting review.');
      }
      if (recEntries.length === 1) {
        const { rows: origLines } = await client.query(
          `SELECT account_id, party_type, party_id, debit_amount, credit_amount, description
           FROM journal_lines WHERE entry_id = $1`,
          [recEntries[0].id]
        );
        const reversalLines = origLines.map((l) => ({
          accountId: l.account_id,
          debitAmount: String(l.credit_amount),
          creditAmount: String(l.debit_amount),
          partyType: l.party_type,
          partyId: l.party_id,
          description: `Void invoice ${inv.reference}: ${l.description || 'Reversal'}`,
        }));
        await postSynchronousJournalEntry(client, {
          dealershipId,
          departmentCode: recEntries[0].department_code || 'DEP-ACC',
          referenceType: 'invoice_void',
          referenceId: inv.id,
          narration: `Void invoice ${inv.reference}: ${cleanReason}`,
          user: req.user || { id: actorId },
          lines: reversalLines,
        });
      }

      await client.query(
        `UPDATE invoices
         SET status = 'voided', void_reason = $1, voided_at = NOW(), updated_at = NOW()
         WHERE id = $2`,
        [cleanReason, inv.id]
      );

      await logAudit({
        client,
        workshopId,
        dealershipId,
        departmentCode: 'DEP-ACC',
        actorId,
        action: 'INVOICE_VOIDED',
        entityType: 'invoice',
        entityId: inv.id,
        beforeState: { status: inv.status },
        afterState: { status: 'voided', voidReason: cleanReason },
        metadata: {
          invoiceRef: inv.reference,
          reason: cleanReason,
          reversedJournalEntryId: recEntries[0]?.id || null,
        },
      });

      return inv;
    });

    res.json({
      success: true,
      id: invoice.reference,
      status: 'Void',
      voidReason: cleanReason,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
