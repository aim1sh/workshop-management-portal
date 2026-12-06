import test from 'node:test';
import assert from 'node:assert/strict';
import { query, closePool } from '../src/shared/db.js';
import { seedDemoAccounts } from '../src/db/seeds/development/seed_demo_accounts.js';
import { generateAuthToken } from './helpers/authHelper.js';
import app from '../src/server.js';

const TENANT_1_WS = '00000000-0000-0000-0000-000000000001';
const TENANT_2_WS = '00000000-0000-0000-0000-000000000002';

test('Phases 3-5: Dealer Modules, ERP Finance & GL, Insurance Claims & Platform Analytics', async (t) => {
  let server = null;
  let BASE_URL = '';

  server = await new Promise((resolve, reject) => {
    const s = app.listen(0, (err) => {
      if (err) return reject(err);
      BASE_URL = `http://localhost:${s.address().port}/api`;
      resolve(s);
    });
  });

  t.after(async () => {
    if (server) {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    }
    await closePool();
  });

  await seedDemoAccounts();

  const { rows: saRows } = await query(`SELECT id, email, full_name FROM users WHERE is_platform_admin = TRUE LIMIT 1`);
  const superAdminToken = generateAuthToken(saRows[0]);

  const { rows: t1DirRows } = await query(
    `SELECT u.id, u.email, u.full_name FROM users u
     JOIN workshop_memberships m ON m.user_id = u.id
     JOIN roles r ON r.id = m.role_id
     WHERE m.workshop_id = $1 AND r.code = 'director' LIMIT 1`,
    [TENANT_1_WS]
  );
  const t1DirectorToken = generateAuthToken(t1DirRows[0]);

  const { rows: t2DirRows } = await query(
    `SELECT u.id, u.email, u.full_name FROM users u
     JOIN workshop_memberships m ON m.user_id = u.id
     JOIN roles r ON r.id = m.role_id
     WHERE m.workshop_id = $1 AND r.code = 'director' LIMIT 1`,
    [TENANT_2_WS]
  );
  const t2DirectorToken = generateAuthToken(t2DirRows[0]);

  await t.test('1. Phase 3 Dealer modules are enabled for PP-01 (ERP) and blocked for PP-02 (Workshop)', async () => {
    const t2Blocked = await fetch(`${BASE_URL}/sales/leads`, {
      headers: { Authorization: `Bearer ${t2DirectorToken}`, 'x-workshop-id': TENANT_2_WS },
    });
    assert.equal(t2Blocked.status, 403);
    assert.equal((await t2Blocked.json()).code, 'MODULE_DISABLED');

    // Create lead, showroom vehicle, booking, and delivery on PP-01
    const leadRes = await fetch(`${BASE_URL}/sales/leads`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${t1DirectorToken}`, 'x-workshop-id': TENANT_1_WS, 'Content-Type': 'application/json' },
      body: JSON.stringify({ leadName: 'Zainab Tariq', phone: '0301-9988776', interestedModel: 'Jetour Dashing' }),
    });
    assert.equal(leadRes.status, 201);

    const vin = `VIN-${Date.now().toString().slice(-6)}`;
    const stockRes = await fetch(`${BASE_URL}/sales/stock`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${t1DirectorToken}`, 'x-workshop-id': TENANT_1_WS, 'Content-Type': 'application/json' },
      body: JSON.stringify({ make: 'Jetour', model: 'Dashing', year: 2026, vin, askingPrice: 8500000 }),
    });
    assert.equal(stockRes.status, 201);
    const stockItem = await stockRes.json();

    const { rows: custRows } = await query(`SELECT id FROM customers WHERE workshop_id = $1 LIMIT 1`, [TENANT_1_WS]);
    const custId = custRows[0].id;

    const bkRes = await fetch(`${BASE_URL}/sales/bookings`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${t1DirectorToken}`, 'x-workshop-id': TENANT_1_WS, 'Content-Type': 'application/json' },
      body: JSON.stringify({ customerId: custId, showroomVehicleId: stockItem.id, totalPrice: 8500000, advancePaid: 1500000 }),
    });
    assert.equal(bkRes.status, 201);
    const bk = await bkRes.json();

    const delRes = await fetch(`${BASE_URL}/sales/deliveries`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${t1DirectorToken}`, 'x-workshop-id': TENANT_1_WS, 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookingId: bk.id, odometerAtDelivery: 18 }),
    });
    assert.equal(delRes.status, 201);

    const repRes = await fetch(`${BASE_URL}/sales/reports`, {
      headers: { Authorization: `Bearer ${t1DirectorToken}`, 'x-workshop-id': TENANT_1_WS },
    });
    assert.equal(repRes.status, 200);
    const rep = await repRes.json();
    assert.ok(rep.deliveries.total >= 1);
  });

  await t.test('2. Phase 4 ERP Finance: Chart of Accounts, balanced Journal Entry & Profit & Loss', async () => {
    const accRes = await fetch(`${BASE_URL}/accounting/accounts`, {
      headers: { Authorization: `Bearer ${t1DirectorToken}`, 'x-workshop-id': TENANT_1_WS },
    });
    assert.equal(accRes.status, 200);
    const accData = await accRes.json();
    assert.ok(accData.items.length >= 13);

    const cashAcc = accData.items.find((a) => a.code === '1000');
    const revAcc = accData.items.find((a) => a.code === '4000');

    // Unbalanced journal rejected
    const badJe = await fetch(`${BASE_URL}/accounting/journals`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${t1DirectorToken}`, 'x-workshop-id': TENANT_1_WS, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        description: 'Unbalanced',
        lines: [
          { accountId: cashAcc.id, debit: 5000, credit: 0 },
          { accountId: revAcc.id, debit: 0, credit: 4000 },
        ],
      }),
    });
    assert.equal(badJe.status, 422);

    // Balanced journal accepted
    const goodJe = await fetch(`${BASE_URL}/accounting/journals`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${t1DirectorToken}`, 'x-workshop-id': TENANT_1_WS, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        description: 'Service receipt',
        lines: [
          { accountId: cashAcc.id, debit: 5000, credit: 0 },
          { accountId: revAcc.id, debit: 0, credit: 5000 },
        ],
      }),
    });
    assert.equal(goodJe.status, 201);

    const pnlRes = await fetch(`${BASE_URL}/accounting/profit-loss`, {
      headers: { Authorization: `Bearer ${t1DirectorToken}`, 'x-workshop-id': TENANT_1_WS },
    });
    assert.equal(pnlRes.status, 200);
    const pnl = await pnlRes.json();
    assert.ok(typeof pnl.netProfit === 'number');
  });

  await t.test('3. Phase 5 Insurance Claims & Platform Usage Analytics', async () => {
    const compRes = await fetch(`${BASE_URL}/insurance/companies`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${t1DirectorToken}`, 'x-workshop-id': TENANT_1_WS, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: `EFU General ${Date.now().toString().slice(-4)}`, panelCode: 'EFU-01' }),
    });
    assert.equal(compRes.status, 201);
    const comp = await compRes.json();

    const { rows: custRows } = await query(`SELECT id FROM customers WHERE workshop_id = $1 LIMIT 1`, [TENANT_1_WS]);
    const clRes = await fetch(`${BASE_URL}/insurance/claims`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${t1DirectorToken}`, 'x-workshop-id': TENANT_1_WS, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        insuranceCompanyId: comp.id,
        customerId: custRows[0].id,
        totalEstimate: 120000,
        insurerPayable: 100000,
        customerDeductible: 20000,
      }),
    });
    assert.equal(clRes.status, 201);

    const anRes = await fetch(`${BASE_URL}/platform/analytics`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    assert.equal(anRes.status, 200);
    const anData = await anRes.json();
    assert.ok(anData.items.length >= 2);
  });
});
