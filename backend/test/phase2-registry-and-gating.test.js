import test from 'node:test';
import assert from 'node:assert/strict';
import { query, closePool } from '../src/shared/db.js';
import { seedDemoAccounts } from '../src/db/seeds/development/seed_demo_accounts.js';
import { generateAuthToken } from './helpers/authHelper.js';
import app from '../src/server.js';

const TENANT_2_WS = '00000000-0000-0000-0000-000000000002';

test('Phase 2: Canonical Registry, Feature Gating, Dependencies, Custom Templates & Page Configs', async (t) => {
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

  const { rows: saRows } = await query(
    `SELECT id, email, full_name FROM users WHERE is_platform_admin = TRUE LIMIT 1`
  );
  const superAdminToken = generateAuthToken(saRows[0]);

  const { rows: t2DirRows } = await query(
    `SELECT u.id, u.email, u.full_name FROM users u
     JOIN workshop_memberships m ON m.user_id = u.id
     JOIN roles r ON r.id = m.role_id
     WHERE m.workshop_id = $1 AND r.code = 'director' LIMIT 1`,
    [TENANT_2_WS]
  );
  const t2DirectorToken = generateAuthToken(t2DirRows[0]);

  await t.test('1. Canonical registry returns modules, features, dependencies, and pages', async () => {
    const res = await fetch(`${BASE_URL}/platform/registry`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(data.modules.length >= 20);
    assert.ok(data.features.length >= 20);
    assert.ok(data.featureDependencies.length >= 5);
    assert.ok(data.pages.length >= 20);
  });

  await t.test('2. Feature gating blocks disabled feature at API level (403 FEATURE_DISABLED)', async () => {
    // Disable inventory.wac_valuation on PP-02
    const disRes = await fetch(`${BASE_URL}/platform/tenants/${TENANT_2_WS}/capabilities`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${superAdminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        featureOverrides: [{ featureKey: 'inventory.wac_valuation', isEnabled: false }],
      }),
    });
    assert.equal(disRes.status, 200);

    const valBlocked = await fetch(`${BASE_URL}/inventory/valuation`, {
      headers: { Authorization: `Bearer ${t2DirectorToken}`, 'x-workshop-id': TENANT_2_WS },
    });
    assert.equal(valBlocked.status, 403);
    assert.equal((await valBlocked.json()).code, 'FEATURE_DISABLED');

    // Re-enable inventory.wac_valuation
    const enRes = await fetch(`${BASE_URL}/platform/tenants/${TENANT_2_WS}/capabilities`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${superAdminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        featureOverrides: [{ featureKey: 'inventory.wac_valuation', isEnabled: true }],
      }),
    });
    assert.equal(enRes.status, 200);

    const valOk = await fetch(`${BASE_URL}/inventory/valuation`, {
      headers: { Authorization: `Bearer ${t2DirectorToken}`, 'x-workshop-id': TENANT_2_WS },
    });
    assert.equal(valOk.status, 200);
  });

  await t.test('3. Dependency enforcement blocks missing dependencies and supports enableWithDependencies & cascadeDisable', async () => {
    // Attempt to enable growth_redemptions without growth_offers -> 422 DEPENDENCY_CONFLICT
    const conflictRes = await fetch(`${BASE_URL}/platform/tenants/${TENANT_2_WS}/capabilities`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${superAdminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        moduleOverrides: [{ moduleKey: 'growth_redemptions', isEnabled: true }],
      }),
    });
    assert.equal(conflictRes.status, 422);
    const conflictBody = await conflictRes.json();
    assert.equal(conflictBody.code, 'DEPENDENCY_CONFLICT');
    assert.ok(conflictBody.fields?.missingDependencies?.length > 0);

    // Enable with dependencies -> 200 OK
    const autoRes = await fetch(`${BASE_URL}/platform/tenants/${TENANT_2_WS}/capabilities`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${superAdminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        moduleOverrides: [{ moduleKey: 'growth_redemptions', isEnabled: true }],
        enableWithDependencies: true,
      }),
    });
    assert.equal(autoRes.status, 200);
    const autoBody = await autoRes.json();
    assert.equal(autoBody.capabilities.modules.growth_offers, true);
    assert.equal(autoBody.capabilities.modules.growth_redemptions, true);

    // Cascade disable growth_offers -> disables growth_redemptions too
    const cascRes = await fetch(`${BASE_URL}/platform/tenants/${TENANT_2_WS}/capabilities`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${superAdminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        moduleOverrides: [{ moduleKey: 'growth_offers', isEnabled: false }],
        cascadeDisable: true,
      }),
    });
    assert.equal(cascRes.status, 200);
    const cascBody = await cascRes.json();
    assert.equal(cascBody.capabilities.modules.growth_offers, false);
    assert.equal(cascBody.capabilities.modules.growth_redemptions, false);
  });

  await t.test('4. Custom edition template creation and dry-run edition preview', async () => {
    const key = `tpl_${Date.now().toString().slice(-6)}`;
    const tplRes = await fetch(`${BASE_URL}/platform/editions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${superAdminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        key,
        name: `Workshop Plus ${key}`,
        description: 'Reusable custom template',
        baseEditionKey: 'workshop',
      }),
    });
    assert.equal(tplRes.status, 201);

    const prevRes = await fetch(`${BASE_URL}/platform/tenants/${TENANT_2_WS}/edition-preview`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${superAdminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ editionKey: 'erp' }),
    });
    assert.equal(prevRes.status, 200);
    const prevData = await prevRes.json();
    assert.equal(prevData.nextEdition.key, 'erp');
    assert.ok(prevData.modulesGained.length > 0);
    assert.equal(prevData.preservesUserPermissions, true);
  });

  await t.test('5. Page configuration updates /api/session navigation dynamically', async () => {
    const saveRes = await fetch(`${BASE_URL}/platform/tenants/${TENANT_2_WS}/pages`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${superAdminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pages: [{ pageKey: 'bookings.list', customLabel: 'Service Appointments', isVisible: true }],
      }),
    });
    assert.equal(saveRes.status, 200);

    const sessRes = await fetch(`${BASE_URL}/session`, {
      headers: { Authorization: `Bearer ${t2DirectorToken}`, 'x-workshop-id': TENANT_2_WS },
    });
    assert.equal(sessRes.status, 200);
    const sessData = await sessRes.json();
    const bookingsNav = sessData.navigation.find((n) => n.key === 'bookings.list');
    assert.ok(bookingsNav);
    assert.equal(bookingsNav.label, 'Service Appointments');

    // Restore default label
    await fetch(`${BASE_URL}/platform/tenants/${TENANT_2_WS}/pages`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${superAdminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pages: [{ pageKey: 'bookings.list', customLabel: null, isVisible: true }],
      }),
    });
  });
});
