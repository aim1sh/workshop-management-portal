import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { query, closePool } from '../src/shared/db.js';
import { seedDemoAccounts } from '../src/db/seeds/development/seed_demo_accounts.js';
import { generateAuthToken } from './helpers/authHelper.js';
import app from '../src/server.js';

let server;
let baseUrl = '';
let platformToken = '';
let directorToken = '';
let pp01Id = '';
let pp01WorkshopId = '';

async function api(path, { method = 'GET', token, workshopId, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (workshopId) headers['x-workshop-id'] = workshopId;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, body: data };
}

test('Setup: start server & authenticate Platform Super Admin + PP-01 Director', async () => {
  await seedDemoAccounts();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;

  const adminRes = await query(`SELECT id, email, full_name FROM users WHERE is_platform_admin = TRUE LIMIT 1`);
  assert.ok(adminRes.rows.length > 0, 'Platform admin must exist');
  platformToken = await generateAuthToken({
    id: adminRes.rows[0].id,
    email: adminRes.rows[0].email,
    name: adminRes.rows[0].full_name,
    isPlatformAdmin: true,
    role: 'platform_super_admin',
  });

  const dlRes = await query(`SELECT id FROM dealerships WHERE code = 'PP-01'`);
  pp01Id = dlRes.rows[0].id;
  const wsRes = await query(`SELECT id FROM workshops WHERE dealership_id = $1 LIMIT 1`, [pp01Id]);
  pp01WorkshopId = wsRes.rows[0].id;

  const dirRes = await query(
    `SELECT u.id, u.email, u.full_name FROM users u
     JOIN workshop_memberships m ON m.user_id = u.id
     LEFT JOIN roles r ON r.id = m.role_id
     WHERE m.workshop_id = $1 AND LOWER(COALESCE(r.code, m.role)) = 'director' LIMIT 1`,
    [pp01WorkshopId]
  );
  assert.ok(dirRes.rows.length > 0, 'PP-01 director must exist');
  directorToken = await generateAuthToken({
    id: dirRes.rows[0].id,
    email: dirRes.rows[0].email,
    name: dirRes.rows[0].full_name,
    workshopId: pp01WorkshopId,
    role: 'director',
  });
});

test('Boundary Enforcement: Platform Super Admin rejected on tenant API, Tenant Director rejected on platform API, PP-01 Growth preserved', async () => {
  const platOnTenant = await api('/api/bookings', { token: platformToken, workshopId: pp01WorkshopId });
  assert.equal(platOnTenant.status, 403);
  assert.equal(platOnTenant.body.code, 'PLATFORM_ADMIN_NO_TENANT_ACCESS');

  const dirOnPlat = await api('/api/platform/overview', { token: directorToken });
  assert.equal(dirOnPlat.status, 403);

  const dirOnGrowth = await api('/api/offers', { token: directorToken, workshopId: pp01WorkshopId });
  assert.equal(dirOnGrowth.status, 200);
});

test('Super Admin Portal: All 15 sections & safeguards', async () => {
  const ovRes = await api('/api/platform/overview?edition=erp', { token: platformToken });
  assert.equal(ovRes.status, 200);
  const { rows: [erp] } = await query("SELECT count(*)::int AS count FROM dealerships d JOIN product_editions e ON e.id=d.edition_id WHERE e.key='erp'");
  assert.equal(ovRes.body.totalDealerships, erp.count);
  assert.ok(Array.isArray(ovRes.body.growthSeries));

  const tenRes = await api('/api/platform/tenants?sortBy=name&sortDir=asc&limit=10&offset=0', { token: platformToken });
  assert.equal(tenRes.status, 200);
  assert.ok(tenRes.body.items.length >= 2);

  const usersRes = await api('/api/platform/users?limit=10', { token: platformToken });
  assert.equal(usersRes.status, 200);
  assert.ok(usersRes.body.items.length >= 1);

  const locRes = await api(`/api/platform/tenants/${pp01Id}/locations`, { token: platformToken });
  assert.equal(locRes.status, 200);
  assert.ok(locRes.body.workshops.length >= 1);

  const actRes = await api('/api/platform/activity?limit=10', { token: platformToken });
  assert.equal(actRes.status, 200);
  assert.ok(Array.isArray(actRes.body.items));

  const edRes = await api('/api/platform/editions', { token: platformToken });
  assert.equal(edRes.status, 200);
  const erpEdition = edRes.body.items.find((e) => e.key === 'erp');
  assert.ok(erpEdition);

  const deactEd = await api(`/api/platform/editions/${erpEdition.id}`, {
    method: 'PATCH',
    token: platformToken,
    body: { isActive: false },
  });
  assert.equal(deactEd.status, 422);

  const depRes = await api('/api/platform/dependencies', { token: platformToken });
  assert.equal(depRes.status, 200);
  assert.equal(depRes.body.diagnostics.circularDependencies.length, 0);

  const bookingsMod = depRes.body.modules.find((m) => m.key === 'bookings');
  const circRes = await api(`/api/platform/modules/${bookingsMod.id}/dependencies`, {
    method: 'PUT',
    token: platformToken,
    body: { dependsOn: ['bookings'] },
  });
  assert.equal(circRes.status, 422);

  const pbRes = await api('/api/platform/page-builder', { token: platformToken });
  assert.equal(pbRes.status, 200);
  assert.ok(pbRes.body.pages.length > 0);

  const rolesRes = await api('/api/platform/roles', { token: platformToken });
  assert.equal(rolesRes.status, 200);
  const superRole = rolesRes.body.roles.find((r) => r.code === 'platform_super_admin');
  assert.ok(superRole);

  const badRolePatch = await api(`/api/platform/roles/${superRole.id}`, {
    method: 'PATCH',
    token: platformToken,
    body: { permissions: ['platform:read'] },
  });
  assert.equal(badRolePatch.status, 422);

  const usageRes = await api('/api/platform/usage', { token: platformToken });
  assert.equal(usageRes.status, 200);
  assert.ok(usageRes.body.unavailableMetrics.length >= 1);

  const bkRes = await api('/api/platform/backups', { token: platformToken });
  assert.equal(bkRes.status, 200);
  assert.equal(bkRes.body.infrastructure.fullDatabaseBackupConfigured, false);

  const expRes = await api(`/api/platform/backups/tenant-export/${pp01Id}`, {
    method: 'POST',
    token: platformToken,
  });
  assert.equal(expRes.status, 201, JSON.stringify(expRes.body));
  assert.equal(expRes.body.snapshot.tenant.code, 'PP-01');

  const auditRes = await api('/api/platform/audit-logs?limit=10', { token: platformToken });
  assert.equal(auditRes.status, 200);
  assert.ok(auditRes.body.items.length >= 1);

  const setPut = await api('/api/platform/settings/general', {
    method: 'PUT',
    token: platformToken,
    body: { value: { platformName: 'AutoCare ERP', supportEmail: 'support@autocare.pk', defaultTimezone: 'Asia/Karachi' } },
  });
  assert.equal(setPut.status, 200);
});

test('Dedicated Onboarding Flow: Catalog, Edition-by-Key, Pre-Validation, Dependency Rollback & Full Transactional Onboarding', async () => {
  // 1. Catalog returns all 4 canonical editions + modules + pages + plans
  const catRes = await api('/api/platform/onboarding/catalog', { token: platformToken });
  assert.equal(catRes.status, 200);
  const keys = catRes.body.editions.map((e) => e.key);
  assert.ok(keys.includes('workshop') && keys.includes('dealer') && keys.includes('erp') && keys.includes('custom'));
  assert.ok(catRes.body.modules.length > 0 && catRes.body.pages.length > 0);
  assert.equal(catRes.body.subscriptionPlans.length, 4);

  // 2. Edition details by key (/api/platform/editions/workshop, dealer, erp, custom)
  for (const k of ['workshop', 'dealer', 'erp', 'custom']) {
    const det = await api(`/api/platform/editions/${k}`, { token: platformToken });
    assert.equal(det.status, 200, `Edition ${k} should resolve by key`);
    assert.equal(det.body.edition.key, k);
    assert.ok(Array.isArray(det.body.modules));
  }

  // 3. Pre-validation rejects duplicate business code & Platform Super Admin email
  const valDup = await api('/api/platform/tenants/validate', {
    method: 'POST',
    token: platformToken,
    body: { dealershipCode: 'PP-01', directorEmail: 'superadmin@pitperks.platform' },
  });
  assert.equal(valDup.status, 200);
  assert.equal(valDup.body.valid, false);
  assert.ok(valDup.body.errors.dealershipCode);
  assert.ok(valDup.body.errors.directorEmail);

  // 4. Dependency violation rolls back transaction cleanly (no orphan dealership)
  const badCode = `FAIL-${Date.now().toString().slice(-5)}`;
  const failRes = await api('/api/platform/tenants', {
    method: 'POST',
    token: platformToken,
    body: {
      dealershipName: 'Broken Dep Test',
      dealershipCode: badCode,
      businessType: 'independent_workshop',
      country: 'Pakistan',
      city: 'Lahore',
      email: `info@${badCode.toLowerCase()}.test`,
      phone: '+923001112222',
      editionKey: 'custom',
      moduleOverrides: [
        { moduleKey: 'work_orders', isEnabled: true, explicitGrant: true },
        { moduleKey: 'customers', isEnabled: false },
      ],
      directorName: 'Rollback Admin',
      directorEmail: `admin@${badCode.toLowerCase()}.test`,
      directorPassword: 'StrongPassword123!',
    },
  });
  assert.equal(failRes.status, 422);
  const orphanCheck = await query(`SELECT id FROM dealerships WHERE code = $1`, [badCode]);
  assert.equal(orphanCheck.rows.length, 0, 'Failed onboarding must roll back completely');

  // 5. Successful Custom Edition onboarding creates real tenant + non-platform-admin director
  const okCode = `ONB-${Date.now().toString().slice(-5)}`;
  const okEmail = `director@${okCode.toLowerCase()}.test`;
  const okRes = await api('/api/platform/tenants', {
    method: 'POST',
    token: platformToken,
    body: {
      dealershipName: 'Onboarded Test Motors',
      dealershipCode: okCode,
      businessType: '3s_dealership_workshop',
      country: 'Pakistan',
      city: 'Islamabad',
      email: `contact@${okCode.toLowerCase()}.test`,
      phone: '+923009998888',
      editionKey: 'workshop',
      subscriptionPlan: 'enterprise',
      subscriptionStatus: 'trial',
      trialDays: 14,
      status: 'active',
      gracePeriodDays: 7,
      directorName: 'Test Director',
      directorEmail: okEmail,
      directorPassword: 'StrongPassword123!',
    },
  });
  assert.equal(okRes.status, 201, JSON.stringify(okRes.body));
  assert.equal(okRes.body.tenant.code, okCode);
  assert.equal(okRes.body.director.email, okEmail);

  // Verify new admin is NOT a platform admin and cannot access /api/platform/*
  const uRow = await query(`SELECT id, is_platform_admin FROM users WHERE email = $1`, [okEmail]);
  assert.equal(uRow.rows[0].is_platform_admin, false);
  const newAdminToken = await generateAuthToken({
    id: uRow.rows[0].id,
    email: okEmail,
    name: 'Test Director',
    workshopId: okRes.body.workshop.id,
    role: 'director',
  });
  const platTry = await api('/api/platform/overview', { token: newAdminToken });
  assert.equal(platTry.status, 403);
});

test('Teardown', async () => {
  await new Promise((resolve) => server.close(resolve));
  await closePool();
});
