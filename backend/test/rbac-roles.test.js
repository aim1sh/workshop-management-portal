import test from 'node:test';
import assert from 'node:assert/strict';
import { query, closePool } from '../src/shared/db.js';
import { seedDemoAccounts } from '../src/db/seeds/development/seed_demo_accounts.js';
import { generateAuthToken } from './helpers/authHelper.js';
import app from '../src/server.js';

let server = null;
let BASE_URL = '';

const TENANT_1_WS = '00000000-0000-0000-0000-000000000001';
const TENANT_1_DL = '00000000-0000-0000-0000-000000000001';

const TENANT_2_WS = '00000000-0000-0000-0000-000000000002';
const TENANT_2_DL = '00000000-0000-0000-0000-000000000002';

test('PitPerks Full RBAC & Multi-Tenant Role Isolation Suite', async (t) => {
  server = await new Promise((resolve, reject) => {
    const s = app.listen(0, (err) => {
      if (err) return reject(err);
      const port = s.address().port;
      BASE_URL = `http://localhost:${port}`;
      console.log(`[TEST] RBAC verification server listening on port ${port}`);
      resolve(s);
    });
  });

  t.after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    // Clean up test rows
    await query(`DELETE FROM approval_requests WHERE details_json->>'testMarker' = 'rbac-test'`);
    await query(`DELETE FROM dealerships WHERE code = 'PP-TEST-ONBOARD'`);
    await closePool();
  });

  // Ensure demo accounts are seeded in test database
  await seedDemoAccounts();

  // Fetch seeded users for Tenant 1 and Tenant 2
  const { rows: t1Users } = await query(`
    SELECT u.id, u.email, m.role, r.code as role_code, m.workshop_id
    FROM users u
    JOIN workshop_memberships m ON m.user_id = u.id
    JOIN roles r ON r.id = m.role_id
    WHERE m.workshop_id = $1
  `, [TENANT_1_WS]);

  const { rows: t2Users } = await query(`
    SELECT u.id, u.email, m.role, r.code as role_code, m.workshop_id
    FROM users u
    JOIN workshop_memberships m ON m.user_id = u.id
    JOIN roles r ON r.id = m.role_id
    WHERE m.workshop_id = $1
  `, [TENANT_2_WS]);

  const { rows: superAdminRows } = await query(`
    SELECT id, email, is_platform_admin FROM users WHERE email = 'superadmin@pitperks.platform'
  `);

  function getToken(userList, roleCode, dealershipId = TENANT_1_DL) {
    const u = userList.find((x) => x.role_code === roleCode);
    if (!u) throw new Error(`User for role ${roleCode} not found`);
    return generateAuthToken({
      id: u.id,
      email: u.email,
      role: u.role_code,
      dealershipId,
      departmentCode: 'DEP-MEC',
    });
  }

  const tokenT1Director = getToken(t1Users, 'director');
  const tokenT1ServiceAdvisor = getToken(t1Users, 'service_advisor');
  const tokenT1Technician = getToken(t1Users, 'technician');
  const tokenT1Storekeeper = getToken(t1Users, 'storekeeper');
  const tokenT1Cashier = getToken(t1Users, 'cashier');
  const tokenT1Accounts = getToken(t1Users, 'accounts_manager');
  const tokenT1Salesperson = getToken(t1Users, 'salesperson');

  const tokenT2Director = getToken(t2Users, 'director', TENANT_2_DL);
  const tokenT2Technician = getToken(t2Users, 'technician', TENANT_2_DL);

  const superAdminToken = generateAuthToken({
    id: superAdminRows[0]?.id || '00000000-0000-0000-0000-000000000000',
    email: 'superadmin@pitperks.platform',
    role: 'platform_super_admin',
    isPlatformAdmin: true,
  });

  await t.test('1. Director: Full operational access within tenant, cross-tenant denial', async () => {
    // Tenant 1 Director views invoices in Tenant 1 -> HTTP 200
    const invRes = await fetch(`${BASE_URL}/api/invoices`, {
      headers: {
        Authorization: `Bearer ${tokenT1Director}`,
        'x-workshop-id': TENANT_1_WS,
      },
    });
    assert.equal(invRes.status, 200, 'Tenant 1 Director can view own tenant invoices');

    // Tenant 1 Director attempts to view Tenant 2 records by spoofing x-workshop-id -> HTTP 403 Forbidden
    const crossRes = await fetch(`${BASE_URL}/api/invoices`, {
      headers: {
        Authorization: `Bearer ${tokenT1Director}`,
        'x-workshop-id': TENANT_2_WS,
      },
    });
    assert.equal(crossRes.status, 403, 'Cross-tenant access attempt must be rejected with HTTP 403');
  });

  await t.test('2. Service Advisor: Can create bookings/work-orders, denied inventory adjustments and approvals', async () => {
    // Allowed: View bookings
    const viewBk = await fetch(`${BASE_URL}/api/bookings`, {
      headers: {
        Authorization: `Bearer ${tokenT1ServiceAdvisor}`,
        'x-workshop-id': TENANT_1_WS,
      },
    });
    assert.equal(viewBk.status, 200, 'Service Advisor can view bookings');

    // Denied: Adjust parts inventory stock -> HTTP 403
    const invMove = await fetch(`${BASE_URL}/api/parts/TEST-PART-01/movements`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenT1ServiceAdvisor}`,
        'x-workshop-id': TENANT_1_WS,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ movementType: 'adjustment', quantity: 5 }),
    });
    assert.equal(invMove.status, 403, 'Service Advisor must be denied inventory stock adjustment');

    // Denied: Edit organization details -> HTTP 403
    const orgRes = await fetch(`${BASE_URL}/api/organization`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${tokenT1ServiceAdvisor}`,
        'x-workshop-id': TENANT_1_WS,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name: 'Hacked Workshop' }),
    });
    assert.equal(orgRes.status, 403, 'Service Advisor must be denied organization settings edit');
  });

  await t.test('3. Technician: Can view assigned jobs, denied invoices, bookings creation, and expenses', async () => {
    // Allowed: View work orders
    const woRes = await fetch(`${BASE_URL}/api/work-orders`, {
      headers: {
        Authorization: `Bearer ${tokenT1Technician}`,
        'x-workshop-id': TENANT_1_WS,
      },
    });
    assert.equal(woRes.status, 200, 'Technician can view assigned work orders');

    // Denied: View billing invoices -> HTTP 403
    const invRes = await fetch(`${BASE_URL}/api/invoices`, {
      headers: {
        Authorization: `Bearer ${tokenT1Technician}`,
        'x-workshop-id': TENANT_1_WS,
      },
    });
    assert.equal(invRes.status, 403, 'Technician must be denied access to customer billing invoices');

    // Denied: Create booking -> HTTP 403
    const bkRes = await fetch(`${BASE_URL}/api/bookings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenT1Technician}`,
        'x-workshop-id': TENANT_1_WS,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ customer: 'Test Customer', plate: 'LEA-1234', service: 'Oil Change' }),
    });
    assert.equal(bkRes.status, 403, 'Technician must be denied booking creation');

    // Denied: View expenses -> HTTP 403
    const expRes = await fetch(`${BASE_URL}/api/expenses`, {
      headers: {
        Authorization: `Bearer ${tokenT1Technician}`,
        'x-workshop-id': TENANT_1_WS,
      },
    });
    assert.equal(expRes.status, 403, 'Technician must be denied expenses view');
  });

  await t.test('4. Storekeeper: Can view/adjust parts inventory, denied invoices and booking deletion', async () => {
    // Allowed: View parts
    const partsRes = await fetch(`${BASE_URL}/api/parts`, {
      headers: {
        Authorization: `Bearer ${tokenT1Storekeeper}`,
        'x-workshop-id': TENANT_1_WS,
      },
    });
    assert.equal(partsRes.status, 200, 'Storekeeper can view parts catalog');

    // Denied: View invoices -> HTTP 403
    const invRes = await fetch(`${BASE_URL}/api/invoices`, {
      headers: {
        Authorization: `Bearer ${tokenT1Storekeeper}`,
        'x-workshop-id': TENANT_1_WS,
      },
    });
    assert.equal(invRes.status, 403, 'Storekeeper must be denied access to invoices');

    // Denied: Delete booking -> HTTP 403
    const delBk = await fetch(`${BASE_URL}/api/bookings/00000000-0000-0000-0000-000000000001`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${tokenT1Storekeeper}`,
        'x-workshop-id': TENANT_1_WS,
      },
    });
    assert.equal(delBk.status, 403, 'Storekeeper must be denied booking deletion');
  });

  await t.test('5. Cashier: Can view invoices and collect payments, denied work orders creation and parts adjustments', async () => {
    // Allowed: View invoices
    const invRes = await fetch(`${BASE_URL}/api/invoices`, {
      headers: {
        Authorization: `Bearer ${tokenT1Cashier}`,
        'x-workshop-id': TENANT_1_WS,
      },
    });
    assert.equal(invRes.status, 200, 'Cashier can view invoices');

    // Denied: View or adjust parts inventory -> HTTP 403
    const partsRes = await fetch(`${BASE_URL}/api/parts`, {
      headers: {
        Authorization: `Bearer ${tokenT1Cashier}`,
        'x-workshop-id': TENANT_1_WS,
      },
    });
    assert.equal(partsRes.status, 403, 'Cashier must be denied inventory view');

    // Denied: Create work order -> HTTP 403
    const woRes = await fetch(`${BASE_URL}/api/work-orders`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenT1Cashier}`,
        'x-workshop-id': TENANT_1_WS,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ customer: 'Test Customer', plate: 'LEE-9999' }),
    });
    assert.equal(woRes.status, 403, 'Cashier must be denied work order creation');
  });

  await t.test('6. Accounts Manager: Can view financial overview, invoices, expenses, denied work orders creation', async () => {
    // Allowed: View financial summary
    const finRes = await fetch(`${BASE_URL}/api/invoices/summary`, {
      headers: {
        Authorization: `Bearer ${tokenT1Accounts}`,
        'x-workshop-id': TENANT_1_WS,
      },
    });
    assert.equal(finRes.status, 200, 'Accounts Manager can view financial summary');

    // Allowed: View expenses
    const expRes = await fetch(`${BASE_URL}/api/expenses`, {
      headers: {
        Authorization: `Bearer ${tokenT1Accounts}`,
        'x-workshop-id': TENANT_1_WS,
      },
    });
    assert.equal(expRes.status, 200, 'Accounts Manager can view expenses');

    // Denied: Create work order -> HTTP 403
    const woRes = await fetch(`${BASE_URL}/api/work-orders`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenT1Accounts}`,
        'x-workshop-id': TENANT_1_WS,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ customer: 'Test', plate: 'LEB-1111' }),
    });
    assert.equal(woRes.status, 403, 'Accounts Manager must be denied work order creation');
  });

  await t.test('7. Salesperson: Can view assigned leads, denied invoices and parts adjustments', async () => {
    // Allowed: View customers
    const custRes = await fetch(`${BASE_URL}/api/customers`, {
      headers: {
        Authorization: `Bearer ${tokenT1Salesperson}`,
        'x-workshop-id': TENANT_1_WS,
      },
    });
    assert.equal(custRes.status, 200, 'Salesperson can view customers');

    // Denied: View invoices -> HTTP 403
    const invRes = await fetch(`${BASE_URL}/api/invoices`, {
      headers: {
        Authorization: `Bearer ${tokenT1Salesperson}`,
        'x-workshop-id': TENANT_1_WS,
      },
    });
    assert.equal(invRes.status, 403, 'Salesperson must be denied invoices view');

    // Denied: View inventory -> HTTP 403
    const partRes = await fetch(`${BASE_URL}/api/parts`, {
      headers: {
        Authorization: `Bearer ${tokenT1Salesperson}`,
        'x-workshop-id': TENANT_1_WS,
      },
    });
    assert.equal(partRes.status, 403, 'Salesperson must be denied inventory view');
  });

  await t.test('8. Platform Super Admin: Can onboard new tenant business, Director cannot access platform routes', async () => {
    // Director attempts to access /api/platform/tenants -> HTTP 403 Forbidden
    const dirPlat = await fetch(`${BASE_URL}/api/platform/tenants`, {
      headers: {
        Authorization: `Bearer ${tokenT1Director}`,
      },
    });
    assert.equal(dirPlat.status, 403, 'Business Director must be denied platform administration');

    // Platform Super Admin accesses overview -> HTTP 200
    const platOver = await fetch(`${BASE_URL}/api/platform/overview`, {
      headers: {
        Authorization: `Bearer ${superAdminToken}`,
      },
    });
    assert.equal(platOver.status, 200, 'Platform Super Admin can access platform overview');

    // Platform Super Admin onboards new tenant
    const onboardRes = await fetch(`${BASE_URL}/api/platform/tenants`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${superAdminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        dealershipName: 'Falcon Motors Dealership',
        dealershipCode: 'PP-TEST-ONBOARD',
        city: 'Islamabad',
        address: 'Sector I-9 Industrial Area',
        phone: '051 4443332',
        email: 'info@falconmotors.example',
        directorName: 'Imran Ashraf',
        directorEmail: 'imran@falconmotors.example',
        directorPassword: 'DemoPassword123!',
      }),
    });
    assert.equal(onboardRes.status, 201, 'Platform Super Admin can onboard new tenant');
    const onboardData = await onboardRes.json();
    assert.equal(onboardData.success, true);
    assert.equal(onboardData.tenant.code, 'PP-TEST-ONBOARD');

    // Verify newly onboarded tenant has 5 standard departments
    const { rows: depts } = await query(
      `SELECT code FROM departments WHERE dealership_id = $1 ORDER BY code`,
      [onboardData.tenant.id]
    );
    assert.equal(depts.length, 5, 'Newly onboarded tenant must have 5 standard departments');
  });

  await t.test('9. Dynamic Role Mutation: Modifying user permissions takes effect on immediate next request', async () => {
    const techUser = t1Users.find((x) => x.role_code === 'technician');
    // Fetch technician's role_id
    const { rows: memRows } = await query(
      `SELECT role_id FROM workshop_memberships WHERE user_id = $1 AND workshop_id = $2`,
      [techUser.id, TENANT_1_WS]
    );
    const techRoleId = memRows[0].role_id;

    // Grant temporary view permission on 'invoices' to technician role
    await query(
      `INSERT INTO role_permissions (role_id, resource, can_view, can_create, can_edit, can_approve, can_export, can_reverse, can_delete)
       VALUES ($1, 'invoices', true, false, false, false, false, false, false)
       ON CONFLICT (role_id, resource) DO UPDATE SET can_view = true`,
      [techRoleId]
    );

    // Next request to /api/invoices with the same token now succeeds -> HTTP 200
    const invAllowed = await fetch(`${BASE_URL}/api/invoices`, {
      headers: {
        Authorization: `Bearer ${tokenT1Technician}`,
        'x-workshop-id': TENANT_1_WS,
      },
    });
    assert.equal(invAllowed.status, 200, 'Role permission update must take effect immediately on next request');

    // Revert permission back to false
    await query(
      `UPDATE role_permissions SET can_view = false WHERE role_id = $1 AND resource = 'invoices'`,
      [techRoleId]
    );

    // Subsequent request is immediately denied again -> HTTP 403
    const invDenied = await fetch(`${BASE_URL}/api/invoices`, {
      headers: {
        Authorization: `Bearer ${tokenT1Technician}`,
        'x-workshop-id': TENANT_1_WS,
      },
    });
    assert.equal(invDenied.status, 403, 'Revoked permission must immediately deny subsequent requests');
  });
});
