import test from 'node:test';
import assert from 'node:assert/strict';
import { query, closePool, checkConnection } from '../src/shared/db.js';
import { generateAuthToken, getAuthHeaders, TEST_USERS } from './helpers/authHelper.js';
import app from '../src/server.js';

let server = null;
let BASE_URL = '';

const ADVISOR_USER = {
  id: '00000000-0000-0000-0000-000000000014',
  email: 'hamza@autocare.example',
  fullName: 'Hamza Malik',
};

test('PHASE 3 — TASK F.1: Mechanical Workshop Intake, Job Cards & Service History', async (t) => {
  server = await new Promise((resolve, reject) => {
    const s = app.listen(0, (err) => {
      if (err) return reject(err);
      const port = s.address().port;
      BASE_URL = `http://localhost:${port}`;
      resolve(s);
    });
  });

  t.after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    // Clean up created test work orders, vehicles, and customers
    await query(`DELETE FROM work_order_status_history WHERE work_order_id IN (SELECT id FROM work_orders WHERE job_reference LIKE 'PP-MEC-2026-%' AND service_summary LIKE 'F1-TEST-%')`);
    await query(`DELETE FROM work_orders WHERE job_reference LIKE 'PP-MEC-2026-%' AND service_summary LIKE 'F1-TEST-%'`);
    await query(`DELETE FROM customer_vehicle_ownerships WHERE vehicle_id IN (SELECT id FROM vehicles WHERE registration LIKE 'F1-%')`);
    await query(`DELETE FROM vehicle_mileage_events WHERE vehicle_id IN (SELECT id FROM vehicles WHERE registration LIKE 'F1-%')`);
    await query(`DELETE FROM vehicles WHERE registration LIKE 'F1-%'`);
    await query(`DELETE FROM customers WHERE full_name LIKE 'F1 Test Customer%'`);
    await closePool();
  });

  const authHeaders = getAuthHeaders(ADVISOR_USER);

  await t.test('1. [REQ-MEC-01] Vehicle profile supports engine_number, VIN, make, model, year', async () => {
    const res = await fetch(`${BASE_URL}/api/vehicles`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        make: 'Toyota',
        model: 'Corolla Altis Grande',
        year: 2023,
        plate: 'F1-MEC-01',
        mileage: 32000,
        vin: 'JT1F1MEC01VIN9999',
        engineNumber: '2ZR-FE-987654',
      }),
    });

    assert.equal(res.status, 201, 'Vehicle creation must succeed with 201');
    const data = await res.json();
    assert.ok(data.id, 'Must return created vehicle ID');
    assert.equal(data.plate, 'F1-MEC-01');
    assert.equal(data.engineNumber, '2ZR-FE-987654');
    assert.equal(data.vin, 'JT1F1MEC01VIN9999');

    // Verify persisted directly in database
    const { rows } = await query(
      `SELECT registration, vin, engine_number, current_mileage_km FROM vehicles WHERE id = $1`,
      [data.id]
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0].engine_number, '2ZR-FE-987654');
    assert.equal(rows[0].vin, 'JT1F1MEC01VIN9999');
    assert.equal(rows[0].current_mileage_km, 32000);
  });

  await t.test('2. [REQ-MEC-02] Real vehicle service history endpoint returns empty history for new vehicle', async () => {
    const res = await fetch(`${BASE_URL}/api/vehicles/F1-MEC-01/history`, {
      headers: authHeaders,
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.total, 0, 'New vehicle must have 0 history items');
    assert.ok(Array.isArray(data.history), 'history must be an array');
    assert.equal(data.history.length, 0);
    assert.equal(data.vehicle.plate, 'F1-MEC-01');
    assert.equal(data.vehicle.engineNumber, '2ZR-FE-987654');
  });

  await t.test('3. [REQ-MEC-04] Mechanical Job Card creates unique sequence PP-MEC-YYYY-XXXX', async () => {
    const intakeRes = await fetch(`${BASE_URL}/api/work-orders`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        customer: 'F1 Test Customer One',
        phone: '03009988771',
        vehicle: 'Toyota Corolla Altis Grande',
        plate: 'F1-MEC-01',
        vin: 'JT1F1MEC01VIN9999',
        engineNumber: '2ZR-FE-987654',
        service: 'F1-TEST-10k Service',
        technician: 'Ali Raza',
        priority: 'Normal',
        odometer: 35000,
        fuelLevel: '3/4',
        customerComplaint: 'Squeaking brake rotors and steering vibration above 80 km/h',
        notes: 'Customer waiting at customer lounge',
      }),
    });

    assert.equal(intakeRes.status, 201, 'Work order creation must succeed with 201');
    const jobCard = await intakeRes.json();

    // Verify sequence reference format: PP-MEC-YYYY-XXXX
    assert.match(jobCard.jobReference, /^PP-MEC-2026-\d{4}$/, 'Must follow [ORG]-MEC-YYYY-XXXX numbering');
    assert.equal(jobCard.id, jobCard.jobReference, 'id must equal jobReference');
    assert.equal(jobCard.plate, 'F1-MEC-01');
    assert.equal(jobCard.odometer, 35000);
    assert.equal(jobCard.fuelLevel, '3/4');
    assert.equal(jobCard.customerComplaint, 'Squeaking brake rotors and steering vibration above 80 km/h');

    // Verify odometer update and mileage events
    const { rows: vRows } = await query(
      `SELECT current_mileage_km FROM vehicles WHERE registration = 'F1-MEC-01'`
    );
    assert.equal(vRows[0].current_mileage_km, 35000, 'Vehicle mileage must be updated to intake odometer');

    const { rows: mileageRows } = await query(
      `SELECT mileage_km FROM vehicle_mileage_events WHERE vehicle_id = $1 ORDER BY recorded_at DESC LIMIT 1`,
      [jobCard.vehicleId]
    );
    assert.equal(mileageRows.length, 1);
    assert.equal(mileageRows[0].mileage_km, 35000);
  });

  await t.test('4. [REQ-MEC-02] Real vehicle service history now contains recorded job card and details', async () => {
    const res = await fetch(`${BASE_URL}/api/vehicles/F1-MEC-01/history`, {
      headers: authHeaders,
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.total, 1, 'Vehicle must now have 1 recorded job card in service history');
    assert.equal(data.history.length, 1);
    const record = data.history[0];
    assert.match(record.jobReference, /^PP-MEC-2026-\d{4}$/);
    assert.equal(record.serviceSummary, 'F1-TEST-10k Service');
    assert.equal(record.customerComplaint, 'Squeaking brake rotors and steering vibration above 80 km/h');
    assert.equal(record.odometer, 35000);
    assert.equal(record.fuelLevel, '3/4');
    assert.equal(record.technician, 'Ali Raza');
  });

  await t.test('5. [REQ-MEC-03] Rapid indexed search by registration plate or customer phone', async () => {
    // Search by plate
    const plateSearchRes = await fetch(`${BASE_URL}/api/vehicles/search?q=F1-MEC`, {
      headers: authHeaders,
    });
    assert.equal(plateSearchRes.status, 200);
    const plateData = await plateSearchRes.json();
    assert.ok(plateData.items.length >= 1, 'Should find vehicle by partial plate');
    const foundPlate = plateData.items.find((i) => i.plate === 'F1-MEC-01');
    assert.ok(foundPlate, 'Must contain F1-MEC-01');
    assert.equal(foundPlate.engineNumber, '2ZR-FE-987654');
    assert.equal(foundPlate.customerPhone, '03009988771');

    // Search by phone
    const phoneSearchRes = await fetch(`${BASE_URL}/api/vehicles/search?q=03009988771`, {
      headers: authHeaders,
    });
    assert.equal(phoneSearchRes.status, 200);
    const phoneData = await phoneSearchRes.json();
    assert.ok(phoneData.items.length >= 1, 'Should find vehicle by customer phone');
    assert.equal(phoneData.items[0].plate, 'F1-MEC-01');
  });

  await t.test('6. Non-duplication: Second intake for same vehicle reuses records and increments visit count', async () => {
    // Customer visits before
    const { rows: custBefore } = await query(
      `SELECT id, total_visits FROM customers WHERE phone = '03009988771'`
    );
    const initialVisits = custBefore[0].total_visits;

    // Vehicles count before
    const { rows: vCountBefore } = await query(
      `SELECT count(*) as c FROM vehicles WHERE registration = 'F1-MEC-01'`
    );
    assert.equal(parseInt(vCountBefore[0].c, 10), 1);

    // Second check-in
    const secondIntake = await fetch(`${BASE_URL}/api/work-orders`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        customer: 'F1 Test Customer One',
        phone: '03009988771',
        vehicle: 'Toyota Corolla Altis Grande',
        plate: 'F1-MEC-01',
        service: 'F1-TEST-Oil Change',
        technician: 'Usman Shah',
        priority: 'Urgent',
        odometer: 38000,
        fuelLevel: '1/2',
        customerComplaint: 'Engine oil service indicator illuminated',
      }),
    });

    assert.equal(secondIntake.status, 201);
    const secondJob = await secondIntake.json();
    assert.match(secondJob.jobReference, /^PP-MEC-2026-\d{4}$/);

    // Ensure vehicle record was NOT duplicated
    const { rows: vCountAfter } = await query(
      `SELECT count(*) as c FROM vehicles WHERE registration = 'F1-MEC-01'`
    );
    assert.equal(parseInt(vCountAfter[0].c, 10), 1, 'Vehicles table must not have duplicate rows for same registration plate');

    // Ensure customer record was NOT duplicated and visits counter incremented
    const { rows: custAfter } = await query(
      `SELECT count(*) as c, total_visits FROM customers WHERE phone = '03009988771' GROUP BY total_visits`
    );
    assert.equal(custAfter.length, 1, 'Customers table must not have duplicate rows for same phone');
    assert.equal(custAfter[0].total_visits, initialVisits + 1, 'Customer total_visits must be incremented by 1');
  });
});
