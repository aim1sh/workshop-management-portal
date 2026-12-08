import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../src/server.js';
import { runUp } from '../src/db/migrate.js';
import { seed } from '../src/db/seeds/development/seed.js';
import { seedDemoAccounts } from '../src/db/seeds/development/seed_demo_accounts.js';
import { closePool, query } from '../src/shared/db.js';
import { getAuthHeaders } from './helpers/authHelper.js';

const id = (suffix) => `00000000-0000-0000-0000-0000000000${suffix}`;
const workshop = id('01');
const secondWorkshop = id('02');
const owner = { id: id('10') };
const technician = { id: id('11') };
const storekeeper = { id: id('15') };
const cashier = { id: id('16') };
const accounts = { id: id('17') };
const pos = { id: id('20') };
const outsider = { id: id('94') };
const runId = randomUUID().slice(0, 8);

describe('Cashier workspace against isolated PostgreSQL', () => {
  let server;
  let base;
  let register1;
  let register2;
  let session;
  let posSession;
  let firstReceipt;
  let splitReceipt;
  let invoiceForRace;

  before(async () => {
    await runUp();
    await seed();
    await seedDemoAccounts();
    // Give the second synthetic business cashier access so requests reach tenant scoping.
    await query("UPDATE dealerships SET edition_id=(SELECT id FROM product_editions WHERE key='erp') WHERE id=(SELECT dealership_id FROM workshops WHERE id=$1)", [secondWorkshop]);
    // Each invocation uses two new registers so a failed previous smoke can still be inspected.
    const { rows } = await query(
      `INSERT INTO cash_registers (workshop_id, code, name) VALUES ($1,$2,'API cash'),($1,$3,'API POS') RETURNING id`,
      [workshop, `TEST-${runId}-1`, `TEST-${runId}-2`]
    );
    [register1, register2] = rows.map((row) => row.id);
    server = await new Promise((resolve) => {
      const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    });
    base = `http://127.0.0.1:${server.address().port}/api`;
  });
  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await closePool();
  });

  async function api(user, path, { method = 'GET', data, tenant = workshop, headers, status = 200 } = {}) {
    const response = await fetch(base + path, {
      method, headers: getAuthHeaders(user, { 'X-Workshop-Id': tenant, ...headers }),
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    const body = await response.json();
    assert.equal(response.status, status, `${method} ${path} ${JSON.stringify(body)}`);
    return body;
  }

  const write = (user, path, data, status = 201) => api(user, path, { method: 'POST', data, status });
  const read = (user, path) => api(user, path);
  const checkout = (user, invoice, fields, status = 201) =>
    write(user, `/cashier/workspace/invoices/${invoice}/checkout`, { key: randomUUID(), ...fields }, status);
  const cash = (amount, tendered = amount) => ({ method: 'cash', amount, tendered });

  async function invoice(total, status = 'issued') {
    if (status === 'issued') {
      const bill = await write(owner, '/invoices', { amount: total, itemType: 'labor', customerName: 'Cashier QA customer' });
      return { id: bill.dbId, reference: bill.reference };
    }
    const { rows: [created] } = await query(
      `INSERT INTO invoices (workshop_id, reference, subtotal, total, status, issued_at)
       VALUES ($1,$2,$3,$3,$4,NOW()) RETURNING id, reference`, [workshop, `CASH-TEST-${randomUUID()}`, total, status]
    );
    return created;
  }

  async function stock() {
    const { rows: [loc] } = await query("SELECT id FROM inventory_locations WHERE workshop_id = $1 AND code = 'LOC-MAIN'", [workshop]);
    const { rows: [part] } = await query(
      `INSERT INTO parts (workshop_id, dealership_id, name, sku, oem_number, qty_on_hand, unit_cost, selling_price)
       VALUES ($1,$1,'Synthetic brake pad',$2,$3,10,40,80) RETURNING id, sku, oem_number`, [workshop, `PAD-${runId}`, `OEM-${runId}`]
    );
    await query(
      `INSERT INTO part_location_stocks (dealership_id, part_id, location_id, qty_on_hand, unit_cost)
       VALUES ($1,$2,$3,10,40)`, [workshop, part.id, loc.id]
    );
    return { part, location: loc.id };
  }
  async function stockState(part, location) {
    const { rows: [counts] } = await query(
      `SELECT p.qty_on_hand AS tenant, s.qty_on_hand AS location,
       (SELECT count(*)::int FROM stock_movements m WHERE m.part_id = p.id AND m.movement_type = 'counter_sale') AS movements
       FROM parts p JOIN part_location_stocks s ON s.part_id = p.id WHERE p.id = $1 AND s.location_id = $2`,
      [part, location]
    );
    return counts;
  }

  test('opens sessions only on available registers and restricts operations by role', async () => {
    const workspace = await read(cashier, '/cashier/workspace');
    assert.equal(workspace.session, null);
    assert.equal(workspace.employee, 'Zainab Bibi');
    await api(technician, '/cashier/workspace', { status: 403 });
    await api(storekeeper, '/cashier/workspace', { status: 403 });
    await api(technician, '/cashier/workspace/pos', { status: 403 });
    await api(cashier, '/cashier/workspace/journal', { status: 403 });
    await api(cashier, '/cashier/workspace/registers', { method: 'POST', data: { code: 'X', name: 'Other' }, status: 403 });
    await api(cashier, '/inventory/adjustments', { method: 'POST', data: {}, status: 403 });
    await api(cashier, '/invoices', { method: 'POST', data: {}, status: 403 });
    await api(cashier, '/admin/users', { status: 403 });
    await api(cashier, '/cashier/workspace', { tenant: secondWorkshop, status: 403 });
    await api(cashier, '/cashier/workspace', { headers: { 'X-Dealership-Id': secondWorkshop }, status: 403 });

    const key = randomUUID();
    session = await write(cashier, '/cashier/workspace/sessions', { key, registerId: register1, openingCash: '1000.00' });
    assert.equal((await write(cashier, '/cashier/workspace/sessions', { key, registerId: register1, openingCash: '1000.00' })).id, session.id);
    await write(pos, '/cashier/workspace/sessions', { key: randomUUID(), registerId: register1, openingCash: '0' }, 409);
    await write(cashier, '/cashier/workspace/sessions', { key: randomUUID(), registerId: register2, openingCash: '0' }, 409);
    posSession = await write(pos, '/cashier/workspace/sessions', { key: randomUUID(), registerId: register2, openingCash: '0' });
  });

  test('finds service invoices by customer, registration and stable job reference', async () => {
    const data = await read(cashier, '/cashier/workspace/invoices/INV-3022');
    assert.equal(data.source, 'service');
    for (const term of [data.customer, data.registration, data.job_reference]) {
      const list = await read(cashier, `/cashier/workspace/invoices?q=${encodeURIComponent(term)}`);
      assert(list.items.some((row) => row.reference === 'INV-3022'));
    }
  });

  test('records change, replays identical payment, rejects an altered retry, and closes exactly', async () => {
    const bill = await invoice('250.00');
    const key = randomUUID();
    const input = { key, sessionId: session.id, expectedBalance: '250.00', tenders: [cash('250.00', '500.00')] };
    const [first, retry] = await Promise.all([checkout(cashier, bill.id, input), checkout(cashier, bill.id, input)]);
    firstReceipt = first.receipt;
    assert.equal(firstReceipt.id, retry.receipt.id);
    assert.match(firstReceipt.receipt_number, /^PP-REC-\d{4}-\d+$/);
    assert.equal(firstReceipt.payments[0].cash_change, '250.00');
    assert.equal(firstReceipt.remaining_balance, '0.00');
    await checkout(cashier, bill.id, { ...input, tenders: [cash('240.00')] }, 409);
    await checkout(cashier, bill.id, { sessionId: session.id, tenders: [cash('1.00')] }, 409);
    const sessionSummary = await read(cashier, `/cashier/workspace/sessions/${session.id}`);
    assert.equal(sessionSummary.totals.cash_receipts, '250.00');
    assert.equal(sessionSummary.totals.expected_cash, '1250.00');
    const count = { key: randomUUID(), expectedCash: '1250.00', countedCash: '1250.00', denominations: { 1000: 1, 100: 2, 50: 1 } };
    const closed = await write(cashier, `/cashier/workspace/sessions/${session.id}/close`, count, 200);
    assert.equal(closed.closings[0].variance, '0.00');
    assert.equal(closed.closings[0].approval_id, null);
    assert.equal((await write(cashier, `/cashier/workspace/sessions/${session.id}/close`, count, 200)).closings[0].id, closed.closings[0].id);
    assert.equal((await checkout(cashier, bill.id, input)).receipt.id, firstReceipt.id);
    await checkout(cashier, bill.id, { sessionId: session.id, tenders: [cash('1.00')] }, 409);
    const journal = await read(accounts, '/cashier/workspace/journal');
    assert.equal(journal.items.filter((row) => row.source_id === firstReceipt.payments[0].id).length, 1);
    assert.equal((await read(cashier, '/cashier/workspace')).session, null);
    session = await write(cashier, '/cashier/workspace/sessions', { key: randomUUID(), registerId: register1, openingCash: '1200.00' });
  });

  test('validates tender details, collects a partial payment, then settles using split tenders', async () => {
    const bill = await invoice('100.00');
    const base = { sessionId: session.id, expectedBalance: '100.00' };
    for (const tenders of [[cash('0')], [cash('-1')], [cash('5','1')], [{ method: 'card', amount: '5.00' }], [cash('1'), cash('1')]]) {
      await checkout(cashier, bill.id, { ...base, tenders }, 422);
    }
    const draft = await invoice('65.00', 'draft');
    await checkout(cashier, draft.id, { ...base, tenders: [cash('1')] }, 409);
    const partial = await checkout(cashier, bill.id, { ...base, tenders: [cash('30.00')] });
    assert.equal(partial.receipt.remaining_balance, '70.00');
    const split = await checkout(cashier, bill.id, { ...base, expectedBalance: '70.00', tenders: [
      cash('25.00'), { method: 'card', amount: '45.00', reference: `TERMINAL-${runId}` },
    ] });
    splitReceipt = split.receipt;
    assert.equal(splitReceipt.remaining_balance, '0.00');
    assert.equal(splitReceipt.payments.length, 2);
    const { rows: [result] } = await query(
      `SELECT count(*)::int AS entries, sum(j.amount) AS applied FROM finance_cashier_journal j
       JOIN payments p ON p.id = j.source_id WHERE p.receipt_id = $1 AND j.source_type = 'payment'`, [splitReceipt.id]
    );
    assert.deepEqual(result, { entries: 2, applied: '70.00' });
    const duplicateReferenceBill = await invoice('80.00');
    await checkout(cashier, duplicateReferenceBill.id, { ...base, expectedBalance: '80.00',
      tenders: [{ method: 'card', amount: '45.00', reference: `terminal-${runId}` }] }, 409);
  });

  test('manual unverified external payment reserves balance until Accounts verifies it', async () => {
    const bill = await invoice('30.00');
    const { payment } = await checkout(cashier, bill.id, {
      sessionId: session.id, pending: true, tenders: [{ method: 'bank_transfer', amount: '25.00', reference: `BANK-${runId}` }],
    });
    assert.equal(payment.status, 'pending');
    const before = await read(cashier, `/cashier/workspace/invoices/${bill.id}`);
    assert.equal(before.amount_paid, '0.00');
    assert.equal(before.pending_amount, '25.00');
    await checkout(cashier, bill.id, { sessionId: session.id, tenders: [cash('10')] }, 409);
    await write(cashier, `/cashier/workspace/sessions/${session.id}/close`, { key: randomUUID(), expectedCash: '1255.00', countedCash: '1255.00' }, 409);
    const input = { decision: 'confirmed', reason: 'Matched the bank statement.' };
    await write(cashier, `/cashier/workspace/pending/${payment.id}/decide`, input, 403);
    const verified = await write(accounts, `/cashier/workspace/pending/${payment.id}/decide`, input, 200);
    assert.equal(verified.status, 'confirmed');
    assert.equal((await write(accounts, `/cashier/workspace/pending/${payment.id}/decide`, input, 200)).receiptId, verified.receiptId);
    assert.equal((await read(cashier, `/cashier/workspace/receipts/${verified.receiptId}`)).remaining_balance, '5.00');
    assert.equal((await read(cashier, `/cashier/workspace/invoices/${bill.id}`)).pending_amount, '0.00');
  });

  test('direct POS rolls back failed checkout and deducts stock once, existing sale payment never deducts again', async () => {
    const { part, location } = await stock();
    const catalog = await read(pos, `/cashier/workspace/pos?q=${part.oem_number}`);
    assert.equal(catalog.parts[0].sku, part.sku);
    assert.equal(catalog.parts[0].available, '10.000');
    const sale = { locationId: location, items: [{ partId: part.id, quantity: 2 }] };
    const beforeCustomers = await query('SELECT count(*) FROM customers WHERE workshop_id = $1', [workshop]);
    const pay = { key: randomUUID(), sessionId: posSession.id, sale, tenders: [cash('160.00')] };
    await write(technician, '/cashier/workspace/pos/checkout', pay, 403);
    await write(pos, '/cashier/workspace/pos/checkout', { ...pay, sale: { ...sale, items: [{ ...sale.items[0], unitPrice: 1 }] } }, 422);
    await write(pos, '/cashier/workspace/pos/checkout', { ...pay, tenders: [cash('1.00')] }, 409);
    assert.deepEqual(await stockState(part.id, location), { tenant: '10.000', location: '10.000', movements: 0 });
    const direct = await write(pos, '/cashier/workspace/pos/checkout', pay);
    assert.equal(direct.receipt.snapshot.source, 'counter_sale');
    assert.equal(direct.receipt.snapshot.customer, 'Walk-in customer');
    assert.equal((await write(pos, '/cashier/workspace/pos/checkout', pay)).receipt.id, direct.receipt.id);
    assert.deepEqual(await stockState(part.id, location), { tenant: '8.000', location: '8.000', movements: 1 });
    const storeSale = { key: randomUUID(), customerName: 'Retail Synthetic', locationId: location, items: [{ partId: part.id, quantity: 1 }] };
    await write(storekeeper, '/inventory/counter-sales', { ...storeSale, items: [{ ...storeSale.items[0], unitPrice: 1 }] }, 403);
    const staged = await write(storekeeper, '/inventory/counter-sales', storeSale);
    assert.equal((await write(storekeeper, '/inventory/counter-sales', storeSale)).invoiceId, staged.invoiceId);
    const found = await read(cashier, `/cashier/workspace/invoices?q=${staged.saleNumber}`);
    assert.equal(found.items[0].reference, staged.invoiceNumber);
    const invoiceData = await read(cashier, `/cashier/workspace/invoices/${staged.invoiceId}`);
    assert.equal(invoiceData.lines[0].description, 'Synthetic brake pad');
    assert.deepEqual(await stockState(part.id, location), { tenant: '7.000', location: '7.000', movements: 2 });
    await checkout(cashier, staged.invoiceId, { sessionId: session.id, tenders: [cash('80.00')] });
    assert.deepEqual(await stockState(part.id, location), { tenant: '7.000', location: '7.000', movements: 2 });
    const { rows: [saleRow] } = await query('SELECT status FROM counter_sales WHERE id = $1', [staged.counterSaleId]);
    assert.equal(saleRow.status, 'paid');
    assert.deepEqual((await query('SELECT count(*) FROM customers WHERE workshop_id = $1', [workshop])).rows, beforeCustomers.rows);
  });

  test('only one cashier can sell the last part and the other business cannot retrieve its barcode', async () => {
    const catalog = await read(cashier, '/cashier/workspace/pos?barcode=9900000005000');
    const [filter] = catalog.parts;
    assert.equal(filter.sku, 'DEMO-OIL-5000');
    const external = await api(outsider, '/cashier/workspace/pos?barcode=9900000005000', { tenant: secondWorkshop });
    assert.equal(external.parts.length, 0);
    await query('UPDATE parts SET qty_on_hand = 1 WHERE id = $1', [filter.id]);
    await query('UPDATE part_location_stocks SET qty_on_hand = 1 WHERE part_id = $1 AND location_id = $2',
      [filter.id, catalog.locationId]);
    const attempts = await Promise.all([[cashier, session], [pos, posSession]].map(async ([employee, drawer]) => {
      const response = await fetch(`${base}/cashier/workspace/pos/checkout`, {
        method: 'POST', headers: getAuthHeaders(employee, { 'X-Workshop-Id': workshop }),
        body: JSON.stringify({ key: randomUUID(), sessionId: drawer.id,
          sale: { locationId: catalog.locationId, items: [{ partId: filter.id, quantity: 1, expectedUnitPrice: filter.selling_price }] },
          tenders: [cash('5000.00')] }),
      });
      return response.status;
    }));
    assert.deepEqual(attempts.sort(), [201, 422]);
    assert.deepEqual(await stockState(filter.id, catalog.locationId), { tenant: '0.000', location: '0.000', movements: 1 });
  });

  test('two cashiers cannot simultaneously overcollect against a single invoice', async () => {
    invoiceForRace = await invoice('100.00');
    const attempts = await Promise.all([[cashier, session], [pos, posSession]].map(async ([employee, drawer]) => {
      const response = await fetch(`${base}/cashier/workspace/invoices/${invoiceForRace.id}/checkout`, {
        method: 'POST', headers: getAuthHeaders(employee, { 'X-Workshop-Id': workshop }),
        body: JSON.stringify({ key: randomUUID(), sessionId: drawer.id, expectedBalance: '100.00', tenders: [cash('100.00')] }),
      });
      return response.status;
    }));
    assert.deepEqual(attempts.sort(), [201, 409]);
    const { rows: [saved] } = await query('SELECT amount_paid, (SELECT count(*)::int FROM payments p WHERE p.invoice_id = i.id) AS tenders FROM invoices i WHERE id = $1', [invoiceForRace.id]);
    assert.deepEqual(saved, { amount_paid: '100.00', tenders: 1 });
  });

  test('separates refund approval from execution, prevents replay and posts to receivables', async () => {
    const tender = splitReceipt.payments.find((item) => item.payment_method === 'cash');
    const reason = 'Customer reported a duplicate cash payment.';
    const payload = { key: randomUUID(), kind: 'refund', paymentId: tender.id, amount: '20.00', reference: 'CASE-R1', reason };
    await write(technician, '/cashier/workspace/requests', payload, 403);
    const request = await write(cashier, '/cashier/workspace/requests', payload);
    assert.equal((await write(cashier, '/cashier/workspace/requests', payload)).id, request.id);
    const decision = { decision: 'approved', reason: 'Checked the signed customer evidence.' };
    await write(cashier, `/approvals/${request.approvalId}/decide`, decision, 403);
    const own = await write(owner, '/cashier/workspace/requests', { ...payload, key: randomUUID(), amount: '5.00' });
    await write(owner, `/approvals/${own.approvalId}/decide`, decision, 403);
    await write(accounts, `/approvals/${own.approvalId}/decide`, { ...decision, decision: 'rejected' }, 200);
    await write(owner, '/approvals', { category: 'cash_out', referenceType: 'cashier_request', referenceId: request.id }, 403);
    await write(cashier, `/cashier/workspace/requests/${request.id}/execute`, { key: randomUUID(), sessionId: session.id }, 409);
    await write(accounts, `/approvals/${request.approvalId}/decide`, decision, 200);
    await write(accounts, `/approvals/${request.approvalId}/decide`, decision, 400);
    const execution = { key: randomUUID(), sessionId: session.id };
    const result = await write(cashier, `/cashier/workspace/requests/${request.id}/execute`, execution, 200);
    assert.equal((await write(cashier, `/cashier/workspace/requests/${request.id}/execute`, execution, 200)).id, result.id);
    assert.equal((await write(cashier, `/cashier/workspace/requests/${request.id}/execute`, { ...execution, key: randomUUID() }, 200)).id, result.id);
    assert.equal(result.status, 'completed');
    await write(cashier, '/cashier/workspace/requests', { ...payload, key: randomUUID(), amount: '6.00' }, 409);
    const entries = await read(accounts, '/cashier/workspace/journal');
    const [journal] = entries.items.filter((item) => item.source_id === result.id);
    assert.equal(journal.debit_account, '1100');
    assert.equal(journal.credit_account, '1011');
    assert.equal(journal.amount, '20.00');
    assert.equal((await read(cashier, `/cashier/workspace/receipts/${splitReceipt.id}`)).status, 'partially_corrected');
  });

  test('records approved cash-in and cash-out without treating them as invoice payments', async () => {
    for (const kind of ['cash_in','cash_out']) {
      const input = { key: randomUUID(), kind, amount: '50.00', reason: 'Move float from the controlled safe.', reference: kind };
      await write(storekeeper, '/cashier/workspace/requests', input, 403);
      const request = await write(cashier, '/cashier/workspace/requests', input);
      await write(accounts, `/approvals/${request.approvalId}/decide`, { decision: 'approved', reason: 'Checked the signed float voucher.' }, 200);
      const action = await write(cashier, `/cashier/workspace/requests/${request.id}/execute`, { key: randomUUID(), sessionId: session.id }, 200);
      const { rows: [journal] } = await query('SELECT * FROM finance_cashier_journal WHERE source_id = $1', [action.id]);
      assert.equal(journal.invoice_id, null);
      assert.equal(journal.debit_account, kind === 'cash_in' ? '1011' : '1010');
      assert.equal(journal.credit_account, kind === 'cash_in' ? '1010' : '1011');
    }
  });

  test('closes with a discrepancy, records review, and prevents posting into the closed drawer', async () => {
    const drawer = await read(cashier, `/cashier/workspace/sessions/${session.id}`);
    const expected = drawer.totals.expected_cash;
    const close = { key: randomUUID(), expectedCash: expected, countedCash: (Number(expected) - 5).toFixed(2) };
    await write(cashier, `/cashier/workspace/sessions/${session.id}/close`, { ...close, expectedCash: '1.00', reason: 'Manual count before checkout.' }, 409);
    await write(cashier, `/cashier/workspace/sessions/${session.id}/close`, close, 422);
    const summary = await write(cashier, `/cashier/workspace/sessions/${session.id}/close`, { ...close, reason: 'Drawer is short by one coin.' }, 200);
    const [closing] = summary.closings;
    assert.equal(closing.variance, '-5.00');
    assert.equal(closing.approval_status, 'pending');
    await checkout(cashier, invoiceForRace.id, { sessionId: session.id, tenders: [cash('1')] }, 409);
    await write(accounts, `/approvals/${closing.approval_id}/decide`, { decision: 'approved', reason: 'Count and shortfall were verified.' }, 200);
    const reviewed = await read(accounts, `/cashier/workspace/sessions/${session.id}`);
    assert.equal(reviewed.closings[0].approval_status, 'approved');
    assert.equal(reviewed.closings[0].decided_by_name, 'Omair Farooq');
    const { rows: [journal] } = await query('SELECT amount, debit_account, credit_account FROM finance_cashier_journal WHERE source_id = $1', [closing.id]);
    assert.deepEqual(journal, { amount: '5.00', debit_account: '5090', credit_account: '1011' });
    const history = await read(accounts, '/activity/audit-trail?department=DEP-ACC&action=CASHIER_SESSION_CLOSED');
    assert(history.items.some((entry) => entry.entityId === session.id && entry.actor.name === 'Zainab Bibi'));
  });

  test('receipt search, reprinting data and authorization respect tenant and cashier boundaries', async () => {
    const original = await read(cashier, `/cashier/workspace/receipts/${firstReceipt.id}`);
    const filtered = await read(accounts, `/cashier/workspace/receipts?reference=${firstReceipt.receipt_number}&cashier=Zainab&method=cash&status=confirmed`);
    assert.equal(filtered.items[0].id, original.id);
    assert.equal(filtered.items.length, 1);
    await api(pos, `/cashier/workspace/receipts/${firstReceipt.id}`, { status: 404 });
    await api(outsider, `/cashier/workspace/receipts/${firstReceipt.id}`, { tenant: secondWorkshop, status: 404 });
    await api(outsider, `/cashier/workspace/sessions/${session.id}`, { tenant: secondWorkshop, status: 404 });
    await api(outsider, `/cashier/workspace/invoices/${invoiceForRace.id}`, { tenant: secondWorkshop, status: 404 });
    await api(outsider, '/cashier/workspace/requests', { tenant: secondWorkshop, method: 'POST', data: {
      key: randomUUID(), kind: 'refund', reference: 'EXT', amount: '1', reason: 'Foreign tenant request.', paymentId: firstReceipt.payments[0].id,
    }, status: 404 });
    const isolated = await api(outsider, '/cashier/workspace/receipts', { tenant: secondWorkshop });
    assert.equal(isolated.items.length, 0);
    const previous = await query('SELECT name FROM workshops WHERE id = $1', [workshop]);
    try {
      await query("UPDATE workshops SET name = 'Renamed after posting' WHERE id = $1", [workshop]);
      const reprint = await read(cashier, `/cashier/workspace/receipts/${firstReceipt.id}`);
      assert.equal(reprint.snapshot.business, original.snapshot.business);
      assert.equal(reprint.payments.length, 1);
    } finally {
      await query('UPDATE workshops SET name = $1 WHERE id = $2', [previous.rows[0].name, workshop]);
    }
    await assert.rejects(query('UPDATE pos_checkout_receipts SET remaining_balance = 1 WHERE id = $1', [firstReceipt.id]), /immutable/);
    await assert.rejects(query('DELETE FROM payments WHERE id = $1', [firstReceipt.payments[0].id]), /immutable/);
    const drawer = await read(pos, `/cashier/workspace/sessions/${posSession.id}`);
    await write(pos, `/cashier/workspace/sessions/${posSession.id}/close`, {
      key: randomUUID(), expectedCash: drawer.totals.expected_cash, countedCash: drawer.totals.expected_cash,
    }, 200);
  });
});
