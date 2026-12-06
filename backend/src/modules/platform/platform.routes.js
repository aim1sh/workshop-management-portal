import { Router } from 'express';
import bcryptjs from 'bcryptjs';
import { z } from 'zod';
import { query, withTransaction } from '../../shared/db.js';
import { requirePlatformAdmin } from '../../middleware/auth.js';
import { ValidationError, ConflictError, NotFoundError, BusinessRuleError } from '../../shared/errors.js';
import { logAudit } from '../../middleware/audit.js';
import {
  resolveTenantCapabilities,
  invalidateTenantCapabilities,
  computeSubscriptionState,
  getCanonicalRegistry,
  applyTenantCapabilityUpdates,
  previewEditionChange,
} from './tenantCapabilities.js';
import platformPortalRoutes from './platformPortal.routes.js';

const router = Router();

// Protect all platform routes with Platform Admin privilege
router.use(requirePlatformAdmin);

// GET /api/platform/overview
router.get('/overview', async (req, res, next) => {
  try {
    const { from = '', to = '', edition = 'all' } = req.query;
    const filterParams = [];
    const filterConds = [];
    if (from) {
      filterParams.push(String(from));
      filterConds.push(`d.created_at >= $${filterParams.length}::timestamptz`);
    }
    if (to) {
      filterParams.push(`${String(to)}T23:59:59.999Z`);
      filterConds.push(`d.created_at <= $${filterParams.length}::timestamptz`);
    }
    if (edition !== 'all') {
      filterParams.push(String(edition));
      filterConds.push(`pe.key = $${filterParams.length}`);
    }
    const dlWhere = filterConds.length > 0 ? `WHERE ${filterConds.join(' AND ')}` : '';

    const [dlStats, wsRows, userRows, woRows, edRows, recentAudit, recentTenants, attentionRows, growthRows] = await Promise.all([
      query(
        `SELECT
          COUNT(*)::int AS total_dealerships,
          COUNT(*) FILTER (WHERE COALESCE(d.status, CASE WHEN d.is_active THEN 'active' ELSE 'suspended' END) = 'active')::int AS active_dealerships,
          COUNT(*) FILTER (WHERE COALESCE(d.status, CASE WHEN d.is_active THEN 'active' ELSE 'suspended' END) = 'suspended')::int AS suspended_dealerships,
          COUNT(*) FILTER (WHERE d.status = 'pending')::int AS pending_dealerships,
          COUNT(*) FILTER (WHERE d.status = 'archived')::int AS archived_dealerships,
          COUNT(*) FILTER (WHERE d.subscription_status = 'active')::int AS active_subscriptions,
          COUNT(*) FILTER (WHERE d.subscription_status = 'past_due')::int AS past_due_subscriptions,
          COUNT(*) FILTER (WHERE d.subscription_status = 'trial')::int AS trial_subscriptions,
          COUNT(*) FILTER (WHERE d.subscription_status = 'expired')::int AS expired_subscriptions,
          COUNT(*) FILTER (WHERE d.subscription_status = 'cancelled')::int AS cancelled_subscriptions
        FROM dealerships d
        LEFT JOIN product_editions pe ON pe.id = d.edition_id
        ${dlWhere}`,
        filterParams
      ),
      query(`SELECT COUNT(*)::int AS count FROM workshops`),
      query(
        `SELECT
          COUNT(*) FILTER (WHERE is_active = TRUE)::int AS count,
          COUNT(*) FILTER (WHERE is_platform_admin = TRUE)::int AS platform_admins,
          COUNT(*) FILTER (WHERE is_platform_admin = FALSE AND is_active = TRUE)::int AS tenant_users
         FROM users`
      ),
      query(`SELECT COUNT(*)::int AS count FROM work_orders WHERE status NOT IN ('delivered', 'cancelled')`),
      query(`
        SELECT pe.id, pe.key, pe.name, COUNT(d.id)::int AS count
        FROM product_editions pe
        LEFT JOIN dealerships d ON d.edition_id = pe.id
        WHERE pe.is_active = TRUE
        GROUP BY pe.id, pe.key, pe.name
        ORDER BY pe.is_system DESC, pe.name ASC
      `),
      query(`
        SELECT a.id, a.action, a.entity_type, a.entity_id, a.dealership_id, a.created_at,
               d.name AS dealership_name, d.code AS dealership_code,
               u.full_name AS actor_name
        FROM audit_log a
        LEFT JOIN dealerships d ON d.id = COALESCE(a.dealership_id, (SELECT w2.dealership_id FROM workshops w2 WHERE w2.id = a.workshop_id))
        LEFT JOIN users u ON u.id = a.user_id
        ORDER BY a.created_at DESC
        LIMIT 12
      `),
      query(`
        SELECT d.id, d.name, d.code, d.city, d.status, d.subscription_status, d.created_at,
               pe.key AS edition_key, pe.name AS edition_name
        FROM dealerships d
        LEFT JOIN product_editions pe ON pe.id = d.edition_id
        ORDER BY d.created_at DESC
        LIMIT 6
      `),
      query(`
        SELECT d.id, d.name, d.code, d.city, d.status, d.subscription_status, d.suspension_reason, d.past_due_since, d.trial_ends_at,
               pe.name AS edition_name
        FROM dealerships d
        LEFT JOIN product_editions pe ON pe.id = d.edition_id
        WHERE d.status IN ('suspended', 'pending')
           OR d.subscription_status IN ('past_due', 'expired', 'cancelled')
           OR (d.subscription_status = 'trial' AND d.trial_ends_at IS NOT NULL AND d.trial_ends_at <= NOW() + INTERVAL '7 days')
        ORDER BY d.updated_at DESC
        LIMIT 10
      `),
      query(`
        SELECT to_char(date_trunc('month', created_at), 'YYYY-MM') AS period,
               COUNT(*)::int AS registrations
        FROM dealerships
        GROUP BY 1
        ORDER BY 1 ASC
        LIMIT 12
      `),
    ]);

    const s = dlStats.rows[0] || {};
    res.json({
      totalDealerships: s.total_dealerships || 0,
      activeDealerships: s.active_dealerships || 0,
      suspendedDealerships: s.suspended_dealerships || 0,
      pendingDealerships: s.pending_dealerships || 0,
      archivedDealerships: s.archived_dealerships || 0,
      activeSubscriptions: s.active_subscriptions || 0,
      pastDueSubscriptions: s.past_due_subscriptions || 0,
      trialSubscriptions: s.trial_subscriptions || 0,
      expiredSubscriptions: s.expired_subscriptions || 0,
      cancelledSubscriptions: s.cancelled_subscriptions || 0,
      subscriptionDistribution: [
        { status: 'active', label: 'Active', count: s.active_subscriptions || 0 },
        { status: 'trial', label: 'Trial', count: s.trial_subscriptions || 0 },
        { status: 'past_due', label: 'Past Due', count: s.past_due_subscriptions || 0 },
        { status: 'expired', label: 'Expired', count: s.expired_subscriptions || 0 },
        { status: 'cancelled', label: 'Cancelled', count: s.cancelled_subscriptions || 0 },
      ],
      businessesByEdition: edRows.rows,
      growthSeries: growthRows.rows,
      recentTenants: recentTenants.rows,
      businessesRequiringAttention: attentionRows.rows,
      totalWorkshops: wsRows.rows[0]?.count || 0,
      totalActiveUsers: userRows.rows[0]?.count || 0,
      totalPlatformAdmins: userRows.rows[0]?.platform_admins || 0,
      totalTenantUsers: userRows.rows[0]?.tenant_users || 0,
      totalActiveWorkOrders: woRows.rows[0]?.count || 0,
      recentPlatformEvents: recentAudit.rows,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/platform/editions
router.get('/editions', async (req, res, next) => {
  try {
    const includeInactive = req.query.includeInactive === 'true';
    const { rows: editions } = await query(`
      SELECT pe.id, pe.key, pe.name, pe.description, pe.is_system, pe.is_template, pe.is_active, pe.default_user_limit,
             pe.created_at, pe.updated_at,
             COUNT(em.id) FILTER (WHERE em.availability = 'included')::int AS included_module_count,
             COUNT(em.id) FILTER (WHERE em.availability = 'optional')::int AS optional_module_count,
             COUNT(DISTINCT d.id)::int AS business_count
      FROM product_editions pe
      LEFT JOIN edition_modules em ON em.edition_id = pe.id
      LEFT JOIN dealerships d ON d.edition_id = pe.id
      ${includeInactive ? '' : 'WHERE pe.is_active = TRUE'}
      GROUP BY pe.id
      ORDER BY pe.is_system DESC, pe.name ASC
    `);

    const { rows: editionModules } = await query(`
      SELECT em.edition_id, m.id AS module_id, m.key, m.name, m.category, m.is_core, m.is_implemented,
             em.availability, em.default_enabled
      FROM edition_modules em
      JOIN platform_modules m ON m.id = em.module_id
      WHERE m.is_active = TRUE
      ORDER BY m.sort_order ASC, m.name ASC
    `);

    const { rows: allModules } = await query(`
      SELECT id, key, name, description, category, depends_on, sort_order, is_core, is_implemented
      FROM platform_modules
      WHERE is_active = TRUE
      ORDER BY sort_order ASC, name ASC
    `);

    const items = editions.map((ed) => ({
      ...ed,
      modules: editionModules.filter((em) => em.edition_id === ed.id),
    }));

    res.json({ total: items.length, items, allModules });
  } catch (err) {
    next(err);
  }
});

// GET /api/platform/tenants
router.get('/tenants', async (req, res, next) => {
  try {
    const { status, edition, subscriptionStatus, businessType, search, sortBy = 'created_at', sortDir = 'asc', limit, offset } = req.query;
    const conditions = [];
    const params = [];

    if (status && status !== 'all') {
      params.push(String(status));
      conditions.push(`COALESCE(d.status, CASE WHEN d.is_active THEN 'active' ELSE 'suspended' END) = $${params.length}`);
    }
    if (edition && edition !== 'all') {
      params.push(String(edition));
      conditions.push(`pe.key = $${params.length}`);
    }
    if (subscriptionStatus && subscriptionStatus !== 'all') {
      params.push(String(subscriptionStatus));
      conditions.push(`d.subscription_status = $${params.length}`);
    }
    if (businessType && businessType !== 'all') {
      params.push(String(businessType));
      conditions.push(`d.business_type = $${params.length}`);
    }
    if (search && String(search).trim()) {
      params.push(`%${String(search).trim()}%`);
      conditions.push(`(d.name ILIKE $${params.length} OR d.code ILIKE $${params.length} OR d.city ILIKE $${params.length})`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sortCols = {
      name: 'd.name',
      code: 'd.code',
      created_at: 'd.created_at',
      status: 'd.status',
      subscription_status: 'd.subscription_status',
      user_count: 'user_count',
    };
    const orderCol = sortCols[String(sortBy)] || 'd.created_at';
    const orderDir = String(sortDir).toLowerCase() === 'desc' ? 'DESC' : 'ASC';

    const countRes = await query(
      `SELECT COUNT(*)::int AS cnt FROM dealerships d LEFT JOIN product_editions pe ON pe.id = d.edition_id ${whereClause}`,
      params
    );

    const pagParams = [...params];
    let limitSql = '';
    if (limit) {
      pagParams.push(Math.min(parseInt(limit, 10) || 50, 200));
      pagParams.push(Math.max(parseInt(offset, 10) || 0, 0));
      limitSql = `LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
    }

    const { rows: dealerships } = await query(
      `SELECT
         d.id, d.name, d.code, d.city, d.country, d.business_type, d.subscription_plan,
         d.address, d.phone, d.email, d.ntn, d.strn, d.is_active,
         COALESCE(d.status, CASE WHEN d.is_active THEN 'active' ELSE 'suspended' END) AS status,
         d.subscription_status, d.grace_period_days, d.past_due_since, d.grace_extended_until,
         d.restricted_access_policy, d.user_limit_override, d.trial_ends_at, d.subscription_ends_at,
         d.suspended_at, d.suspension_reason, d.archived_at, d.config_notes, d.created_at,
         pe.id AS edition_id, pe.key AS edition_key, pe.name AS edition_name,
         COUNT(DISTINCT w.id)::int AS workshop_count,
         COUNT(DISTINCT m.user_id) FILTER (WHERE m.is_active = TRUE)::int AS user_count,
         (SELECT MAX(a.created_at) FROM audit_log a WHERE a.dealership_id = d.id OR a.workshop_id = ANY(ARRAY_AGG(w.id))) AS last_activity_at
       FROM dealerships d
       LEFT JOIN product_editions pe ON pe.id = d.edition_id
       LEFT JOIN workshops w ON w.dealership_id = d.id
       LEFT JOIN workshop_memberships m ON m.workshop_id = w.id
       ${whereClause}
       GROUP BY d.id, pe.id
       ORDER BY ${orderCol} ${orderDir}
       ${limitSql}`,
      pagParams
    );

    const { rows: workshops } = await query(`
      SELECT id, dealership_id, name, city, phone, email, is_active
      FROM workshops
      ORDER BY name ASC
    `);

    const tenants = await Promise.all(
      dealerships.map(async (dl) => {
        const caps = await resolveTenantCapabilities(dl.id);
        const enabledModuleCount = caps
          ? Object.values(caps.modules).filter(Boolean).length
          : 0;
        return {
          ...dl,
          subscription: computeSubscriptionState(dl),
          enabledModuleCount,
          workshops: workshops.filter((w) => w.dealership_id === dl.id),
        };
      })
    );

    res.json({ total: countRes.rows[0]?.cnt ?? tenants.length, items: tenants });
  } catch (err) {
    next(err);
  }
});

const onboardTenantSchema = z.object({
  dealershipName: z.string().min(3),
  dealershipCode: z.string().min(2).max(20).toUpperCase(),
  businessType: z.string().optional().default('independent_workshop'),
  country: z.string().optional().default('Pakistan'),
  city: z.string().min(2),
  address: z.string().optional().default(''),
  phone: z.string().optional().default(''),
  email: z.string().email(),
  directorName: z.string().min(2),
  directorEmail: z.string().email(),
  directorPassword: z.string().min(8),
  editionKey: z.string().min(2).optional().default('workshop'),
  subscriptionPlan: z.string().optional().default('standard'),
  status: z.enum(['active', 'pending']).optional().default('active'),
  subscriptionStatus: z.enum(['trial', 'active', 'past_due', 'cancelled', 'expired']).optional().default('active'),
  gracePeriodDays: z.number().int().min(0).max(90).optional().default(7),
  restrictedAccessPolicy: z.enum(['warn_only', 'read_only', 'suspended']).optional().default('warn_only'),
  userLimitOverride: z.number().int().positive().nullable().optional().default(null),
  trialDays: z.number().int().min(1).max(365).optional(),
  subscriptionEndsAt: z.string().nullable().optional(),
  enabledModules: z.array(z.string()).optional(),
  moduleOverrides: z.array(
    z.object({
      moduleKey: z.string().min(1),
      isEnabled: z.boolean(),
      explicitGrant: z.boolean().optional().default(false),
    })
  ).optional(),
  featureOverrides: z.array(
    z.object({
      featureKey: z.string().min(1),
      isEnabled: z.boolean(),
    })
  ).optional(),
  pageOverrides: z.array(
    z.object({
      pageKey: z.string().min(1),
      isVisible: z.boolean(),
      customLabel: z.string().nullable().optional(),
      customGroup: z.string().nullable().optional(),
      sortOrder: z.number().int().nullable().optional(),
    })
  ).optional(),
  configNotes: z.string().optional().default(''),
});

// POST /api/platform/tenants/validate - Pre-validate uniqueness before creation
router.post('/tenants/validate', async (req, res, next) => {
  try {
    const { dealershipCode, email, directorEmail } = req.body || {};
    const errors = {};
    const warnings = [];

    if (dealershipCode && String(dealershipCode).trim()) {
      const code = String(dealershipCode).trim().toUpperCase();
      const { rows } = await query(`SELECT id, name FROM dealerships WHERE UPPER(code) = $1`, [code]);
      if (rows.length > 0) {
        errors.dealershipCode = `Business code '${code}' is already in use by ${rows[0].name}.`;
      }
    }

    if (email && String(email).trim()) {
      const bizEmail = String(email).trim().toLowerCase();
      const { rows } = await query(`SELECT id, name, code FROM dealerships WHERE LOWER(email) = $1`, [bizEmail]);
      if (rows.length > 0) {
        warnings.push(`Business email '${bizEmail}' is already associated with ${rows[0].name} (${rows[0].code}).`);
      }
    }

    if (directorEmail && String(directorEmail).trim()) {
      const admEmail = String(directorEmail).trim().toLowerCase();
      const { rows } = await query(`SELECT id, full_name, is_platform_admin FROM users WHERE LOWER(email) = $1`, [admEmail]);
      if (rows.length > 0) {
        if (rows[0].is_platform_admin) {
          errors.directorEmail = `Email '${admEmail}' belongs to a Platform Super Admin and cannot be assigned as a tenant administrator.`;
        } else {
          errors.directorEmail = `An account with email '${admEmail}' already exists (${rows[0].full_name}). Use a unique login email for the new business administrator.`;
        }
      }
    }

    res.json({ valid: Object.keys(errors).length === 0, errors, warnings });
  } catch (err) {
    next(err);
  }
});

// POST /api/platform/tenants - Onboard new tenant business
router.post('/tenants', async (req, res, next) => {
  try {
    const parsed = onboardTenantSchema.safeParse(req.body);
    if (!parsed.success) {
      const msg = parsed.error?.issues?.[0]?.message || parsed.error?.message || 'Invalid tenant onboarding data';
      throw new ValidationError(msg);
    }
    const data = parsed.data;

    const { rows: existingCode } = await query(
      `SELECT id FROM dealerships WHERE code = $1`,
      [data.dealershipCode]
    );
    if (existingCode.length > 0) {
      throw new ConflictError(`Dealership code '${data.dealershipCode}' is already registered.`);
    }

    const { rows: edRows } = await query(
      `SELECT id, key, name FROM product_editions WHERE key = $1`,
      [data.editionKey]
    );
    if (edRows.length === 0) {
      throw new ValidationError(`Product edition '${data.editionKey}' not found.`);
    }
    const edition = edRows[0];

    const result = await withTransaction(async (client) => {
      const trialEndsAt = data.subscriptionStatus === 'trial'
        ? new Date(Date.now() + (data.trialDays || 14) * 24 * 60 * 60 * 1000)
        : null;
      const pastDueSince = data.subscriptionStatus === 'past_due' ? new Date() : null;

      // 1. Create Dealership with Edition, Status & Subscription
      const { rows: dlRows } = await client.query(
        `INSERT INTO dealerships (
           name, code, business_type, country, city, address, phone, email, is_active,
           edition_id, subscription_plan, status, subscription_status, grace_period_days,
           restricted_access_policy, user_limit_override, trial_ends_at, subscription_ends_at, past_due_since, config_notes
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
         RETURNING id, name, code, business_type, country, city, status, subscription_status, subscription_plan, created_at`,
        [
          data.dealershipName,
          data.dealershipCode,
          data.businessType,
          data.country,
          data.city,
          data.address,
          data.phone,
          data.email,
          data.status === 'active',
          edition.id,
          data.subscriptionPlan,
          data.status,
          data.subscriptionStatus,
          data.gracePeriodDays,
          data.restrictedAccessPolicy,
          data.userLimitOverride,
          trialEndsAt,
          data.subscriptionEndsAt || null,
          pastDueSince,
          data.configNotes || null,
        ]
      );
      const dealership = dlRows[0];

      // 2. Apply initial module, feature & page overrides + server-side dependency validation
      const { rows: allEdMods } = await client.query(
        `SELECT m.id, m.key, m.name, m.is_core, m.depends_on,
                COALESCE(em.availability, 'unavailable') AS availability,
                COALESCE(em.default_enabled, FALSE) AS default_enabled
         FROM platform_modules m
         LEFT JOIN edition_modules em ON em.module_id = m.id AND em.edition_id = $1
         WHERE m.is_active = TRUE`,
        [edition.id]
      );
      const modByKey = new Map(allEdMods.map((m) => [m.key, m]));
      const effectiveModMap = new Map(
        allEdMods.map((m) => [m.key, Boolean(m.is_core || m.default_enabled)])
      );

      // Legacy enabledModules array support
      if (Array.isArray(data.enabledModules) && data.enabledModules.length > 0) {
        for (const key of data.enabledModules) {
          const m = modByKey.get(key);
          if (!m || m.is_core) continue;
          const explicitGrant = m.availability === 'unavailable';
          effectiveModMap.set(key, true);
          await client.query(
            `INSERT INTO tenant_module_overrides (dealership_id, module_id, is_enabled, explicit_grant, reason, updated_by)
             VALUES ($1, $2, TRUE, $3, $4, $5)
             ON CONFLICT (dealership_id, module_id)
             DO UPDATE SET is_enabled = TRUE, explicit_grant = EXCLUDED.explicit_grant, reason = EXCLUDED.reason, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
            [dealership.id, m.id, explicitGrant, 'Initial onboarding module selection', req.user.id]
          );
        }
      }

      // Structured moduleOverrides support (enable or disable)
      if (Array.isArray(data.moduleOverrides) && data.moduleOverrides.length > 0) {
        for (const ov of data.moduleOverrides) {
          const m = modByKey.get(ov.moduleKey);
          if (!m) throw new ValidationError(`Unknown module '${ov.moduleKey}'.`);
          if (m.is_core && !ov.isEnabled) {
            throw new BusinessRuleError(`Core module '${m.name}' cannot be disabled.`);
          }
          if (m.availability === 'unavailable' && ov.isEnabled && !ov.explicitGrant && edition.key !== 'custom') {
            throw new BusinessRuleError(`Module '${m.name}' is not available in ${edition.name} without an explicit grant.`);
          }
          effectiveModMap.set(m.key, Boolean(ov.isEnabled));
          const explicitGrant = Boolean(ov.explicitGrant || (m.availability === 'unavailable' && ov.isEnabled));
          await client.query(
            `INSERT INTO tenant_module_overrides (dealership_id, module_id, is_enabled, explicit_grant, reason, updated_by)
             VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT (dealership_id, module_id)
             DO UPDATE SET is_enabled = EXCLUDED.is_enabled, explicit_grant = EXCLUDED.explicit_grant, reason = EXCLUDED.reason, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
            [dealership.id, m.id, Boolean(ov.isEnabled), explicitGrant, 'Onboarding configuration', req.user.id]
          );
        }
      }

      // Enforce module dependencies server-side before committing
      for (const m of allEdMods) {
        if (!effectiveModMap.get(m.key)) continue;
        for (const depKey of m.depends_on || []) {
          if (!effectiveModMap.get(depKey)) {
            const depName = modByKey.get(depKey)?.name || depKey;
            throw new BusinessRuleError(
              `Module '${m.name}' requires '${depName}' (${depKey}) to be enabled.`
            );
          }
        }
      }

      // Optional feature overrides
      if (Array.isArray(data.featureOverrides) && data.featureOverrides.length > 0) {
        for (const fv of data.featureOverrides) {
          const { rows: fRows } = await client.query(`SELECT id FROM platform_features WHERE key = $1`, [fv.featureKey]);
          if (fRows.length === 0) continue;
          await client.query(
            `INSERT INTO tenant_feature_overrides (dealership_id, feature_id, is_enabled, explicit_grant, reason, updated_by)
             VALUES ($1, $2, $3, FALSE, 'Onboarding configuration', $4)
             ON CONFLICT (dealership_id, feature_id)
             DO UPDATE SET is_enabled = EXCLUDED.is_enabled, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
            [dealership.id, fRows[0].id, Boolean(fv.isEnabled), req.user.id]
          );
        }
      }

      // Optional page overrides
      if (Array.isArray(data.pageOverrides) && data.pageOverrides.length > 0) {
        for (const pv of data.pageOverrides) {
          const { rows: pRows } = await client.query(`SELECT id FROM platform_pages WHERE key = $1`, [pv.pageKey]);
          if (pRows.length === 0) continue;
          await client.query(
            `INSERT INTO page_configurations (scope_type, dealership_id, page_id, custom_label, custom_group, sort_order, is_visible, updated_by, updated_at)
             VALUES ('tenant', $1, $2, $3, $4, $5, $6, $7, NOW())
             ON CONFLICT (dealership_id, page_id) WHERE scope_type = 'tenant'
             DO UPDATE SET custom_label = EXCLUDED.custom_label, custom_group = EXCLUDED.custom_group, sort_order = EXCLUDED.sort_order, is_visible = EXCLUDED.is_visible, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
            [dealership.id, pRows[0].id, pv.customLabel || null, pv.customGroup ?? null, pv.sortOrder ?? null, Boolean(pv.isVisible), req.user.id]
          );
        }
      }

      // 3. Create Default Workshop
      const { rows: wsRows } = await client.query(
        `INSERT INTO workshops (dealership_id, name, address, city, phone, email)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, name`,
        [dealership.id, `${dealership.name} Main Workshop`, data.address, data.city, data.phone, data.email]
      );
      const workshop = wsRows[0];

      // 4. Create Standard Departments
      const standardDepts = [
        { code: 'DEP-SLS', name: 'Vehicle Sales' },
        { code: 'DEP-MEC', name: 'Mechanical Workshop' },
        { code: 'DEP-BNP', name: 'Body & Paint' },
        { code: 'DEP-PRT', name: 'Spare Parts' },
        { code: 'DEP-ACC', name: 'Accounts & Finance' },
      ];
      for (const d of standardDepts) {
        await client.query(
          `INSERT INTO departments (dealership_id, code, name)
           VALUES ($1, $2, $3)`,
          [dealership.id, d.code, d.name]
        );
      }

      // 5. Create Standard 7 Roles with Permissions
      const standardRoles = [
        {
          code: 'director',
          name: 'Managing Director',
          dept: 'DEP-ACC',
          desc: 'Full operational and executive authority across all dealership modules.',
          perms: [
            ['work_orders', true, true, true, true, true, true, true],
            ['bookings', true, true, true, true, true, true, true],
            ['invoices', true, true, true, true, true, true, true],
            ['payments', true, true, true, true, true, true, true],
            ['inventory', true, true, true, true, true, true, true],
            ['suppliers', true, true, true, true, true, true, true],
            ['customers', true, true, true, true, true, true, true],
            ['vehicles', true, true, true, true, true, true, true],
            ['documents', true, true, true, true, true, true, true],
            ['approvals', true, true, true, true, true, true, true],
            ['expenses', true, true, true, true, true, true, true],
            ['reports', true, true, true, true, true, true, true],
            ['organization', true, true, true, true, true, true, true],
          ],
        },
        {
          code: 'service_advisor',
          name: 'Service Advisor',
          dept: 'DEP-MEC',
          desc: 'Front desk reception, customer bookings, job estimates, and work orders.',
          perms: [
            ['work_orders', true, true, true, false, true, false, false],
            ['bookings', true, true, true, false, true, false, false],
            ['customers', true, true, true, false, true, false, false],
            ['vehicles', true, true, true, false, true, false, false],
            ['invoices', true, true, false, false, false, false, false],
            ['inventory', true, false, false, false, false, false, false],
            ['approvals', true, true, false, false, false, false, false],
          ],
        },
        {
          code: 'technician',
          name: 'Technician',
          dept: 'DEP-MEC',
          desc: 'Mechanical bay diagnostics, checklist completion, and labor recording.',
          perms: [
            ['work_orders', true, false, true, false, false, false, false],
            ['bookings', true, false, false, false, false, false, false],
            ['vehicles', true, false, false, false, false, false, false],
            ['inventory', true, false, false, false, false, false, false],
          ],
        },
        {
          code: 'storekeeper',
          name: 'Parts Storekeeper',
          dept: 'DEP-PRT',
          desc: 'Warehouse parts catalog, parts issuance, and stock adjustments.',
          perms: [
            ['inventory', true, true, true, false, true, false, false],
            ['parts', true, true, true, false, true, false, false],
            ['suppliers', true, true, true, false, false, false, false],
            ['work_orders', true, false, false, false, false, false, false],
          ],
        },
        {
          code: 'cashier',
          name: 'Cashier',
          dept: 'DEP-ACC',
          desc: 'Customer payment collection, receipt issuance, and cashier settlement.',
          perms: [
            ['invoices', true, false, false, false, true, false, false],
            ['payments', true, true, false, false, true, false, false],
            ['customers', true, false, false, false, false, false, false],
            ['cashier', true, true, true, false, true, false, false],
          ],
        },
        {
          code: 'accounts_manager',
          name: 'Accounts Manager',
          dept: 'DEP-ACC',
          desc: 'General ledger, invoice approvals, financial reports, and expenses.',
          perms: [
            ['invoices', true, true, true, true, true, true, false],
            ['payments', true, true, true, true, true, true, false],
            ['expenses', true, true, true, true, true, false, false],
            ['approvals', true, false, false, true, false, false, false],
            ['reports', true, false, false, false, true, false, false],
            ['customers', true, false, false, false, true, false, false],
          ],
        },
        {
          code: 'salesperson',
          name: 'Salesperson',
          dept: 'DEP-SLS',
          desc: 'Vehicle sales leads, customer inquiries, and KYC document uploads.',
          perms: [
            ['customers', true, true, true, false, false, false, false],
            ['documents', true, true, false, false, false, false, false],
            ['vehicles', true, true, false, false, false, false, false],
            ['work_orders', true, false, false, false, false, false, false],
          ],
        },
      ];

      let directorRoleId = null;
      for (const r of standardRoles) {
        const { rows: roleRows } = await client.query(
          `INSERT INTO roles (dealership_id, code, name, department_code, description)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING id`,
          [dealership.id, r.code, r.name, r.dept, r.desc]
        );
        const roleId = roleRows[0].id;
        if (r.code === 'director') {
          directorRoleId = roleId;
        }

        for (const p of r.perms) {
          await client.query(
            `INSERT INTO role_permissions (
              role_id, resource, can_view, can_create, can_edit,
              can_approve, can_export, can_reverse, can_delete
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
            [roleId, p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7]]
          );
        }
      }

      await client.query('SELECT provision_cashier_workshop($1)', [workshop.id]);

      // 6. Seed Document Sequences
      const seqTypes = ['job_card', 'sales_booking', 'money_receipt', 'sales_invoice', 'purchase_order', 'gate_pass'];
      for (const st of seqTypes) {
        await client.query(
          `INSERT INTO document_sequences (dealership_id, department_code, document_type, fiscal_year, last_number, prefix)
           VALUES ($1, 'DEP-MEC', $2, 2026, 0, $3)
           ON CONFLICT DO NOTHING`,
          [dealership.id, st, `${dealership.code}-MEC`]
        );
      }

      // 7. Create Director User and Membership (never elevate to platform admin, never reuse platform admin)
      const hash = bcryptjs.hashSync(data.directorPassword, 10);
      const normalizedAdminEmail = data.directorEmail.toLowerCase().trim();
      const { rows: existingUser } = await client.query(
        `SELECT id, is_platform_admin FROM users WHERE LOWER(email) = $1`,
        [normalizedAdminEmail]
      );
      if (existingUser.length > 0) {
        if (existingUser[0].is_platform_admin) {
          throw new ConflictError(`Email '${normalizedAdminEmail}' belongs to a Platform Super Admin and cannot be assigned as a tenant administrator.`);
        }
        throw new ConflictError(`An administrator account with email '${normalizedAdminEmail}' already exists.`);
      }

      const { rows: newUser } = await client.query(
        `INSERT INTO users (full_name, email, password_hash, is_active, is_platform_admin)
         VALUES ($1, $2, $3, TRUE, FALSE)
         RETURNING id`,
        [data.directorName, normalizedAdminEmail, hash]
      );
      const directorUserId = newUser[0].id;

      await client.query(
        `INSERT INTO workshop_memberships (workshop_id, user_id, role, role_id, department_code, is_active)
         VALUES ($1, $2, 'owner', $3, 'DEP-ACC', true)
         ON CONFLICT (workshop_id, user_id) DO UPDATE SET role_id = $3, is_active = true`,
        [workshop.id, directorUserId, directorRoleId]
      );

      // 8. Record platform onboarding in immutable audit trail
      await logAudit({
        workshopId: null,
        dealershipId: dealership.id,
        departmentCode: 'DEP-PLT',
        actorId: req.user.id,
        action: 'PLATFORM_TENANT_CREATED',
        entityType: 'dealership',
        entityId: dealership.id,
        beforeState: null,
        afterState: {
          name: dealership.name,
          code: dealership.code,
          editionKey: edition.key,
          status: dealership.status,
          subscriptionStatus: dealership.subscription_status,
          enabledModules: data.enabledModules || [],
        },
        ipAddress: req.ip,
        client,
      });

      return {
        dealership,
        workshop,
        edition,
        director: {
          id: directorUserId,
          email: data.directorEmail,
          fullName: data.directorName,
          role: 'director',
        },
      };
    });

    res.status(201).json({
      success: true,
      message: `Tenant '${result.dealership.name}' (${result.dealership.code}) onboarded on ${result.edition.name}.`,
      tenant: result.dealership,
      workshop: result.workshop,
      edition: result.edition,
      director: result.director,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/platform/tenants/:id - Detailed tenant configuration & activity
router.get('/tenants/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { rows: dlRows } = await query(
      `SELECT d.*, pe.key AS edition_key, pe.name AS edition_name,
              u_susp.full_name AS suspended_by_name,
              (SELECT COUNT(*)::int FROM workshop_memberships wm JOIN workshops w2 ON w2.id = wm.workshop_id WHERE w2.dealership_id = d.id AND wm.is_active = TRUE) AS active_user_count
       FROM dealerships d
       LEFT JOIN product_editions pe ON pe.id = d.edition_id
       LEFT JOIN users u_susp ON u_susp.id = d.suspended_by
       WHERE d.id = $1`,
      [id]
    );

    if (dlRows.length === 0) {
      throw new NotFoundError('Business / Tenant');
    }

    const [wsRows, deptRows, caps, auditRows] = await Promise.all([
      query(`SELECT id, name, city, phone, email, is_active FROM workshops WHERE dealership_id = $1 ORDER BY created_at`, [id]),
      query(`SELECT id, name, code, is_active FROM departments WHERE dealership_id = $1 ORDER BY code`, [id]),
      resolveTenantCapabilities(id, { useCache: false }),
      query(
        `SELECT a.id, a.action, a.entity_type, a.entity_id, a.before_state, a.after_state, a.metadata, a.created_at,
                u.full_name AS actor_name, u.email AS actor_email
         FROM audit_log a
         LEFT JOIN users u ON u.id = a.user_id
         WHERE a.dealership_id = $1
         ORDER BY a.created_at DESC
         LIMIT 30`,
        [id]
      ),
    ]);

    const dl = dlRows[0];
    res.json({
      tenant: {
        ...dl,
        status: dl.status || (dl.is_active ? 'active' : 'suspended'),
        subscription: computeSubscriptionState(dl),
      },
      workshops: wsRows.rows,
      departments: deptRows.rows,
      capabilities: caps,
      auditTrail: auditRows.rows,
    });
  } catch (err) {
    next(err);
  }
});

const updateTenantSchema = z.object({
  name: z.string().min(2).optional(),
  businessType: z.string().optional(),
  country: z.string().optional(),
  city: z.string().min(2).optional(),
  address: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email().optional(),
  ntn: z.string().optional(),
  strn: z.string().optional(),
  subscriptionPlan: z.string().optional(),
  subscriptionStatus: z.enum(['trial', 'active', 'past_due', 'cancelled', 'expired']).optional(),
  gracePeriodDays: z.number().int().min(0).max(90).optional(),
  restrictedAccessPolicy: z.enum(['warn_only', 'read_only', 'suspended']).optional(),
  userLimitOverride: z.number().int().positive().nullable().optional(),
  trialEndsAt: z.string().nullable().optional(),
  subscriptionEndsAt: z.string().nullable().optional(),
  configNotes: z.string().nullable().optional(),
});

// PATCH /api/platform/tenants/:id - Edit business profile & subscription settings
router.patch('/tenants/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const parsed = updateTenantSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error?.issues?.[0]?.message || 'Invalid business update payload');
    }
    const data = parsed.data;

    const updated = await withTransaction(async (client) => {
      const { rows: beforeRows } = await client.query(`SELECT * FROM dealerships WHERE id = $1`, [id]);
      if (beforeRows.length === 0) {
        throw new NotFoundError('Business / Tenant');
      }
      const before = beforeRows[0];

      const columnMap = {
        name: 'name',
        businessType: 'business_type',
        country: 'country',
        city: 'city',
        address: 'address',
        phone: 'phone',
        email: 'email',
        ntn: 'ntn',
        strn: 'strn',
        subscriptionPlan: 'subscription_plan',
        subscriptionStatus: 'subscription_status',
        gracePeriodDays: 'grace_period_days',
        restrictedAccessPolicy: 'restricted_access_policy',
        userLimitOverride: 'user_limit_override',
        trialEndsAt: 'trial_ends_at',
        subscriptionEndsAt: 'subscription_ends_at',
        configNotes: 'config_notes',
      };

      const setClauses = [];
      const values = [];
      for (const [field, col] of Object.entries(columnMap)) {
        if (data[field] !== undefined) {
          values.push(data[field]);
          setClauses.push(`${col} = $${values.length}`);
        }
      }

      // Handle past_due grace clock automatically
      if (data.subscriptionStatus === 'past_due' && before.subscription_status !== 'past_due') {
        setClauses.push(`past_due_since = NOW()`);
      } else if (data.subscriptionStatus && data.subscriptionStatus !== 'past_due' && before.subscription_status === 'past_due') {
        setClauses.push(`past_due_since = NULL`, `grace_extended_until = NULL`);
      }

      if (setClauses.length === 0) {
        return before;
      }

      setClauses.push(`updated_at = NOW()`);
      values.push(id);

      const { rows: afterRows } = await client.query(
        `UPDATE dealerships SET ${setClauses.join(', ')} WHERE id = $${values.length} RETURNING *`,
        values
      );
      const after = afterRows[0];

      await logAudit({
        workshopId: null,
        dealershipId: id,
        departmentCode: 'DEP-PLT',
        actorId: req.user.id,
        action: 'PLATFORM_TENANT_UPDATED',
        entityType: 'dealership',
        entityId: id,
        beforeState: {
          name: before.name,
          city: before.city,
          subscription_status: before.subscription_status,
          grace_period_days: before.grace_period_days,
          restricted_access_policy: before.restricted_access_policy,
          user_limit_override: before.user_limit_override,
        },
        afterState: {
          name: after.name,
          city: after.city,
          subscription_status: after.subscription_status,
          grace_period_days: after.grace_period_days,
          restricted_access_policy: after.restricted_access_policy,
          user_limit_override: after.user_limit_override,
        },
        ipAddress: req.ip,
        client,
      });

      return after;
    });

    invalidateTenantCapabilities(id);
    res.json({
      success: true,
      message: 'Business settings updated.',
      tenant: { ...updated, subscription: computeSubscriptionState(updated) },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/platform/tenants/:id/suspend - Suspend tenant without deleting data
router.post('/tenants/:id/suspend', async (req, res, next) => {
  try {
    const { id } = req.params;
    const reason = String(req.body?.reason || '').trim() || 'Suspended by Platform Super Admin';

    const updated = await withTransaction(async (client) => {
      const { rows: beforeRows } = await client.query(`SELECT * FROM dealerships WHERE id = $1`, [id]);
      if (beforeRows.length === 0) throw new NotFoundError('Business / Tenant');
      const before = beforeRows[0];

      const { rows: afterRows } = await client.query(
        `UPDATE dealerships
         SET status = 'suspended',
             is_active = FALSE,
             suspended_at = NOW(),
             suspended_by = $2,
             suspension_reason = $3,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [id, req.user.id, reason]
      );
      const after = afterRows[0];

      await logAudit({
        workshopId: null,
        dealershipId: id,
        departmentCode: 'DEP-PLT',
        actorId: req.user.id,
        action: 'PLATFORM_TENANT_SUSPENDED',
        entityType: 'dealership',
        entityId: id,
        beforeState: { status: before.status, is_active: before.is_active },
        afterState: { status: after.status, is_active: after.is_active, suspension_reason: reason },
        ipAddress: req.ip,
        client,
      });

      return after;
    });

    invalidateTenantCapabilities(id);
    res.json({ success: true, message: 'Business suspended. All tenant data remains preserved.', tenant: updated });
  } catch (err) {
    next(err);
  }
});

// POST /api/platform/tenants/:id/reactivate - Reactivate suspended/pending/archived tenant
router.post('/tenants/:id/reactivate', async (req, res, next) => {
  try {
    const { id } = req.params;
    const activateSubscription = Boolean(req.body?.activateSubscription);

    const updated = await withTransaction(async (client) => {
      const { rows: beforeRows } = await client.query(`SELECT * FROM dealerships WHERE id = $1`, [id]);
      if (beforeRows.length === 0) throw new NotFoundError('Business / Tenant');
      const before = beforeRows[0];

      const { rows: afterRows } = await client.query(
        `UPDATE dealerships
         SET status = 'active',
             is_active = TRUE,
             suspended_at = NULL,
             suspended_by = NULL,
             suspension_reason = NULL,
             archived_at = NULL,
             subscription_status = CASE WHEN $2 THEN 'active' ELSE subscription_status END,
             past_due_since = CASE WHEN $2 THEN NULL ELSE past_due_since END,
             grace_extended_until = CASE WHEN $2 THEN NULL ELSE grace_extended_until END,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [id, activateSubscription]
      );
      const after = afterRows[0];

      await logAudit({
        workshopId: null,
        dealershipId: id,
        departmentCode: 'DEP-PLT',
        actorId: req.user.id,
        action: 'PLATFORM_TENANT_REACTIVATED',
        entityType: 'dealership',
        entityId: id,
        beforeState: { status: before.status, subscription_status: before.subscription_status },
        afterState: { status: after.status, subscription_status: after.subscription_status },
        ipAddress: req.ip,
        client,
      });

      return after;
    });

    invalidateTenantCapabilities(id);
    res.json({ success: true, message: 'Business reactivated.', tenant: updated });
  } catch (err) {
    next(err);
  }
});

// POST /api/platform/tenants/:id/archive - Archive tenant (offboard without deletion)
router.post('/tenants/:id/archive', async (req, res, next) => {
  try {
    const { id } = req.params;
    const updated = await withTransaction(async (client) => {
      const { rows: beforeRows } = await client.query(`SELECT * FROM dealerships WHERE id = $1`, [id]);
      if (beforeRows.length === 0) throw new NotFoundError('Business / Tenant');
      const before = beforeRows[0];

      const { rows: afterRows } = await client.query(
        `UPDATE dealerships
         SET status = 'archived',
             is_active = FALSE,
             archived_at = NOW(),
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [id]
      );
      const after = afterRows[0];

      await logAudit({
        workshopId: null,
        dealershipId: id,
        departmentCode: 'DEP-PLT',
        actorId: req.user.id,
        action: 'PLATFORM_TENANT_ARCHIVED',
        entityType: 'dealership',
        entityId: id,
        beforeState: { status: before.status },
        afterState: { status: after.status, archived_at: after.archived_at },
        ipAddress: req.ip,
        client,
      });

      return after;
    });

    invalidateTenantCapabilities(id);
    res.json({ success: true, message: 'Business archived. Data remains preserved.', tenant: updated });
  } catch (err) {
    next(err);
  }
});

// POST /api/platform/tenants/:id/extend-grace - Extend past-due grace period
router.post('/tenants/:id/extend-grace', async (req, res, next) => {
  try {
    const { id } = req.params;
    const extraDays = parseInt(req.body?.extraDays ?? 7, 10);
    if (!Number.isFinite(extraDays) || extraDays < 1 || extraDays > 90) {
      throw new ValidationError('extraDays must be between 1 and 90.');
    }

    const updated = await withTransaction(async (client) => {
      const { rows: beforeRows } = await client.query(`SELECT * FROM dealerships WHERE id = $1`, [id]);
      if (beforeRows.length === 0) throw new NotFoundError('Business / Tenant');
      const before = beforeRows[0];

      const currentSub = computeSubscriptionState(before);
      const baseTime = currentSub.graceExpiresAt && new Date(currentSub.graceExpiresAt) > new Date()
        ? new Date(currentSub.graceExpiresAt).getTime()
        : Date.now();
      const newGraceUntil = new Date(baseTime + extraDays * 24 * 60 * 60 * 1000);

      const { rows: afterRows } = await client.query(
        `UPDATE dealerships
         SET grace_extended_until = $2,
             past_due_since = COALESCE(past_due_since, NOW()),
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [id, newGraceUntil]
      );
      const after = afterRows[0];

      await logAudit({
        workshopId: null,
        dealershipId: id,
        departmentCode: 'DEP-PLT',
        actorId: req.user.id,
        action: 'PLATFORM_TENANT_GRACE_EXTENDED',
        entityType: 'dealership',
        entityId: id,
        beforeState: { grace_extended_until: before.grace_extended_until, subscription_status: before.subscription_status },
        afterState: { grace_extended_until: after.grace_extended_until, extraDays },
        ipAddress: req.ip,
        client,
      });

      return after;
    });

    invalidateTenantCapabilities(id);
    res.json({
      success: true,
      message: `Subscription grace period extended by ${extraDays} day(s).`,
      subscription: computeSubscriptionState(updated),
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/platform/tenants/:id/edition - Assign or switch edition without altering user permissions
router.put('/tenants/:id/edition', async (req, res, next) => {
  try {
    const { id } = req.params;
    const editionKey = String(req.body?.editionKey || '').trim();
    if (!editionKey) {
      throw new ValidationError('editionKey is required.');
    }

    const result = await withTransaction(async (client) => {
      const { rows: dlRows } = await client.query(
        `SELECT d.*, pe.key AS old_edition_key, pe.name AS old_edition_name
         FROM dealerships d
         LEFT JOIN product_editions pe ON pe.id = d.edition_id
         WHERE d.id = $1`,
        [id]
      );
      if (dlRows.length === 0) throw new NotFoundError('Business / Tenant');
      const before = dlRows[0];

      const { rows: edRows } = await client.query(
        `SELECT id, key, name FROM product_editions WHERE key = $1 AND is_active = TRUE`,
        [editionKey]
      );
      if (edRows.length === 0) throw new NotFoundError(`Product edition '${editionKey}'`);
      const nextEdition = edRows[0];

      // Prune incompatible non-explicit overrides under the new edition
      await client.query(
        `DELETE FROM tenant_module_overrides tmo
         USING edition_modules em
         WHERE tmo.dealership_id = $1
           AND tmo.explicit_grant = FALSE
           AND em.edition_id = $2
           AND em.module_id = tmo.module_id
           AND em.availability = 'unavailable'`,
        [id, nextEdition.id]
      );

      await client.query(
        `UPDATE dealerships SET edition_id = $2, updated_at = NOW() WHERE id = $1`,
        [id, nextEdition.id]
      );

      // IMPORTANT: Never modifies roles or role_permissions — existing user permissions remain untouched
      await logAudit({
        workshopId: null,
        dealershipId: id,
        departmentCode: 'DEP-PLT',
        actorId: req.user.id,
        action: 'PLATFORM_TENANT_EDITION_CHANGED',
        entityType: 'dealership',
        entityId: id,
        beforeState: { edition_key: before.old_edition_key, edition_name: before.old_edition_name },
        afterState: { edition_key: nextEdition.key, edition_name: nextEdition.name },
        metadata: { preservesUserPermissions: true },
        ipAddress: req.ip,
        client,
      });

      return nextEdition;
    });

    invalidateTenantCapabilities(id);
    const caps = await resolveTenantCapabilities(id, { useCache: false });
    res.json({
      success: true,
      message: `Business edition updated to ${result.name}. Existing user permissions preserved.`,
      capabilities: caps,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/platform/tenants/:id/modules - Get module matrix for a tenant
router.get('/tenants/:id/modules', async (req, res, next) => {
  try {
    const caps = await resolveTenantCapabilities(req.params.id, { useCache: false });
    if (!caps) throw new NotFoundError('Business / Tenant');
    res.json(caps);
  } catch (err) {
    next(err);
  }
});

const updateModulesSchema = z.object({
  overrides: z.array(
    z.object({
      moduleKey: z.string().min(1),
      isEnabled: z.boolean(),
      explicitGrant: z.boolean().optional().default(false),
      reason: z.string().optional(),
    })
  ),
});

// PUT /api/platform/tenants/:id/modules - Customize enabled modules for a tenant
router.put('/tenants/:id/modules', async (req, res, next) => {
  try {
    const { id } = req.params;
    const parsed = updateModulesSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error?.issues?.[0]?.message || 'Invalid module override payload');
    }

    const beforeCaps = await resolveTenantCapabilities(id, { useCache: false });
    if (!beforeCaps) throw new NotFoundError('Business / Tenant');

    await withTransaction(async (client) => {
      const detailByKey = new Map(beforeCaps.moduleDetails.map((m) => [m.key, m]));

      for (const ov of parsed.data.overrides) {
        const mod = detailByKey.get(ov.moduleKey);
        if (!mod) {
          throw new ValidationError(`Unknown module '${ov.moduleKey}'.`);
        }
        if (mod.isCore && !ov.isEnabled) {
          throw new BusinessRuleError(`Core module '${mod.name}' cannot be disabled.`);
        }
        if (mod.availability === 'unavailable' && ov.isEnabled && !ov.explicitGrant) {
          throw new BusinessRuleError(
            `Module '${mod.name}' is unavailable in the ${beforeCaps.tenant.edition.name} edition without an explicit Super Admin grant.`
          );
        }

        // If the desired state equals edition default and no explicit grant is needed, remove override cleanly
        if (!ov.explicitGrant && ov.isEnabled === mod.defaultEnabled) {
          await client.query(
            `DELETE FROM tenant_module_overrides WHERE dealership_id = $1 AND module_id = $2`,
            [id, mod.id]
          );
        } else {
          await client.query(
            `INSERT INTO tenant_module_overrides (dealership_id, module_id, is_enabled, explicit_grant, reason, updated_by, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, NOW())
             ON CONFLICT (dealership_id, module_id)
             DO UPDATE SET
               is_enabled = EXCLUDED.is_enabled,
               explicit_grant = EXCLUDED.explicit_grant,
               reason = EXCLUDED.reason,
               updated_by = EXCLUDED.updated_by,
               updated_at = NOW()`,
            [id, mod.id, ov.isEnabled, Boolean(ov.explicitGrant), ov.reason || 'Configured by Platform Super Admin', req.user.id]
          );
        }
      }

      const afterCaps = await (async () => {
        // Query inside transaction isn't necessary for audit diff; summarize requested changes
        return parsed.data.overrides.reduce((acc, item) => {
          acc[item.moduleKey] = item.isEnabled;
          return acc;
        }, {});
      })();

      await logAudit({
        workshopId: null,
        dealershipId: id,
        departmentCode: 'DEP-PLT',
        actorId: req.user.id,
        action: 'PLATFORM_TENANT_MODULES_UPDATED',
        entityType: 'dealership',
        entityId: id,
        beforeState: beforeCaps.modules,
        afterState: { ...beforeCaps.modules, ...afterCaps },
        metadata: { overridesCount: parsed.data.overrides.length, preservesUserPermissions: true },
        ipAddress: req.ip,
        client,
      });
    });

    invalidateTenantCapabilities(id);
    const updatedCaps = await resolveTenantCapabilities(id, { useCache: false });
    res.json({
      success: true,
      message: 'Tenant module configuration updated.',
      capabilities: updatedCaps,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/platform/tenants/:id/audit-trail - Tenant-specific platform & business audit history
router.get('/tenants/:id/audit-trail', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { limit = 50, offset = 0 } = req.query;
    const { rows } = await query(
      `SELECT a.id, a.action, a.entity_type, a.entity_id, a.department_code,
              a.before_state, a.after_state AS details, a.metadata, a.created_at,
              u.full_name AS actor_name, u.email AS actor_email,
              w.name AS workshop_name
       FROM audit_log a
       LEFT JOIN users u ON u.id = a.user_id
       LEFT JOIN workshops w ON w.id = a.workshop_id
       WHERE a.dealership_id = $1 OR w.dealership_id = $1
       ORDER BY a.created_at DESC
       LIMIT $2 OFFSET $3`,
      [id, Math.min(parseInt(limit, 10) || 50, 100), parseInt(offset, 10) || 0]
    );
    res.json({ total: rows.length, items: rows });
  } catch (err) {
    next(err);
  }
});

// GET /api/platform/audit-trail - Global cross-tenant audit log
router.get('/audit-trail', async (req, res, next) => {
  try {
    const { limit = 50, offset = 0 } = req.query;
    const { rows } = await query(`
      SELECT
        a.id, a.action, a.entity_type, a.entity_id, a.department_code,
        a.before_state, a.after_state as details, a.metadata, a.created_at,
        u.full_name as actor_name, u.email as actor_email,
        d.name as dealership_name, d.code as dealership_code,
        w.name as workshop_name
      FROM audit_log a
      LEFT JOIN users u ON u.id = a.user_id
      LEFT JOIN workshops w ON w.id = a.workshop_id
      LEFT JOIN dealerships d ON d.id = COALESCE(w.dealership_id, a.dealership_id)
      ORDER BY a.created_at DESC
      LIMIT $1 OFFSET $2
    `, [Math.min(parseInt(limit, 10) || 50, 100), parseInt(offset, 10) || 0]);

    res.json({ total: rows.length, items: rows });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// Phase 2: Canonical Registry, Edition Builder, Capabilities & Page Configs
// ==========================================

// GET /api/platform/registry - Canonical modules, features, dependencies & pages
router.get('/registry', async (req, res, next) => {
  try {
    const registry = await getCanonicalRegistry();
    res.json(registry);
  } catch (err) {
    next(err);
  }
});

const createEditionSchema = z.object({
  key: z.string().min(2).max(40).regex(/^[a-z0-9_-]+$/),
  name: z.string().min(2).max(80),
  description: z.string().optional().default(''),
  defaultUserLimit: z.number().int().positive().nullable().optional().default(null),
  baseEditionKey: z.string().optional().default('custom'),
  enabledModuleKeys: z.array(z.string()).optional(),
});

// POST /api/platform/editions - Create a reusable Custom Edition template
router.post('/editions', async (req, res, next) => {
  try {
    const parsed = createEditionSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error?.issues?.[0]?.message || 'Invalid edition template payload');
    }
    const data = parsed.data;

    const { rows: existing } = await query(`SELECT id FROM product_editions WHERE key = $1`, [data.key]);
    if (existing.length > 0) {
      throw new ConflictError(`Edition key '${data.key}' already exists.`);
    }

    const created = await withTransaction(async (client) => {
      const { rows: edRows } = await client.query(
        `INSERT INTO product_editions (key, name, description, is_system, is_template, default_user_limit)
         VALUES ($1, $2, $3, FALSE, TRUE, $4)
         RETURNING *`,
        [data.key, data.name, data.description, data.defaultUserLimit]
      );
      const edition = edRows[0];

      // Seed edition_modules from baseEditionKey or enabledModuleKeys
      const { rows: baseMods } = await client.query(
        `SELECT pm.id AS module_id, pm.key, pm.is_core,
                COALESCE(em.availability, 'optional') AS availability,
                COALESCE(em.default_enabled, FALSE) AS default_enabled
         FROM platform_modules pm
         LEFT JOIN product_editions pe ON pe.key = $1
         LEFT JOIN edition_modules em ON em.edition_id = pe.id AND em.module_id = pm.id
         WHERE pm.is_active = TRUE`,
        [data.baseEditionKey]
      );

      const enabledSet = data.enabledModuleKeys ? new Set(data.enabledModuleKeys) : null;
      for (const m of baseMods) {
        const isEnabled = m.is_core || (enabledSet ? enabledSet.has(m.key) : m.default_enabled);
        const avail = m.is_core ? 'included' : (isEnabled ? 'included' : (m.availability === 'unavailable' ? 'unavailable' : 'optional'));
        await client.query(
          `INSERT INTO edition_modules (edition_id, module_id, availability, default_enabled)
           VALUES ($1, $2, $3, $4)`,
          [edition.id, m.module_id, avail, isEnabled]
        );
      }

      // Derive edition_features from edition_modules
      await client.query(
        `INSERT INTO edition_features (edition_id, feature_id, availability, default_enabled)
         SELECT em.edition_id, pf.id, em.availability,
                CASE WHEN em.default_enabled AND pf.default_enabled THEN TRUE ELSE FALSE END
         FROM edition_modules em
         JOIN platform_features pf ON pf.module_id = em.module_id
         WHERE em.edition_id = $1`,
        [edition.id]
      );

      await logAudit({
        workshopId: null,
        dealershipId: null,
        departmentCode: 'DEP-PLT',
        actorId: req.user.id,
        action: 'PLATFORM_EDITION_TEMPLATE_CREATED',
        entityType: 'product_edition',
        entityId: edition.id,
        afterState: { key: edition.key, name: edition.name, baseEditionKey: data.baseEditionKey },
        ipAddress: req.ip,
        client,
      });

      return edition;
    });

    res.status(201).json({ success: true, edition: created });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/platform/editions/:id - Update edition metadata & module/feature defaults
router.patch('/editions/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, description, defaultUserLimit, isActive, moduleAssignments, featureAssignments } = req.body || {};

    await withTransaction(async (client) => {
      const { rows: edRows } = await client.query(`SELECT * FROM product_editions WHERE id = $1`, [id]);
      if (edRows.length === 0) throw new NotFoundError('Product Edition');
      const edition = edRows[0];

      if (isActive === false) {
        if (edition.is_system) throw new BusinessRuleError(`System edition '${edition.name}' cannot be deactivated.`);
        const { rows: activeBiz } = await client.query(`SELECT COUNT(*)::int AS cnt FROM dealerships WHERE edition_id = $1 AND status = 'active'`, [id]);
        if ((activeBiz[0]?.cnt || 0) > 0) {
          throw new BusinessRuleError(`Cannot deactivate '${edition.name}' while ${activeBiz[0].cnt} active business(es) are assigned to it.`);
        }
      }

      if (name !== undefined || description !== undefined || defaultUserLimit !== undefined || isActive !== undefined) {
        await client.query(
          `UPDATE product_editions
           SET name = COALESCE($2, name),
               description = COALESCE($3, description),
               default_user_limit = CASE WHEN $4::boolean THEN $5 ELSE default_user_limit END,
               is_active = COALESCE($6, is_active),
               updated_at = NOW()
           WHERE id = $1`,
          [id, name ?? null, description ?? null, defaultUserLimit !== undefined, defaultUserLimit ?? null, typeof isActive === 'boolean' ? isActive : null]
        );
      }

      if (Array.isArray(moduleAssignments)) {
        for (const ma of moduleAssignments) {
          await client.query(
            `INSERT INTO edition_modules (edition_id, module_id, availability, default_enabled)
             SELECT $1, id, $3, $4 FROM platform_modules WHERE key = $2
             ON CONFLICT (edition_id, module_id)
             DO UPDATE SET availability = EXCLUDED.availability, default_enabled = EXCLUDED.default_enabled`,
            [id, ma.moduleKey, ma.availability || 'optional', Boolean(ma.defaultEnabled)]
          );
        }
      }

      if (Array.isArray(featureAssignments)) {
        for (const fa of featureAssignments) {
          await client.query(
            `INSERT INTO edition_features (edition_id, feature_id, availability, default_enabled)
             SELECT $1, id, $3, $4 FROM platform_features WHERE key = $2
             ON CONFLICT (edition_id, feature_id)
             DO UPDATE SET availability = EXCLUDED.availability, default_enabled = EXCLUDED.default_enabled`,
            [id, fa.featureKey, fa.availability || 'optional', Boolean(fa.defaultEnabled)]
          );
        }
      }
    });

    invalidateTenantCapabilities();
    res.json({ success: true, message: 'Edition configuration updated.' });
  } catch (err) {
    next(err);
  }
});

// POST /api/platform/tenants/:id/edition-preview - Dry-run edition switch preview
router.post('/tenants/:id/edition-preview', async (req, res, next) => {
  try {
    const editionKey = String(req.body?.editionKey || '').trim();
    if (!editionKey) throw new ValidationError('editionKey is required.');
    const preview = await previewEditionChange(req.params.id, editionKey);
    res.json(preview);
  } catch (err) {
    next(err);
  }
});

// GET /api/platform/tenants/:id/capabilities - Full module, feature & page capability state
router.get('/tenants/:id/capabilities', async (req, res, next) => {
  try {
    const caps = await resolveTenantCapabilities(req.params.id, { useCache: false });
    if (!caps) throw new NotFoundError('Business / Tenant');
    res.json(caps);
  } catch (err) {
    next(err);
  }
});

const updateCapabilitiesSchema = z.object({
  moduleOverrides: z.array(
    z.object({
      moduleKey: z.string().min(1),
      isEnabled: z.boolean(),
      explicitGrant: z.boolean().optional().default(false),
      reason: z.string().optional(),
    })
  ).optional().default([]),
  featureOverrides: z.array(
    z.object({
      featureKey: z.string().min(1),
      isEnabled: z.boolean(),
      explicitGrant: z.boolean().optional().default(false),
      reason: z.string().optional(),
    })
  ).optional().default([]),
  enableWithDependencies: z.boolean().optional().default(false),
  cascadeDisable: z.boolean().optional().default(false),
});

// PUT /api/platform/tenants/:id/capabilities - Update modules & features with dependency enforcement
router.put('/tenants/:id/capabilities', async (req, res, next) => {
  try {
    const parsed = updateCapabilitiesSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error?.issues?.[0]?.message || 'Invalid capabilities payload');
    }

    const updated = await applyTenantCapabilityUpdates(req.params.id, {
      ...parsed.data,
      actorId: req.user.id,
      ipAddress: req.ip,
    });

    res.json({
      success: true,
      message: 'Tenant capabilities updated.',
      capabilities: updated,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/platform/tenants/:id/pages - Get effective page configuration for tenant
router.get('/tenants/:id/pages', async (req, res, next) => {
  try {
    const caps = await resolveTenantCapabilities(req.params.id, { useCache: false });
    if (!caps) throw new NotFoundError('Business / Tenant');
    res.json({ pages: caps.pageConfigs, navigation: caps.navigation });
  } catch (err) {
    next(err);
  }
});

const updatePagesSchema = z.object({
  pages: z.array(
    z.object({
      pageKey: z.string().min(1),
      customLabel: z.string().nullable().optional(),
      customGroup: z.string().nullable().optional(),
      sortOrder: z.number().int().nullable().optional(),
      isVisible: z.boolean(),
    })
  ),
});

// PUT /api/platform/tenants/:id/pages - Save tenant sidebar page overrides
router.put('/tenants/:id/pages', async (req, res, next) => {
  try {
    const { id } = req.params;
    const parsed = updatePagesSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error?.issues?.[0]?.message || 'Invalid page configuration payload');
    }

    await withTransaction(async (client) => {
      for (const p of parsed.data.pages) {
        const { rows: pRows } = await client.query(`SELECT id FROM platform_pages WHERE key = $1`, [p.pageKey]);
        if (pRows.length === 0) throw new ValidationError(`Unknown page key '${p.pageKey}'.`);
        const pageId = pRows[0].id;

        await client.query(
          `INSERT INTO page_configurations (scope_type, dealership_id, page_id, custom_label, custom_group, sort_order, is_visible, updated_by, updated_at)
           VALUES ('tenant', $1, $2, $3, $4, $5, $6, $7, NOW())
           ON CONFLICT (dealership_id, page_id) WHERE scope_type = 'tenant'
           DO UPDATE SET
             custom_label = EXCLUDED.custom_label,
             custom_group = EXCLUDED.custom_group,
             sort_order = EXCLUDED.sort_order,
             is_visible = EXCLUDED.is_visible,
             updated_by = EXCLUDED.updated_by,
             updated_at = NOW()`,
          [id, pageId, p.customLabel || null, p.customGroup !== undefined ? p.customGroup : null, p.sortOrder ?? null, p.isVisible, req.user.id]
        );
      }

      await logAudit({
        workshopId: null,
        dealershipId: id,
        departmentCode: 'DEP-PLT',
        actorId: req.user.id,
        action: 'PLATFORM_TENANT_PAGES_UPDATED',
        entityType: 'dealership',
        entityId: id,
        afterState: { updatedCount: parsed.data.pages.length },
        ipAddress: req.ip,
        client,
      });
    });

    invalidateTenantCapabilities(id);
    const caps = await resolveTenantCapabilities(id, { useCache: false });
    res.json({ success: true, message: 'Page configuration saved.', pages: caps.pageConfigs, navigation: caps.navigation });
  } catch (err) {
    next(err);
  }
});

// GET /api/platform/analytics - Business usage analytics across tenants
router.get('/analytics', async (req, res, next) => {
  try {
    const { rows } = await query(`
      SELECT d.id, d.code, d.name, pe.name AS edition_name, d.status, d.subscription_status,
             (SELECT COUNT(*)::int FROM work_orders wo JOIN workshops w ON w.id = wo.workshop_id WHERE w.dealership_id = d.id) AS work_orders,
             (SELECT COUNT(*)::int FROM invoices inv JOIN workshops w ON w.id = inv.workshop_id WHERE w.dealership_id = d.id) AS invoices,
             (SELECT COUNT(*)::int FROM vehicle_sales_bookings vsb WHERE vsb.dealership_id = d.id) AS vehicle_bookings,
             (SELECT COUNT(*)::int FROM insurance_claims icl WHERE icl.dealership_id = d.id) AS insurance_claims,
             (SELECT COUNT(DISTINCT m.user_id)::int FROM workshop_memberships m JOIN workshops w ON w.id = m.workshop_id WHERE w.dealership_id = d.id AND m.is_active = TRUE) AS active_users
      FROM dealerships d
      LEFT JOIN product_editions pe ON pe.id = d.edition_id
      ORDER BY d.code ASC
    `);
    res.json({ total: rows.length, items: rows });
  } catch (err) {
    next(err);
  }
});

router.use(platformPortalRoutes);

export default router;
