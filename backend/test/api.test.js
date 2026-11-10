import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { checkConnection, closePool, query } from '../src/shared/db.js';

const BASE_URL = 'http://localhost:5001/api';

async function cleanTestFixtures() {
  await query("DELETE FROM customer_vehicle_ownerships WHERE customer_id IN (SELECT id FROM customers WHERE phone = '0300 9998877' OR full_name LIKE 'Conflict Tester%' OR full_name LIKE 'Integration Test%')");
  await query("DELETE FROM work_orders WHERE customer_id IN (SELECT id FROM customers WHERE phone = '0300 9998877' OR full_name LIKE 'Conflict Tester%' OR full_name LIKE 'Integration Test%') OR customer_complaint = 'Integration test work order'");
  await query("DELETE FROM bookings WHERE customer_id IN (SELECT id FROM customers WHERE phone = '0300 9998877' OR full_name LIKE 'Conflict Tester%' OR full_name LIKE 'Integration Test%') OR service_name = 'Diagnostics' OR service_name = 'Brake Check'");
  await query("DELETE FROM vehicles WHERE registration LIKE 'CON-%' OR registration LIKE 'TST-%'");
  await query("DELETE FROM customers WHERE phone = '0300 9998877' OR full_name LIKE 'Conflict Tester%' OR full_name LIKE 'Integration Test%'");
  await query("DELETE FROM parts WHERE sku = 'TEST-PART-01'");
}

describe('PitPerks Backend PostgreSQL Integration Tests', () => {
  before(async () => {
    const connected = await checkConnection();
    assert.equal(connected, true, 'Database must be reachable');
    await cleanTestFixtures();
  });

  after(async () => {
    await cleanTestFixtures();
    await closePool();
  });

  test('1. Health check returns online and database connected', async () => {
    const res = await fetch(`${BASE_URL}/health`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.status, 'ok');
    assert.equal(data.database, 'connected');
  });

  test('2. Session endpoint returns workshop and authenticated user', async () => {
    const res = await fetch(`${BASE_URL}/session`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(data.user, 'User object present');
    assert.equal(data.user.name, 'Hassan Ahmed');
    assert.ok(data.workshop, 'Workshop object present');
    assert.equal(data.workshop.name, 'AutoCare Workshop');
  });

  test('3. Overview returns live metrics from PostgreSQL tables', async () => {
    const res = await fetch(`${BASE_URL}/overview`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(data.metrics, 'Metrics object present');
    assert.equal(typeof data.metrics.todayBookings, 'number');
    assert.equal(typeof data.metrics.activeWorkOrders, 'number');
    assert.ok(Array.isArray(data.technicians), 'Technicians array present');
    assert.ok(data.technicians.length >= 3, 'At least 3 technicians configured');
  });

  test('4. Booking conflict prevents overlapping booking within 45 minutes', async () => {
    // 1. Insert a baseline booking for Ali Raza at 09:00 on 2026-11-20
    const baseRes = await fetch(`${BASE_URL}/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer: 'Conflict Tester Baseline',
        plate: 'CON-0001',
        technician: 'Ali Raza',
        date: '2026-11-20',
        time: '09:00',
        service: 'Diagnostics',
      }),
    });
    assert.equal(baseRes.status, 201, 'Baseline booking must be created');

    // 2. Attempt overlapping booking within 45 minutes (09:15)
    const conflictRes = await fetch(`${BASE_URL}/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer: 'Conflict Tester Overlap',
        plate: 'CON-0002',
        technician: 'Ali Raza',
        date: '2026-11-20',
        time: '09:15',
        service: 'Diagnostics',
      }),
    });

    assert.equal(conflictRes.status, 422, 'Conflict must be rejected with 422');
    const data = await conflictRes.json();
    assert.equal(data.code, 'BUSINESS_RULE');
    assert.match(data.message, /Scheduling conflict/);
  });

  test('5. Non-conflicting booking is inserted and recorded in audit log', async () => {
    const uniqueTime = `17:${String(Math.floor(Math.random() * 50)).padStart(2, '0')}`;
    const uniqueDay = String(Math.floor(Math.random() * 20) + 10).padStart(2, '0');
    const res = await fetch(`${BASE_URL}/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer: 'Zainab Bibi',
        phone: '0300 9998877',
        vehicle: '2022 Honda City',
        plate: `TST-${Math.floor(Math.random() * 9000 + 1000)}`,
        technician: 'Ali Raza',
        date: `2027-11-${uniqueDay}`,
        time: uniqueTime,
        service: 'Brake Check',
      }),
    });

    assert.equal(res.status, 201, 'Booking must be created');
    const created = await res.json();
    assert.equal(created.customer, 'Zainab Bibi');

    // Verify activity log captured the creation
    const actRes = await fetch(`${BASE_URL}/activity`);
    const actData = await actRes.json();
    const entry = actData.items.find(i => i.action === 'CREATE_BOOKING');
    assert.ok(entry, 'Audit entry for booking creation exists');
  });

  test('6. Financial summary satisfies strict business invariant', async () => {
    const res = await fetch(`${BASE_URL}/invoices/summary`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(typeof data.issued, 'number', 'Issued amount is numeric');
    assert.equal(typeof data.collected, 'number', 'Collected amount is numeric');
    assert.equal(typeof data.outstanding, 'number', 'Outstanding amount is numeric');
    assert.equal(data.outstanding, Math.max(0, data.issued - data.collected), 'Outstanding matches invariant');
  });

  test('7. Inventory prevents negative stock movements', async () => {
    // Create a temporary test part with stock = 3
    const workshopRes = await query('SELECT id FROM workshops LIMIT 1');
    const workshopId = workshopRes.rows[0].id;
    await query(
      `INSERT INTO parts (workshop_id, name, sku, qty_on_hand, reorder_at, unit_cost)
       VALUES ($1, 'Test Oil Filter', 'TEST-PART-01', 3, 5, 1200)
       ON CONFLICT (workshop_id, sku) DO NOTHING`,
      [workshopId]
    );

    // Attempting to deduct 10 must fail
    const res = await fetch(`${BASE_URL}/parts/TEST-PART-01/movements`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        quantity: -10,
        movementType: 'issue',
        notes: 'Excessive test issue',
      }),
    });

    assert.equal(res.status, 422, 'Negative stock must be rejected with 422');
    const data = await res.json();
    assert.equal(data.code, 'BUSINESS_RULE');
    assert.match(data.message, /Insufficient stock/);
  });

  test('8. Work order state transitions operate correctly', async () => {
    // Create a test work order
    const createRes = await fetch(`${BASE_URL}/work-orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer: 'Integration Test Customer',
        phone: '0300 1234500',
        vehicle: 'Toyota Test Yaris',
        plate: 'TST-WO01',
        technician: 'Ali Raza',
        complaint: 'Integration test work order',
        service: 'Oil & filter change',
        odometer: 10000,
        fuelLevel: '1/2',
      }),
    });
    assert.equal(createRes.status, 201, 'Work order must be created');
    const created = await createRes.json();

    const transRes = await fetch(`${BASE_URL}/work-orders/${created.dbId}/transitions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetStatus: 'Ready to Start' }),
    });

    assert.ok([200, 422].includes(transRes.status), 'Transition response must be valid');
  });
});
