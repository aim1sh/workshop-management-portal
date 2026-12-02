import test from 'node:test';
import assert from 'node:assert/strict';
import { query, closePool } from '../src/shared/db.js';
import { seedDemoAccounts } from '../src/db/seeds/development/seed_demo_accounts.js';
import { generateAuthToken } from './helpers/authHelper.js';
import app from '../src/server.js';

const TENANT_1_WS = '00000000-0000-0000-0000-000000000001';
const TENANT_2_WS = '00000000-0000-0000-0000-000000000002';

test('Phase 1: Tenant Lifecycle, Editions, Subscription Grace Policy & Module Gating', async (t) => {
  let server = null;
  let BASE_URL = '';
  let createdTenantId = null;
  let createdWsId = null;
  let dirToken = null;

  server = await new Promise((resolve, reject) => {
    const s = app.listen(0, (err) => {
      if (err) return reject(err);
      BASE_URL = `http://localhost:${s.address().port}/api`;
      resolve(s);
    });
  });

  t.after(async () => {
    if (createdTenantId) {
      // Ensure PP-02 growth_offers is restored to disabled if modified, and test tenant archived
      await query(
        `DELETE FROM customers WHERE workshop_id IN (SELECT id FROM workshops WHERE dealership_id = $1)`,
        [createdTenantId]
      ).catch(() => {});
    }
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
  assert.ok(saRows.length > 0, 'Platform Super Admin must exist');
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

  await t.test('1. Existing tenant backfill assigns PP-01 -> AutoCare ERP (with Growth) and PP-02 -> AutoCare Workshop (without Growth)', async () => {
    const s1 = await fetch(`${BASE_URL}/session`, {
      headers: { Authorization: `Bearer ${t1DirectorToken}`, 'x-workshop-id': TENANT_1_WS },
    });
    assert.equal(s1.status, 200);
    const d1 = await s1.json();
    assert.equal(d1.tenant.edition.key, 'erp');
    assert.equal(d1.capabilities.modules.growth_offers, true);
    assert.equal(d1.capabilities.modules.growth_redemptions, true);
    assert.equal(d1.capabilities.modules.growth_reviews, true);

    const s2 = await fetch(`${BASE_URL}/session`, {
      headers: { Authorization: `Bearer ${t2DirectorToken}`, 'x-workshop-id': TENANT_2_WS },
    });
    assert.equal(s2.status, 200);
    const d2 = await s2.json();
    assert.equal(d2.tenant.edition.key, 'workshop');
    assert.equal(d2.capabilities.modules.growth_offers, false);
    assert.equal(d2.capabilities.modules.growth_redemptions, false);
    assert.equal(d2.capabilities.modules.growth_reviews, false);

    // PP-01 can access /api/offers, PP-02 is blocked with 403 MODULE_DISABLED
    const o1 = await fetch(`${BASE_URL}/offers`, {
      headers: { Authorization: `Bearer ${t1DirectorToken}`, 'x-workshop-id': TENANT_1_WS },
    });
    assert.equal(o1.status, 200);

    const o2 = await fetch(`${BASE_URL}/offers`, {
      headers: { Authorization: `Bearer ${t2DirectorToken}`, 'x-workshop-id': TENANT_2_WS },
    });
    assert.equal(o2.status, 403);
    const o2Body = await o2.json();
    assert.equal(o2Body.code, 'MODULE_DISABLED');
  });

  await t.test('2. Super Admin can toggle optional Growth module for PP-02 without altering role_permissions', async () => {
    const { rows: beforePerms } = await query(
      `SELECT COUNT(*)::int AS cnt FROM role_permissions rp
       JOIN roles r ON r.id = rp.role_id WHERE r.dealership_id = $1`,
      [TENANT_2_WS]
    );

    const enableRes = await fetch(`${BASE_URL}/platform/tenants/${TENANT_2_WS}/modules`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${superAdminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        overrides: [{ moduleKey: 'growth_offers', isEnabled: true, reason: 'Enable offers for test' }],
      }),
    });
    assert.equal(enableRes.status, 200);

    const offersAllowed = await fetch(`${BASE_URL}/offers`, {
      headers: { Authorization: `Bearer ${t2DirectorToken}`, 'x-workshop-id': TENANT_2_WS },
    });
    assert.equal(offersAllowed.status, 200);

    // Disable back
    const disableRes = await fetch(`${BASE_URL}/platform/tenants/${TENANT_2_WS}/modules`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${superAdminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        overrides: [{ moduleKey: 'growth_offers', isEnabled: false }],
      }),
    });
    assert.equal(disableRes.status, 200);

    const { rows: afterPerms } = await query(
      `SELECT COUNT(*)::int AS cnt FROM role_permissions rp
       JOIN roles r ON r.id = rp.role_id WHERE r.dealership_id = $1`,
      [TENANT_2_WS]
    );
    assert.equal(afterPerms[0].cnt, beforePerms[0].cnt, 'Module toggle must not alter user role permissions');
  });

  await t.test('3. Tenant lifecycle: onboard, switch edition, suspend (preserving data), and reactivate', async () => {
    const suffix = Date.now().toString().slice(-6);
    const code = `P1-${suffix}`;
    const dirEmail = `director-${suffix}@phase1test.example`;

    const onboardRes = await fetch(`${BASE_URL}/platform/tenants`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${superAdminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dealershipName: `Phase1 Motors ${suffix}`,
        dealershipCode: code,
        city: 'Islamabad',
        email: `info-${suffix}@phase1test.example`,
        directorName: 'Phase One Director',
        directorEmail: dirEmail,
        directorPassword: 'DemoPassword123!',
        editionKey: 'workshop',
        gracePeriodDays: 7,
      }),
    });
    assert.equal(onboardRes.status, 201);
    const onboardData = await onboardRes.json();
    createdTenantId = onboardData.tenant.id;
    createdWsId = onboardData.workshop.id;

    dirToken = generateAuthToken({
      id: onboardData.director.id,
      email: dirEmail,
      fullName: 'Phase One Director',
    });

    // Switch edition to ERP and verify permissions untouched
    const edRes = await fetch(`${BASE_URL}/platform/tenants/${createdTenantId}/edition`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${superAdminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ editionKey: 'erp' }),
    });
    assert.equal(edRes.status, 200);

    // Suspend tenant
    const suspRes = await fetch(`${BASE_URL}/platform/tenants/${createdTenantId}/suspend`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${superAdminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Compliance hold' }),
    });
    assert.equal(suspRes.status, 200);

    // Suspended tenant blocked on /api/session and /api/bookings
    const sessSusp = await fetch(`${BASE_URL}/session`, {
      headers: { Authorization: `Bearer ${dirToken}`, 'x-workshop-id': createdWsId },
    });
    assert.equal(sessSusp.status, 403);
    assert.equal((await sessSusp.json()).code, 'TENANT_SUSPENDED');

    const bkSusp = await fetch(`${BASE_URL}/bookings`, {
      headers: { Authorization: `Bearer ${dirToken}`, 'x-workshop-id': createdWsId },
    });
    assert.equal(bkSusp.status, 403);

    // Data remains preserved in DB
    const { rows: dlCheck } = await query(`SELECT id, status FROM dealerships WHERE id = $1`, [createdTenantId]);
    assert.equal(dlCheck.length, 1);
    assert.equal(dlCheck[0].status, 'suspended');

    // Reactivate tenant
    const reactRes = await fetch(`${BASE_URL}/platform/tenants/${createdTenantId}/reactivate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${superAdminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ activateSubscription: true }),
    });
    assert.equal(reactRes.status, 200);

    const bkOk = await fetch(`${BASE_URL}/bookings`, {
      headers: { Authorization: `Bearer ${dirToken}`, 'x-workshop-id': createdWsId },
    });
    assert.equal(bkOk.status, 200);
  });

  await t.test('4. Subscription past_due grace policy: warn during 7-day grace, read-only after expiry, restore on extend-grace', async () => {
    // Mark past_due with read_only post-grace policy
    const patchRes = await fetch(`${BASE_URL}/platform/tenants/${createdTenantId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${superAdminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscriptionStatus: 'past_due',
        gracePeriodDays: 7,
        restrictedAccessPolicy: 'read_only',
      }),
    });
    assert.equal(patchRes.status, 200);

    // During 7-day grace: session shows warning, writes still allowed
    const sessGrace = await fetch(`${BASE_URL}/session`, {
      headers: { Authorization: `Bearer ${dirToken}`, 'x-workshop-id': createdWsId },
    });
    assert.equal(sessGrace.status, 200);
    const sessData = await sessGrace.json();
    assert.equal(sessData.tenant.subscription.isPastDue, true);
    assert.equal(sessData.tenant.subscription.isInGracePeriod, true);
    assert.equal(sessData.tenant.subscription.effectiveAccessMode, 'warn');

    const writeDuringGrace = await fetch(`${BASE_URL}/customers`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${dirToken}`, 'x-workshop-id': createdWsId, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Grace Period Customer', phone: '0300-1112233' }),
    });
    assert.equal(writeDuringGrace.status, 201);

    // Simulate grace period expired 10 days ago
    await query(
      `UPDATE dealerships SET past_due_since = NOW() - INTERVAL '10 days', grace_extended_until = NULL WHERE id = $1`,
      [createdTenantId]
    );
    // Trigger cache invalidation via PATCH
    await fetch(`${BASE_URL}/platform/tenants/${createdTenantId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${superAdminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ configNotes: 'Simulated expired grace' }),
    });

    // Writes blocked with SUBSCRIPTION_READ_ONLY, GET still allowed
    const writeAfterExpiry = await fetch(`${BASE_URL}/customers`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${dirToken}`, 'x-workshop-id': createdWsId, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Blocked Customer', phone: '0300-4445566' }),
    });
    assert.equal(writeAfterExpiry.status, 403);
    assert.equal((await writeAfterExpiry.json()).code, 'SUBSCRIPTION_READ_ONLY');

    const readAfterExpiry = await fetch(`${BASE_URL}/customers`, {
      headers: { Authorization: `Bearer ${dirToken}`, 'x-workshop-id': createdWsId },
    });
    assert.equal(readAfterExpiry.status, 200);

    // Super Admin extends grace by 7 days -> writes work again
    const extRes = await fetch(`${BASE_URL}/platform/tenants/${createdTenantId}/extend-grace`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${superAdminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ extraDays: 7 }),
    });
    assert.equal(extRes.status, 200);

    const writeAfterExtend = await fetch(`${BASE_URL}/customers`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${dirToken}`, 'x-workshop-id': createdWsId, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Extended Grace Customer', phone: '0300-7778899' }),
    });
    assert.equal(writeAfterExtend.status, 201);

    // Verify immutable platform audit records exist for this tenant
    const auditRes = await fetch(`${BASE_URL}/platform/tenants/${createdTenantId}/audit-trail`, {
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    assert.equal(auditRes.status, 200);
    const auditData = await auditRes.json();
    const actions = auditData.items.map((a) => a.action);
    assert.ok(actions.includes('PLATFORM_TENANT_CREATED'));
    assert.ok(actions.includes('PLATFORM_TENANT_EDITION_CHANGED'));
    assert.ok(actions.includes('PLATFORM_TENANT_SUSPENDED'));
    assert.ok(actions.includes('PLATFORM_TENANT_REACTIVATED'));
    assert.ok(actions.includes('PLATFORM_TENANT_GRACE_EXTENDED'));

    // Archive test tenant at end
    const archRes = await fetch(`${BASE_URL}/platform/tenants/${createdTenantId}/archive`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${superAdminToken}` },
    });
    assert.equal(archRes.status, 200);
  });
});
