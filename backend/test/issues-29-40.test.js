import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import app from '../src/server.js';
import { query, closePool } from '../src/shared/db.js';
import { seedDemoAccounts } from '../src/db/seeds/development/seed_demo_accounts.js';
import { generateAuthToken } from './helpers/authHelper.js';

let server;
let baseUrl = '';
let directorToken = '';
const WS_ID = '00000000-0000-0000-0000-000000000001';

async function api(path, { method = 'GET', token, headers = {}, body } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      'x-workshop-id': WS_ID,
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, body: data };
}

test('Setup', async () => {
  await seedDemoAccounts();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  const dirRes = await query(
    `SELECT u.id, u.email, u.full_name FROM users u
     JOIN workshop_memberships m ON m.user_id = u.id
     LEFT JOIN roles r ON r.id = m.role_id
     WHERE m.workshop_id = $1 AND LOWER(COALESCE(r.code, m.role)) = 'director' LIMIT 1`,
    [WS_ID]
  );
  directorToken = await generateAuthToken({
    id: dirRes.rows[0].id,
    email: dirRes.rows[0].email,
    name: dirRes.rows[0].full_name,
    workshopId: WS_ID,
    role: 'director',
  });
});

test('Issue #29: Out-of-bounds work order and booking IDs return 404 without mutating records', async () => {
  const woPatch = await api('/api/work-orders/WO-9999', {
    method: 'PATCH',
    token: directorToken,
    body: { status: 'Delivered' },
  });
  assert.equal(woPatch.status, 404);

  const woGet = await api('/api/work-orders/WO-9999', { token: directorToken });
  assert.equal(woGet.status, 404);

  const bkPatch = await api('/api/bookings/BK-9999', {
    method: 'PATCH',
    token: directorToken,
    body: { status: 'Confirmed' },
  });
  assert.equal(bkPatch.status, 404);
});

test('Issue #31: PATCH /api/work-orders/:id enforces valid state machine transitions', async () => {
  const created = await api('/api/work-orders', {
    method: 'POST',
    token: directorToken,
    body: {
      customer: 'State Test Customer',
      phone: '+923001119999',
      vehicle: '2022 Toyota Yaris',
      plate: `ST-${Date.now().toString().slice(-4)}`,
      service: 'Engine Tune Up',
      amount: 5000,
    },
  });
  assert.equal(created.status, 201);

  const invalidJump = await api(`/api/work-orders/${created.body.dbId}`, {
    method: 'PATCH',
    token: directorToken,
    body: { status: 'Delivered' },
  });
  assert.equal(invalidJump.status, 422);

  const validStep = await api(`/api/work-orders/${created.body.dbId}`, {
    method: 'PATCH',
    token: directorToken,
    body: { status: 'Inspection' },
  });
  assert.equal(validStep.status, 200);
});

test('Issue #32: Payment endpoint requires idempotencyKey and deduplicates duplicate submissions', async () => {
  const invRes = await api('/api/invoices', {
    method: 'POST',
    token: directorToken,
    body: {
      customerName: 'Idemp Test Customer',
      amount: 10000,
      status: 'unpaid',
    },
  });
  assert.equal(invRes.status, 201);
  const invRef = invRes.body.reference;

  // Missing idempotency key must be rejected
  const noKey = await api(`/api/invoices/${invRef}/payments`, {
    method: 'POST',
    token: directorToken,
    body: { amount: 4000, method: 'cash' },
  });
  assert.equal(noKey.status, 422);

  // Duplicate submission with same Idempotency-Key must not double-credit
  const key = `test-idem-${Date.now()}`;
  const firstPay = await api(`/api/invoices/${invRef}/payments`, {
    method: 'POST',
    token: directorToken,
    headers: { 'Idempotency-Key': key },
    body: { amount: 4000, method: 'cash', idempotencyKey: key },
  });
  assert.equal(firstPay.status, 201);

  const secondPay = await api(`/api/invoices/${invRef}/payments`, {
    method: 'POST',
    token: directorToken,
    headers: { 'Idempotency-Key': key },
    body: { amount: 4000, method: 'cash', idempotencyKey: key },
  });
  assert.equal(secondPay.status, 200);
  assert.equal(secondPay.body.cached, true);

  const { rows } = await query(`SELECT amount_paid FROM invoices WHERE reference = $1`, [invRef]);
  assert.equal(Number(rows[0].amount_paid), 4000);
});

test('Issue #39: Workshop settings persist and reload from PostgreSQL', async () => {
  const saveRes = await api('/api/organization/settings', {
    method: 'PATCH',
    token: directorToken,
    body: {
      tab: 'Booking rules',
      values: { '0': '4 hours', '1': '14', '2': false },
    },
  });
  assert.equal(saveRes.status, 200, JSON.stringify(saveRes.body));

  const getRes = await api('/api/organization/settings', { token: directorToken });
  assert.equal(getRes.status, 200);
  assert.equal(getRes.body.settings['Booking rules']['0'], '4 hours');
  assert.equal(getRes.body.settings['Booking rules']['1'], '14');
});

test('Teardown', async () => {
  await new Promise((resolve) => server.close(resolve));
  await closePool();
});
