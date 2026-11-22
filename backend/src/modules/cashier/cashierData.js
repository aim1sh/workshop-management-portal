import { createHash } from 'node:crypto';
import { logAudit } from '../../middleware/audit.js';
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors.js';

export const paymentMethods = ['cash', 'card', 'bank_transfer', 'cheque', 'other'];
export const correctionKinds = ['refund', 'reversal', 'cash_in', 'cash_out'];
export const financeReferenceTypes = ['cashier_request', 'cashier_closing'];

export function cents(value, label, allowZero = false) {
  if (!['string', 'number'].includes(typeof value) || !/^\d{1,10}(\.\d{1,2})?$/.test(String(value))) {
    throw new ValidationError(`${label} must be a valid amount with up to two decimals.`);
  }
  const result = Math.round(Number(value) * 100);
  if (result === 0 && !allowZero) throw new ValidationError(`${label} must be greater than zero.`);
  return result;
}

export const money = (value) => (value / 100).toFixed(2);
export const dbCents = (value) => Math.round(Number(value) * 100);

export function requiredText(value, label, min = 1, max = 300) {
  const clean = typeof value === 'string' ? value.trim() : '';
  if (clean.length < min || clean.length > max) {
    throw new ValidationError(`${label} requires ${min}–${max} characters.`);
  }
  return clean;
}

export function cashierContext(req) {
  return { workshopId: req.workshopId, dealershipId: req.dealershipId, actorId: req.user.id };
}

export function auditCashier(client, ctx, action, entityType, entityId, metadata = {}) {
  return logAudit({ ...ctx, client, action, entityType, entityId, metadata, departmentCode: 'DEP-ACC' });
}

function sortedJson(value) {
  if (Array.isArray(value)) return value.map(sortedJson);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortedJson(value[key])]));
}

export async function once(client, ctx, key, input, perform) {
  const requestKey = requiredText(key, 'Idempotency key', 1, 100);
  const fingerprint = createHash('sha256').update(JSON.stringify(sortedJson(input))).digest('hex');
  const lockId = JSON.stringify(['cashier', ctx.workshopId, ctx.actorId, requestKey]);
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [lockId]);
  const { rows: [saved] } = await client.query(
    'SELECT fingerprint, result FROM cashier_operations WHERE workshop_id = $1 AND actor_id = $2 AND request_key = $3',
    [ctx.workshopId, ctx.actorId, requestKey]
  );
  if (saved) {
    if (saved.fingerprint !== fingerprint) throw new ConflictError('This request key was already used for different details.');
    return saved.result;
  }
  const result = await perform();
  await client.query(
    'INSERT INTO cashier_operations (workshop_id, actor_id, request_key, fingerprint, result) VALUES ($1,$2,$3,$4,$5)',
    [ctx.workshopId, ctx.actorId, requestKey, fingerprint, JSON.stringify(result)]
  );
  return result;
}

export const invoiceFields = `
  i.id, i.reference, i.status, i.subtotal, i.discount_amount, i.tax_amount, i.total, i.amount_paid,
  i.total - i.amount_paid AS balance, i.issued_at, w.name AS business_name, w.currency_code, w.timezone,
  coalesce(cs.customer_name, c.full_name, 'Walk-in customer') AS customer,
  CASE WHEN cs.id IS NOT NULL THEN 'counter_sale' WHEN wo.id IS NOT NULL THEN 'service' ELSE 'invoice' END AS source,
  CASE WHEN wo.id IS NOT NULL THEN coalesce(wo.job_reference, 'WO-' || upper(right(replace(wo.id::text,'-',''), 16))) END AS job_reference,
  coalesce(cs.sale_number, coalesce(wo.job_reference, 'WO-' || upper(right(replace(wo.id::text,'-',''), 16))), e.reference, i.reference) AS source_reference,
  v.registration, cs.status AS counter_status,
  coalesce((SELECT sum(pp.amount) FROM cashier_pending_payments pp WHERE pp.invoice_id = i.id
    AND pp.workshop_id = i.workshop_id AND pp.status = 'pending'), 0.00) AS pending_amount`;
const invoiceFrom = `
  FROM invoices i JOIN workshops w ON w.id = i.workshop_id
  LEFT JOIN customers c ON c.id = i.customer_id AND c.workshop_id = i.workshop_id
  LEFT JOIN work_orders wo ON wo.id = i.work_order_id AND wo.workshop_id = i.workshop_id
  LEFT JOIN vehicles v ON v.id = wo.vehicle_id AND v.workshop_id = i.workshop_id
  LEFT JOIN estimates e ON e.id = i.estimate_id AND e.workshop_id = i.workshop_id
  LEFT JOIN LATERAL (
    SELECT cs.* FROM counter_sales cs WHERE cs.invoice_id = i.id AND cs.dealership_id = w.dealership_id
      AND (cs.workshop_id = i.workshop_id OR cs.workshop_id IS NULL)
    ORDER BY cs.created_at, cs.id LIMIT 1
  ) cs ON true`;

export async function getInvoice(db, ctx, id, lock = false) {
  // Lock in its own statement so the subsequent projection sees newly committed pending tenders.
  const { rows: [target] } = await db.query(
    `SELECT id FROM invoices WHERE workshop_id = $1 AND (id::text = $2 OR reference = $2)
     ORDER BY (id::text = $2) DESC LIMIT 1 ${lock ? 'FOR UPDATE' : ''}`, [ctx.workshopId, id]
  );
  if (!target) throw new NotFoundError('Invoice');
  const { rows: [invoice] } = await db.query(
    `SELECT ${invoiceFields} ${invoiceFrom} WHERE i.workshop_id = $1 AND i.id = $2`, [ctx.workshopId, target.id]
  );
  return invoice;
}

export async function invoiceQueue(db, ctx, search = '') {
  const { rows } = await db.query(
    `SELECT ${invoiceFields} ${invoiceFrom}
     WHERE i.workshop_id = $1 AND i.status = 'issued' AND i.total > i.amount_paid
     AND cs.status IS DISTINCT FROM 'cancelled'
     AND ($2 = '' OR concat_ws(' ', i.reference, c.full_name, cs.customer_name, cs.sale_number, v.registration,
       wo.id, coalesce(wo.job_reference, 'WO-' || upper(right(replace(wo.id::text,'-',''), 16))), e.reference) ILIKE '%' || $2 || '%')
     ORDER BY coalesce(i.issued_at, i.created_at) DESC, i.id LIMIT 100`,
    [ctx.workshopId, search.trim().slice(0, 120)]
  );
  return rows;
}

export async function invoiceDetails(db, ctx, id) {
  const invoice = await getInvoice(db, ctx, id);
  const { rows: lines } = await db.query(
    `SELECT description, quantity, unit_price, discount_pct, line_total FROM invoice_line_items
     WHERE invoice_id = $1 ORDER BY sort_order, id`, [invoice.id]
  );
  if (!lines.length && invoice.source === 'counter_sale') {
    const { rows } = await db.query(
      `SELECT p.name AS description, l.quantity, l.unit_price, 0 AS discount_pct, l.line_total
       FROM counter_sale_lines l JOIN counter_sales cs ON cs.id = l.counter_sale_id
       JOIN parts p ON p.id = l.part_id AND p.dealership_id = cs.dealership_id
       WHERE cs.invoice_id = $1 AND cs.dealership_id = $2 AND (cs.workshop_id = $3 OR cs.workshop_id IS NULL)
       ORDER BY l.created_at, l.id`, [invoice.id, ctx.dealershipId, ctx.workshopId]
    );
    lines.push(...rows);
  }
  const { rows: payments } = await db.query(
    `SELECT p.id, p.amount, p.payment_method, p.reference_num, p.paid_at, r.receipt_number,
       coalesce((SELECT sum(cr.amount) FROM cashier_requests cr JOIN cashier_effects ce ON ce.request_id = cr.id
         WHERE cr.payment_id = p.id AND cr.workshop_id = $1), 0) AS corrected
     FROM payments p LEFT JOIN cashier_receipts r ON r.id = p.receipt_id AND r.workshop_id = $1
     WHERE p.workshop_id = $1 AND p.invoice_id = $2 ORDER BY p.paid_at, p.id`,
    [ctx.workshopId, invoice.id]
  );
  return { ...invoice, lines, payments };
}

export async function lockSession(db, ctx, sessionId) {
  const { rows: [session] } = await db.query(
    `SELECT s.* FROM cashier_sessions s WHERE s.workshop_id = $1
     AND (${sessionId ? 's.id = $2' : 's.cashier_id = $2 AND s.closed_at IS NULL'}) FOR UPDATE`,
    [ctx.workshopId, sessionId || ctx.actorId]
  );
  if (!session || session.closed_at) throw new ConflictError('This checkout needs an open cash session.');
  return session;
}

export async function sessionTotals(db, ctx, session) {
  const { rows: [totals] } = await db.query(
    `SELECT
       coalesce((SELECT sum(p.amount) FROM payments p JOIN cashier_receipts r ON r.id = p.receipt_id
         WHERE p.workshop_id = $1 AND r.workshop_id = $1 AND r.session_id = $2 AND p.payment_method = 'cash'), 0) AS cash_receipts,
       coalesce((SELECT sum(p.amount) FROM payments p JOIN cashier_receipts r ON r.id = p.receipt_id
         WHERE p.workshop_id = $1 AND r.workshop_id = $1 AND r.session_id = $2 AND p.payment_method <> 'cash'), 0) AS non_cash,
       coalesce(sum(r.amount) FILTER (WHERE r.kind = 'cash_in'), 0) AS cash_in,
       coalesce(sum(r.amount) FILTER (WHERE r.kind = 'cash_out'), 0) AS cash_out,
       coalesce(sum(r.amount) FILTER (WHERE r.kind IN ('refund','reversal') AND p.payment_method = 'cash'), 0) AS cash_refunds,
       coalesce(sum(r.amount) FILTER (WHERE r.kind IN ('refund','reversal') AND p.payment_method <> 'cash'), 0) AS non_cash_refunds,
       (SELECT count(*)::int FROM cashier_pending_payments pp WHERE pp.session_id = $2 AND pp.workshop_id = $1
         AND pp.status = 'pending') AS pending_count
     FROM cashier_effects e JOIN cashier_requests r ON r.id = e.request_id AND r.workshop_id = e.workshop_id
     LEFT JOIN payments p ON p.id = r.payment_id AND p.workshop_id = e.workshop_id
     WHERE e.workshop_id = $1 AND e.session_id = $2`, [ctx.workshopId, session.id]
  );
  const opening = session.opening_cash;
  const expected = money(dbCents(opening) + dbCents(totals.cash_receipts) + dbCents(totals.cash_in)
    - dbCents(totals.cash_out) - dbCents(totals.cash_refunds));
  return { ...totals, opening_cash: opening, expected_cash: expected };
}

export async function updateInvoiceBalance(db, ctx, invoice, appliedCents) {
  const paid = dbCents(invoice.amount_paid) + appliedCents;
  await db.query('UPDATE invoices SET amount_paid = $1, updated_at = NOW() WHERE id = $2 AND workshop_id = $3',
    [money(paid), invoice.id, ctx.workshopId]);
  await db.query(
    `UPDATE counter_sales SET status = $1, updated_at = NOW() WHERE invoice_id = $2 AND dealership_id = $3
     AND (workshop_id = $4 OR workshop_id IS NULL) AND status <> 'cancelled'`,
    [paid === dbCents(invoice.total) ? 'paid' : 'unpaid', invoice.id, ctx.dealershipId, ctx.workshopId]
  );
  return dbCents(invoice.total) - paid;
}
