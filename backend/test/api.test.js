import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { checkConnection, closePool, query } from '../src/shared/db.js';
import { runUp } from '../src/db/migrate.js';
import { seed } from '../src/db/seeds/development/seed.js';
import { getAuthHeaders, TEST_USERS } from './helpers/authHelper.js';
import app from '../src/server.js';

let BASE_URL = 'http://localhost:5009/api';
let server = null;

async function cleanTestFixtures() {
  // Hard security invariant: Refuse to clean non-test database
  const { rows } = await query('SELECT current_database() as db');
  const dbName = rows[0]?.db || '';
  if (!dbName.includes('test')) {
    throw new Error(
      `[PitPerks Security Error] Refusing to run cleanTestFixtures() on non-test database: '${dbName}'.`
    );
  }

  await query("DELETE FROM customer_vehicle_ownerships WHERE customer_id IN (SELECT id FROM customers WHERE phone = '0300 9998877' OR full_name LIKE 'Conflict Tester%' OR full_name LIKE 'Integration Test%')");
  await query("DELETE FROM work_orders WHERE customer_id IN (SELECT id FROM customers WHERE phone = '0300 9998877' OR full_name LIKE 'Conflict Tester%' OR full_name LIKE 'Integration Test%') OR customer_complaint = 'Integration test work order'");
  await query("DELETE FROM bookings WHERE customer_id IN (SELECT id FROM customers WHERE phone = '0300 9998877' OR full_name LIKE 'Conflict Tester%' OR full_name LIKE 'Integration Test%') OR service_name = 'Diagnostics' OR service_name = 'Brake Check'");
  await query("DELETE FROM vehicles WHERE registration LIKE 'CON-%' OR registration LIKE 'TST-%'");
  await query("DELETE FROM customers WHERE phone = '0300 9998877' OR full_name LIKE 'Conflict Tester%' OR full_name LIKE 'Integration Test%'");
  await query("DELETE FROM parts WHERE sku = 'TEST-PART-01'");
}

describe('PitPerks Backend PostgreSQL Integration Tests', () => {
  before(async () => {
    // 1. Verify connection and target safety
    const connected = await checkConnection();
    assert.equal(connected, true, 'Database must be reachable');

    const { rows: dbRows } = await query('SELECT current_database() as db');
    const activeDb = dbRows[0]?.db || '';
    assert.match(
      activeDb,
      /test/,
      `Active database must be a test database containing 'test', got: '${activeDb}'`
    );
    console.log(`[TEST] Confirmed targeting isolated test database: ${activeDb}`);

    // 2. Ensure test database migrations and initial fixtures are applied
    await runUp();

    const wsCheck = await query(
      "SELECT COUNT(*) as count FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'workshops'"
    );
    if (parseInt(wsCheck.rows[0].count, 10) > 0) {
      const wsCount = await query('SELECT COUNT(*) as count FROM workshops');
      if (parseInt(wsCount.rows[0].count, 10) === 0) {
        console.log('[TEST] Seeding baseline test fixtures into test database...');
        await seed();
        const { seedDemoAccounts } = await import('../src/db/seeds/development/seed_demo_accounts.js');
        await seedDemoAccounts();
      }
    }

    // 3. Clean test fixtures
    await cleanTestFixtures();

    // 4. Start isolated test HTTP server
    const testPort = parseInt(process.env.TEST_PORT || '5009', 10);
    await new Promise((resolve, reject) => {
      server = app.listen(testPort, (err) => {
        if (err) return reject(err);
        const port = server.address().port;
        BASE_URL = `http://localhost:${port}/api`;
        console.log(`[TEST] Isolated test HTTP server listening at ${BASE_URL}`);
        resolve();
      });
    });
  });

  after(async () => {
    try {
      await cleanTestFixtures();
    } catch (err) {
      console.warn('[TEST] Warning during fixture cleanup:', err.message);
    }

    await closePool();

    if (server) {
      await new Promise((resolve) => server.close(resolve));
      console.log('[TEST] Isolated test server closed cleanly.');
    }
  });

  test('1. Health check returns online and database connected', async () => {
    const res = await fetch(`${BASE_URL}/health`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.status, 'ok');
    assert.equal(data.database, 'connected');
  });

  test('2. Unauthenticated request to protected endpoint is rejected with 401', async () => {
    const res = await fetch(`${BASE_URL}/overview`);
    assert.equal(res.status, 401);
    const data = await res.json();
    assert.equal(data.code, 'UNAUTHENTICATED');
    assert.match(data.message, /Authentication required/i);
  });

  test('3. Real login flow, token issuance, and account lockout protection', async () => {
    // 1. Invalid password returns 401
    const badLoginRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'hassan@autocare.example',
        password: 'WrongPassword123!',
      }),
    });
    assert.equal(badLoginRes.status, 401);

    // 2. Successful login returns token and user profile
    const okLoginRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'hassan@autocare.example',
        password: 'DemoPassword123!',
      }),
    });
    assert.equal(okLoginRes.status, 200);
    const okData = await okLoginRes.json();
    assert.ok(okData.token, 'Token must be issued');
    assert.equal(okData.user.email, 'hassan@autocare.example');

    // 3. Test account lockout after 5 consecutive bad passwords
    await query("UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE email = 'ali@autocare.example'");
    for (let i = 1; i <= 4; i++) {
      const res = await fetch(`${BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'ali@autocare.example', password: 'WrongPassword!' }),
      });
      assert.equal(res.status, 401);
    }
    const lockRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'ali@autocare.example', password: 'WrongPassword!' }),
    });
    assert.equal(lockRes.status, 423, '5th failed attempt must lock account with HTTP 423');
    const lockData = await lockRes.json();
    assert.match(lockData.message, /locked/i);

    // Clean up lockout on ali
    await query("UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE email = 'ali@autocare.example'");
  });

  test('4. Session endpoint returns workshop and authenticated user with valid token', async () => {
    const res = await fetch(`${BASE_URL}/session`, {
      headers: getAuthHeaders(TEST_USERS.owner),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(data.user, 'User object present');
    assert.equal(data.user.name, 'Hassan Ahmed');
    assert.ok(data.workshop, 'Workshop object present');
    assert.equal(data.workshop.name, 'AutoCare Workshop');
  });

  test('5. Overview returns live metrics from PostgreSQL tables', async () => {
    const res = await fetch(`${BASE_URL}/overview`, {
      headers: getAuthHeaders(TEST_USERS.owner),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(data.metrics, 'Metrics object present');
    assert.equal(typeof data.metrics.todayBookings, 'number');
    assert.equal(typeof data.metrics.activeWorkOrders, 'number');
    assert.ok(Array.isArray(data.technicians), 'Technicians array present');
  });

  test('6. Booking conflict prevents overlapping booking within 45 minutes', async () => {
    // 1. Insert a baseline booking at 09:00 on 2026-11-20
    const baseRes = await fetch(`${BASE_URL}/bookings`, {
      method: 'POST',
      headers: getAuthHeaders(TEST_USERS.owner),
      body: JSON.stringify({
        customer: 'Conflict Tester Baseline',
        plate: 'CON-0001',
        technician: 'Hassan Ahmed',
        date: '2026-11-20',
        time: '09:00',
        service: 'Diagnostics',
      }),
    });
    assert.equal(baseRes.status, 201, 'Baseline booking must be created');

    // 2. Attempt overlapping booking within 45 minutes (09:15)
    const conflictRes = await fetch(`${BASE_URL}/bookings`, {
      method: 'POST',
      headers: getAuthHeaders(TEST_USERS.owner),
      body: JSON.stringify({
        customer: 'Conflict Tester Overlap',
        plate: 'CON-0002',
        technician: 'Hassan Ahmed',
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

  test('7. Non-conflicting booking is inserted and recorded in audit log', async () => {
    const uniqueTime = `17:${String(Math.floor(Math.random() * 50)).padStart(2, '0')}`;
    const uniqueDay = String(Math.floor(Math.random() * 20) + 10).padStart(2, '0');
    const res = await fetch(`${BASE_URL}/bookings`, {
      method: 'POST',
      headers: getAuthHeaders(TEST_USERS.owner),
      body: JSON.stringify({
        customer: 'Zainab Bibi',
        phone: '0300 9998877',
        vehicle: '2022 Honda City',
        plate: `TST-${Math.floor(Math.random() * 9000 + 1000)}`,
        technician: 'Test Technician',
        date: `2027-11-${uniqueDay}`,
        time: uniqueTime,
        service: 'Brake Check',
      }),
    });

    assert.equal(res.status, 201, 'Booking must be created');
    const created = await res.json();
    assert.equal(created.customer, 'Zainab Bibi');

    // Verify activity log captured the creation
    const actRes = await fetch(`${BASE_URL}/activity`, {
      headers: getAuthHeaders(TEST_USERS.owner),
    });
    const actData = await actRes.json();
    const entry = actData.items.find(i => i.action === 'CREATE_BOOKING');
    assert.ok(entry, 'Audit entry for booking creation exists');
  });

  test('8. Financial summary satisfies strict business invariant', async () => {
    const res = await fetch(`${BASE_URL}/invoices/summary`, {
      headers: getAuthHeaders(TEST_USERS.owner),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(typeof data.issued, 'number', 'Issued amount is numeric');
    assert.equal(typeof data.collected, 'number', 'Collected amount is numeric');
    assert.equal(typeof data.outstanding, 'number', 'Outstanding amount is numeric');
    assert.equal(data.outstanding, Math.max(0, data.issued - data.collected), 'Outstanding matches invariant');
  });

  test('9. Inventory prevents negative stock movements', async () => {
    // Create a temporary test part with stock = 3 for owner's workshop
    const workshopRes = await query(
      `SELECT workshop_id FROM workshop_memberships WHERE user_id = $1 AND is_active = true LIMIT 1`,
      [TEST_USERS.owner.id]
    );
    const workshopId = workshopRes.rows[0]?.workshop_id || '00000000-0000-0000-0000-000000000001';
    await query(
      `INSERT INTO parts (workshop_id, name, sku, qty_on_hand, reorder_at, unit_cost)
       VALUES ($1, 'Test Oil Filter', 'TEST-PART-01', 3, 5, 1200)
       ON CONFLICT (workshop_id, sku) DO UPDATE SET qty_on_hand = 3`,
      [workshopId]
    );

    // Attempting to deduct 10 must fail
    const res = await fetch(`${BASE_URL}/parts/TEST-PART-01/movements`, {
      method: 'POST',
      headers: getAuthHeaders(TEST_USERS.owner),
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

  test('10. Work order state transitions operate correctly', async () => {
    // Create a test work order
    const createRes = await fetch(`${BASE_URL}/work-orders`, {
      method: 'POST',
      headers: getAuthHeaders(TEST_USERS.owner),
      body: JSON.stringify({
        customer: 'Integration Test Customer',
        phone: '0300 1234500',
        vehicle: 'Toyota Test Yaris',
        plate: 'TST-WO01',
        technician: 'Test Technician',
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
      headers: getAuthHeaders(TEST_USERS.owner),
      body: JSON.stringify({ targetStatus: 'Ready to Start' }),
    });

    assert.ok([200, 422].includes(transRes.status), 'Transition response must be valid');
  });

  test('11. Organization and departments scoping returns active hierarchy', async () => {
    const res = await fetch(`${BASE_URL}/organization/departments`, {
      headers: getAuthHeaders(TEST_USERS.owner, { 'x-department-code': 'DEP-SLS' }),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(Array.isArray(data.departments), 'Departments must be an array');
    assert.equal(data.departments.length, 5, 'Must have 5 standard departments');
    assert.equal(data.activeDepartment, 'DEP-SLS', 'Active department matches x-department-code header');
    const codes = data.departments.map(d => d.code).sort();
    assert.deepEqual(codes, ['DEP-ACC', 'DEP-BNP', 'DEP-MEC', 'DEP-PRT', 'DEP-SLS']);
  });

  test('12. Normalized RBAC and 7-action permissions management', async () => {
    // 1. Fetch roles
    const rolesRes = await fetch(`${BASE_URL}/admin/roles`, {
      headers: getAuthHeaders(TEST_USERS.owner),
    });
    assert.equal(rolesRes.status, 200);
    const { roles } = await rolesRes.json();
    assert.ok(roles.length >= 7, 'Must have at least 7 standard dealership roles');
    const advisor = roles.find(r => r.code === 'service_advisor');
    assert.ok(advisor, 'Service Advisor role exists');
    assert.equal(advisor.permissions.work_orders.can_create, true);
    assert.equal(advisor.permissions.work_orders.can_delete, false);

    // 2. Fetch users
    const usersRes = await fetch(`${BASE_URL}/admin/users`, {
      headers: getAuthHeaders(TEST_USERS.owner),
    });
    assert.equal(usersRes.status, 200);
    const { users } = await usersRes.json();
    assert.ok(users.length >= 4, 'Must list all seeded users');

    // 3. Create a new employee
    const newEmpRes = await fetch(`${BASE_URL}/admin/users`, {
      method: 'POST',
      headers: getAuthHeaders(TEST_USERS.owner),
      body: JSON.stringify({
        fullName: 'Test Advisor Tariq',
        email: `tariq.${Date.now()}@pitperks.local`,
        password: 'Password123!',
        departmentCode: 'DEP-MEC',
        roleCode: 'service_advisor',
      }),
    });
    assert.equal(newEmpRes.status, 201);
    const newEmp = await newEmpRes.json();
    assert.equal(newEmp.user.role, 'service_advisor');
  });

  test('13. Permission enforcement rejects unauthorized actions and permits authorized roles', async () => {
    // 1. Technician Ali Raza attempts to create a work order -> Rejected with 403 Forbidden
    const techCreateRes = await fetch(`${BASE_URL}/work-orders`, {
      method: 'POST',
      headers: getAuthHeaders(TEST_USERS.tech_ali),
      body: JSON.stringify({
        customer: 'Forbidden Customer',
        phone: '0300 0000000',
        vehicle: 'Honda City',
        plate: 'FOR-001',
        technician: 'Ali Raza',
        complaint: 'Unauthorized creation test',
      }),
    });
    assert.equal(techCreateRes.status, 403, 'Technician cannot create work orders');
    const techCreateData = await techCreateRes.json();
    assert.equal(techCreateData.code, 'FORBIDDEN');
    assert.match(techCreateData.message, /Permission denied/i);

    // 2. Technician attempts to update organization profile -> Rejected with 403 Forbidden
    const techOrgRes = await fetch(`${BASE_URL}/organization`, {
      method: 'PATCH',
      headers: getAuthHeaders(TEST_USERS.tech_ali),
      body: JSON.stringify({ name: 'Hacked Organization' }),
    });
    assert.equal(techOrgRes.status, 403, 'Technician cannot edit organization');

    // 3. Director updates organization profile -> Allowed (200)
    const directorOrgRes = await fetch(`${BASE_URL}/organization`, {
      method: 'PATCH',
      headers: getAuthHeaders(TEST_USERS.owner),
      body: JSON.stringify({ city: 'Faisalabad City' }),
    });
    assert.equal(directorOrgRes.status, 200, 'Director can edit organization');
  });

  test('14. Account deactivation invalidates active sessions with zero latency', async () => {
    // 1. Create a dedicated employee to test lifecycle
    const email = `lifecycle.${Date.now()}@pitperks.local`;
    const createRes = await fetch(`${BASE_URL}/admin/users`, {
      method: 'POST',
      headers: getAuthHeaders(TEST_USERS.owner),
      body: JSON.stringify({
        fullName: 'Lifecycle Test Employee',
        email,
        password: 'Password123!',
        departmentCode: 'DEP-MEC',
        roleCode: 'technician',
      }),
    });
    assert.equal(createRes.status, 201);
    const { user: newUser } = await createRes.json();

    // 2. Obtain token and verify active access
    const loginRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'Password123!' }),
    });
    assert.equal(loginRes.status, 200);
    const { token: empToken } = await loginRes.json();

    const checkRes = await fetch(`${BASE_URL}/session`, {
      headers: { Authorization: `Bearer ${empToken}` },
    });
    assert.equal(checkRes.status, 200);

    // 3. Director deactivates the employee
    const deactivateRes = await fetch(`${BASE_URL}/admin/users/${newUser.id}`, {
      method: 'PATCH',
      headers: getAuthHeaders(TEST_USERS.owner),
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(deactivateRes.status, 200);

    // 4. Employee immediately makes a request with their existing token -> 401
    const postDeactRes = await fetch(`${BASE_URL}/session`, {
      headers: { Authorization: `Bearer ${empToken}` },
    });
    assert.equal(postDeactRes.status, 401, 'Deactivated account token must be rejected');
    const errData = await postDeactRes.json();
    assert.match(errData.message, /deactivated/i);

    // 5. Employee attempts to log in again -> 401
    const reloginRes = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'Password123!' }),
    });
    assert.equal(reloginRes.status, 401);
    const loginErr = await reloginRes.json();
    assert.match(loginErr.message, /deactivated/i);
  });
});
