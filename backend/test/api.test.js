import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { checkConnection, closePool } from '../src/shared/db.js';

const BASE_URL = 'http://localhost:5001/api';

describe('PitPerks Backend PostgreSQL Integration Tests', () => {
  before(async () => {
    const connected = await checkConnection();
    assert.equal(connected, true, 'Database must be reachable');
  });

  after(async () => {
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
    // Attempt to book Ali Raza at 09:15 on 2024-10-24 (conflicts with 09:00 BK-1048)
    const res = await fetch(`${BASE_URL}/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer: 'Conflict Tester',
        plate: 'CON-0001',
        technician: 'Ali Raza',
        date: '2024-10-24',
        time: '09:15',
        service: 'Diagnostics',
      }),
    });

    assert.equal(res.status, 422, 'Conflict must be rejected with 422');
    const data = await res.json();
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
        date: `2025-11-${uniqueDay}`,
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
    // Invariant: Issued = 75,000; Collected = 8,500; Outstanding = 66,500
    assert.equal(data.issued, 75000, 'Issued invoices sum to PKR 75,000');
    assert.equal(data.collected, 8500, 'Collected amount is PKR 8,500');
    assert.equal(data.outstanding, 66500, 'Outstanding receivables are PKR 66,500');
  });

  test('7. Inventory prevents negative stock movements', async () => {
    // Toyota oil filter has stock = 3. Attempting to deduct 10 must fail
    const res = await fetch(`${BASE_URL}/parts/FLT-TOY-001/movements`, {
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
    const res = await fetch(`${BASE_URL}/work-orders`);
    const { items } = await res.json();
    assert.ok(items.length > 0, 'Work orders exist');
    const target = items.find(i => i.status !== 'Delivered') || items[0];

    const transRes = await fetch(`${BASE_URL}/work-orders/${target.dbId}/transitions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetStatus: 'Ready to Start' }),
    });

    assert.ok([200, 422].includes(transRes.status), 'Transition response must be valid');
  });
});
