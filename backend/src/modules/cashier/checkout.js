import { withTransaction } from '../../shared/db.js';
import { getNextSequence } from '../../shared/sequence.js';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../shared/errors.js';
import { createCounterSale } from '../inventory/inventoryService.js';
import { postCashierJournal, tenderAccounts } from '../finance/cashierJournal.js';
import {
  auditCashier, cents, dbCents, getInvoice, lockSession, money, once, paymentMethods, requiredText, updateInvoiceBalance,
} from './cashierData.js';

function normalizeTenders(input) {
  if (!Array.isArray(input) || !input.length || input.length > 8) {
    throw new ValidationError('Enter between one and eight payment tenders.');
  }
  const references = new Set();
  let hasCash = false;
  return input.map((tender) => {
    if (!paymentMethods.includes(tender?.method)) throw new ValidationError('Choose a supported payment method.');
    const amount = cents(tender.amount, 'Amount applied');
    if (tender.method === 'cash') {
      if (hasCash || tender.reference) throw new ValidationError('Use one cash tender with no external reference.');
      hasCash = true;
      const tendered = cents(tender.tendered ?? tender.amount, 'Cash tendered');
      if (tendered < amount) throw new ValidationError('Cash tendered must cover the cash amount applied.');
      return { method: 'cash', amount, tendered, change: tendered - amount, reference: null };
    }
    if (tender.tendered != null) throw new ValidationError('Cash tendered applies to cash payments only.');
    const reference = requiredText(tender.reference, 'External reference', 1, 100);
    const key = `${tender.method}:${reference.toLowerCase()}`;
    if (references.has(key)) throw new ValidationError('Each external tender needs its own reference.');
    references.add(key);
    return { method: tender.method, amount, reference, tendered: null, change: null };
  });
}

function checkPayable(invoice, amount, expectedBalance, reserved = 0) {
  if (invoice.status !== 'issued' || invoice.counter_status === 'cancelled') {
    throw new ConflictError('This invoice is not payable. Only issued, active invoices can receive payments.');
  }
  const balance = dbCents(invoice.balance);
  if (expectedBalance != null && cents(expectedBalance, 'Expected balance', true) !== balance) {
    throw new ConflictError('The invoice balance changed. Review the latest balance before retrying.');
  }
  const available = balance - dbCents(invoice.pending_amount) + reserved;
  if (amount > available) {
    throw new ConflictError(`Only ${invoice.currency_code} ${money(Math.max(0, available))} is available to collect. Check the outstanding balance and pending tenders.`);
  }
}

async function checkExternalReferences(client, ctx, tenders) {
  const external = tenders.filter((t) => t.reference).map((t) => ({
    method: t.method, reference: t.reference.toLowerCase(),
  })).sort((a, b) => `${a.method}:${a.reference}`.localeCompare(`${b.method}:${b.reference}`));
  for (const { method, reference } of external) {
    const key = JSON.stringify(['cashier-external', ctx.workshopId, method, reference]);
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [key]);
    const { rowCount } = await client.query(
      `SELECT 1 FROM payments WHERE workshop_id = $1 AND payment_method = $2 AND lower(reference_num) = $3
       UNION ALL SELECT 1 FROM cashier_pending_payments WHERE workshop_id = $1 AND method = $2
         AND lower(external_reference) = $3 AND status = 'pending'`,
      [ctx.workshopId, method, reference]
    );
    if (rowCount) throw new ConflictError('This external reference is already recorded for that payment method.');
  }
}

async function issueReceipt(client, ctx, session, invoice, tenders, cashierId = ctx.actorId) {
  const amount = tenders.reduce((sum, tender) => sum + tender.amount, 0);
  const remaining = await updateInvoiceBalance(client, ctx, invoice, amount);
  const reference = await getNextSequence({
    dealershipId: ctx.dealershipId, departmentCode: 'DEP-ACC', documentType: 'money_receipt', client,
  });
  const snapshot = {
    business: invoice.business_name, currency: invoice.currency_code, timezone: invoice.timezone,
    cashier: session.cashier_name, register: session.register_name, customer: invoice.customer,
    invoiceReference: invoice.reference, source: invoice.source, sourceReference: invoice.source_reference,
    registration: invoice.registration,
  };
  const { rows: [receipt] } = await client.query(
    `INSERT INTO pos_checkout_receipts
     (workshop_id, invoice_id, session_id, cashier_id, receipt_number, amount, remaining_balance, snapshot)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id, receipt_number, amount, remaining_balance, issued_at, snapshot`,
    [ctx.workshopId, invoice.id, session.id, cashierId, reference, money(amount), money(remaining), snapshot]
  );
  const payments = [];
  for (const tender of tenders) {
    const { rows: [payment] } = await client.query(
      `INSERT INTO payments
       (workshop_id, invoice_id, receipt_id, amount, payment_method, reference_num, cash_tendered, cash_change, recorded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING id, amount, payment_method, reference_num, cash_tendered, cash_change`,
      [ctx.workshopId, invoice.id, receipt.id, money(tender.amount), tender.method, tender.reference,
        tender.tendered === null ? null : money(tender.tendered), tender.change === null ? null : money(tender.change), cashierId]
    );
    await postCashierJournal(client, ctx, {
      sessionId: session.id, source: 'payment', sourceId: payment.id, invoiceId: invoice.id,
      debit: tenderAccounts[tender.method], credit: '1100', amount: payment.amount,
    });
    payments.push(payment);
  }
  await auditCashier(client, ctx, 'CASHIER_PAYMENT_POSTED', 'cashier_receipt', receipt.id, {
    invoiceId: invoice.id, sessionId: session.id, receiptNumber: reference, amount: receipt.amount,
    remainingBalance: receipt.remaining_balance, cashierId, paymentIds: payments.map((p) => p.id),
  });
  return { ...receipt, payments };
}

export function checkout(ctx, payload, { invoiceId, direct = false } = {}) {
  const { key, sessionId, expectedBalance, tenders: input, pending = false, sale } = payload;
  if (pending !== true && pending !== false) throw new ValidationError('Choose a confirmation state.');
  const tenders = normalizeTenders(input);
  const amount = tenders.reduce((sum, tender) => sum + tender.amount, 0);
  if (pending && (direct || tenders.length !== 1 || tenders[0].method === 'cash')) {
    throw new ValidationError('Pending confirmation requires one external tender against an existing invoice.');
  }
  return withTransaction((client) => once(client, ctx, key,
    { action: direct ? 'pos_checkout' : 'invoice_checkout', sessionId, invoiceId, expectedBalance, tenders, pending, sale },
    async () => {
      const session = await lockSession(client, ctx, sessionId);
      if (session.cashier_id !== ctx.actorId) throw new ForbiddenError('Use your own open cash session.');
      if (direct && (!sale || typeof sale !== 'object')) throw new ValidationError('Enter the sale details.');
      let counterSale = null;
      if (direct) {
        if (!Array.isArray(sale.items) || sale.items.some((item) => item?.unitPrice != null || item?.discount != null || item?.discountPct != null)) {
          throw new ValidationError('Direct POS uses the configured selling price.');
        }
        if (new Set(sale.items.map((item) => item?.partId?.toLowerCase?.())).size !== sale.items.length) {
          throw new ValidationError("Combine repeated parts into one order line.");
        }
        counterSale = await createCounterSale({
          ...ctx, soldBy: ctx.actorId, transaction: client, customerName: 'Walk-in customer',
          customerId: sale.customerId || null, locationId: sale.locationId, items: sale.items,
        });
      }
      const invoice = await getInvoice(client, ctx, counterSale?.invoiceId ?? invoiceId, true);
      checkPayable(invoice, amount, expectedBalance);
      // Never collect against an unrecognized receivable in the canonical GL.
      const { rows: [recognized] } = await client.query(
        `SELECT COUNT(*)::int AS count FROM journal_entries
         WHERE dealership_id = $1 AND reference_type = 'invoice' AND reference_id = $2 AND status = 'posted'`,
        [ctx.dealershipId, invoice.id]
      );
      if (recognized.count !== 1) throw new ConflictError('Invoice must have one verified posted recognition journal before checkout.');
      if (direct && amount !== dbCents(invoice.total)) {
        throw new ConflictError('Direct POS requires full settlement at the current catalog price. Review the cart and tenders.');
      }
      await checkExternalReferences(client, ctx, tenders);
      if (!pending) {
        const receipt = await issueReceipt(client, ctx, session, invoice, tenders);
        return { status: 'confirmed', receipt };
      }

      const [tender] = tenders;
      const { rows: [payment] } = await client.query(
        `INSERT INTO cashier_pending_payments
         (workshop_id, invoice_id, session_id, cashier_id, amount, method, external_reference)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, status, amount`,
        [ctx.workshopId, invoice.id, session.id, ctx.actorId, money(amount), tender.method, tender.reference]
      );
      await auditCashier(client, ctx, 'CASHIER_EXTERNAL_PENDING', 'cashier_pending_payment', payment.id, {
        invoiceId: invoice.id, sessionId: session.id, amount: payment.amount, method: tender.method,
      });
      return { status: 'pending', payment };
    }
  ));
}

export async function decidePendingPayment(ctx, id, payload) {
  const decision = payload.decision;
  if (!['confirmed', 'rejected'].includes(decision)) throw new ValidationError('Choose to confirm or reject.');
  const reason = requiredText(payload.reason, 'Verification note', 10, 500);

  return withTransaction(async (client) => {
    const { rows: [reviewer] } = await client.query(
      `SELECT 1 FROM workshop_memberships m JOIN workshops w ON w.id=m.workshop_id
       JOIN users u ON u.id=m.user_id AND u.is_active
       WHERE m.workshop_id=$1 AND m.user_id=$2 AND m.is_active AND w.dealership_id=$3
       AND (m.role IN ('owner','director') OR EXISTS (
         SELECT 1 FROM roles r JOIN role_permissions p ON p.role_id=r.id
         WHERE r.dealership_id=w.dealership_id AND r.code=m.role
           AND p.resource='cashier_review' AND p.can_approve))`,
      [ctx.workshopId,ctx.actorId,ctx.dealershipId]
    );
    if (!reviewer) throw new ForbiddenError('Cashier payment review permission is required.');
    const { rows: [target] } = await client.query(
      'SELECT session_id FROM cashier_pending_payments WHERE workshop_id = $1 AND id = $2', [ctx.workshopId, id]
    );
    if (!target) throw new NotFoundError('Pending payment');
    const { rows: [ownerSession] } = await client.query(
      'SELECT * FROM cashier_sessions WHERE workshop_id = $1 AND id = $2 FOR UPDATE', [ctx.workshopId, target.session_id]
    );
    const { rows: [payment] } = await client.query(
      'SELECT * FROM cashier_pending_payments WHERE workshop_id = $1 AND id = $2 FOR UPDATE', [ctx.workshopId, id]
    );
    if (payment.cashier_id === ctx.actorId) throw new ForbiddenError('Another employee must verify this payment.');
    if (payment.status !== 'pending') {
      if (payment.status === decision) return { status: payment.status, receiptId: payment.receipt_id };
      throw new ConflictError(`This payment has already been ${payment.status}.`);
    }
    if (!ownerSession || ownerSession.status !== 'open' || ownerSession.closed_at) throw new ConflictError('The original cash session is closed.');
    const invoice = await getInvoice(client, ctx, payment.invoice_id, true);
    let receipt = null;
    if (decision === 'confirmed') {
      const amount = dbCents(payment.amount);
      checkPayable(invoice, amount, null, amount);
      const { rows: [recognized] } = await client.query(
        `SELECT COUNT(*)::int AS count FROM journal_entries
         WHERE dealership_id=$1 AND reference_type='invoice' AND reference_id=$2 AND status='posted'`,
        [ctx.dealershipId,invoice.id]
      );
      if (recognized.count !== 1) throw new ConflictError('Invoice recognition must be verified before confirmation.');
      receipt = await issueReceipt(client, ctx, ownerSession, invoice, [{
        method: payment.method, amount, tendered: null, change: null, reference: payment.external_reference,
      }], payment.cashier_id);
    }
    await client.query(
      `UPDATE cashier_pending_payments SET status = $1, receipt_id = $2, decided_by = $3, decided_at = NOW(), reason = $4
       WHERE id = $5 AND workshop_id = $6`, [decision, receipt?.id ?? null, ctx.actorId, reason, id, ctx.workshopId]
    );
    await auditCashier(client, ctx, `CASHIER_EXTERNAL_${decision.toUpperCase()}`, 'cashier_pending_payment', id, {
      invoiceId: invoice.id, receiptId: receipt?.id, reason,
    });
    return { status: decision, receiptId: receipt?.id ?? null };
  });
}
