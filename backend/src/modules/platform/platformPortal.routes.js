import { Router } from 'express';
import bcryptjs from 'bcryptjs';
import { z } from 'zod';
import { query, withTransaction } from '../../shared/db.js';
import { ValidationError, ConflictError, NotFoundError, BusinessRuleError } from '../../shared/errors.js';
import { logAudit } from '../../middleware/audit.js';
import {
  resolveTenantCapabilities,
  invalidateTenantCapabilities,
  computeSubscriptionState,
  getCanonicalRegistry,
} from './tenantCapabilities.js';

const router = Router();

// ==========================================
// 1. Business Details Sub-Routes: Users & Locations
// ==========================================

// GET /api/platform/tenants/:id/users
router.get('/tenants/:id/users', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { search = '', status = 'all', role = 'all' } = req.query;
    const params = [id];
    const conds = [`w.dealership_id = $1`];

    if (search.trim()) {
      params.push(`%${search.trim()}%`);
      conds.push(`(u.full_name ILIKE $${params.length} OR u.email ILIKE $${params.length})`);
    }
    if (status === 'active') conds.push(`u.is_active = TRUE AND m.is_active = TRUE`);
    if (status === 'inactive') conds.push(`(u.is_active = FALSE OR m.is_active = FALSE)`);
    if (role !== 'all') {
      params.push(String(role));
      conds.push(`COALESCE(r.code, m.role) = $${params.length}`);
    }

    const [usersRes, rolesRes, wsRes] = await Promise.all([
      query(
        `SELECT u.id, u.full_name, u.email, u.is_active, u.is_platform_admin, u.last_login_at, u.created_at,
                m.id AS membership_id, m.workshop_id, m.is_active AS membership_active, m.department_code,
                m.role_id, COALESCE(r.code, m.role) AS role_code, COALESCE(r.name, m.role) AS role_name,
                w.name AS workshop_name
         FROM workshop_memberships m
         JOIN workshops w ON w.id = m.workshop_id
         JOIN users u ON u.id = m.user_id
         LEFT JOIN roles r ON r.id = m.role_id
         WHERE ${conds.join(' AND ')}
         ORDER BY u.created_at ASC`,
        params
      ),
      query(`SELECT id, code, name, department_code FROM roles WHERE dealership_id = $1 ORDER BY name ASC`, [id]),
      query(`SELECT id, name FROM workshops WHERE dealership_id = $1 ORDER BY created_at ASC`, [id]),
    ]);

    res.json({
      total: usersRes.rows.length,
      items: usersRes.rows,
      availableRoles: rolesRes.rows,
      workshops: wsRes.rows,
    });
  } catch (err) {
    next(err);
  }
});

const createTenantUserSchema = z.object({
  fullName: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8),
  roleId: z.string().uuid(),
  workshopId: z.string().uuid().optional(),
  departmentCode: z.string().optional().default('DEP-MEC'),
});

// POST /api/platform/tenants/:id/users
router.post('/tenants/:id/users', async (req, res, next) => {
  try {
    const { id } = req.params;
    const parsed = createTenantUserSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error?.issues?.[0]?.message || 'Invalid user payload');
    }
    const data = parsed.data;

    const created = await withTransaction(async (client) => {
      const { rows: roleRows } = await client.query(
        `SELECT id, code, name, department_code FROM roles WHERE id = $1 AND dealership_id = $2`,
        [data.roleId, id]
      );
      if (roleRows.length === 0) throw new ValidationError('Selected role does not belong to this business.');
      const role = roleRows[0];

      let workshopId = data.workshopId;
      if (!workshopId) {
        const { rows: wsRows } = await client.query(
          `SELECT id FROM workshops WHERE dealership_id = $1 ORDER BY created_at ASC LIMIT 1`,
          [id]
        );
        if (wsRows.length === 0) throw new BusinessRuleError('Business has no workshop branch.');
        workshopId = wsRows[0].id;
      }

      const emailLower = data.email.toLowerCase().trim();
      const { rows: existingUser } = await client.query(`SELECT id, is_platform_admin FROM users WHERE email = $1`, [emailLower]);
      let userId;
      if (existingUser.length > 0) {
        if (existingUser[0].is_platform_admin) {
          throw new BusinessRuleError('Platform Super Admin accounts cannot be assigned tenant memberships.');
        }
        userId = existingUser[0].id;
      } else {
        const hash = bcryptjs.hashSync(data.password, 10);
        const { rows: uRows } = await client.query(
          `INSERT INTO users (full_name, email, password_hash, is_active)
           VALUES ($1, $2, $3, TRUE)
           RETURNING id`,
          [data.fullName.trim(), emailLower, hash]
        );
        userId = uRows[0].id;
      }

      const mappedLegacyRole = ['director', 'owner'].includes(role.code) ? 'owner' : role.code;
      await client.query(
        `INSERT INTO workshop_memberships (workshop_id, user_id, role, role_id, department_code, is_active, joined_at)
         VALUES ($1, $2, $3, $4, $5, TRUE, NOW())
         ON CONFLICT (workshop_id, user_id)
         DO UPDATE SET role = EXCLUDED.role, role_id = EXCLUDED.role_id, department_code = EXCLUDED.department_code, is_active = TRUE, updated_at = NOW()`,
        [workshopId, userId, mappedLegacyRole, role.id, data.departmentCode || role.department_code || 'DEP-MEC']
      );

      await logAudit({
        workshopId: null,
        dealershipId: id,
        departmentCode: 'DEP-PLT',
        actorId: req.user.id,
        action: 'PLATFORM_TENANT_USER_ASSIGNED',
        entityType: 'user',
        entityId: userId,
        afterState: { email: emailLower, fullName: data.fullName, roleCode: role.code, workshopId },
        ipAddress: req.ip,
        client,
      });

      return { id: userId, email: emailLower, fullName: data.fullName, roleCode: role.code, roleName: role.name };
    });

    res.status(201).json({ success: true, user: created });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/platform/tenants/:id/users/:userId
router.patch('/tenants/:id/users/:userId', async (req, res, next) => {
  try {
    const { id, userId } = req.params;
    const { isActive, roleId, departmentCode } = req.body || {};

    await withTransaction(async (client) => {
      const { rows: memRows } = await client.query(
        `SELECT m.id, m.workshop_id, m.role_id, m.is_active, u.is_platform_admin
         FROM workshop_memberships m
         JOIN workshops w ON w.id = m.workshop_id
         JOIN users u ON u.id = m.user_id
         WHERE w.dealership_id = $1 AND m.user_id = $2`,
        [id, userId]
      );
      if (memRows.length === 0) throw new NotFoundError('Tenant user membership');
      if (memRows[0].is_platform_admin) throw new BusinessRuleError('Cannot modify Platform Super Admin via tenant membership.');

      if (typeof isActive === 'boolean') {
        await client.query(
          `UPDATE workshop_memberships SET is_active = $1, updated_at = NOW()
           WHERE user_id = $2 AND workshop_id IN (SELECT id FROM workshops WHERE dealership_id = $3)`,
          [isActive, userId, id]
        );
        if (!isActive) {
          await client.query(`DELETE FROM refresh_sessions WHERE user_id = $1`, [userId]);
        }
      }

      if (roleId) {
        const { rows: rRows } = await client.query(`SELECT id, code FROM roles WHERE id = $1 AND dealership_id = $2`, [roleId, id]);
        if (rRows.length === 0) throw new ValidationError('Invalid role for this tenant.');
        const legacyRole = ['director', 'owner'].includes(rRows[0].code) ? 'owner' : rRows[0].code;
        await client.query(
          `UPDATE workshop_memberships SET role_id = $1, role = $2, updated_at = NOW()
           WHERE user_id = $3 AND workshop_id IN (SELECT id FROM workshops WHERE dealership_id = $4)`,
          [roleId, legacyRole, userId, id]
        );
      }

      if (departmentCode) {
        await client.query(
          `UPDATE workshop_memberships SET department_code = $1, updated_at = NOW()
           WHERE user_id = $2 AND workshop_id IN (SELECT id FROM workshops WHERE dealership_id = $3)`,
          [departmentCode, userId, id]
        );
      }

      await logAudit({
        workshopId: null,
        dealershipId: id,
        departmentCode: 'DEP-PLT',
        actorId: req.user.id,
        action: 'PLATFORM_TENANT_USER_UPDATED',
        entityType: 'user',
        entityId: userId,
        afterState: { isActive, roleId, departmentCode },
        ipAddress: req.ip,
        client,
      });
    });

    res.json({ success: true, message: 'Business user updated.' });
  } catch (err) {
    next(err);
  }
});

// GET /api/platform/tenants/:id/locations
router.get('/tenants/:id/locations', async (req, res, next) => {
  try {
    const { id } = req.params;
    const [dlRes, wsRes, deptRes] = await Promise.all([
      query(`SELECT id, name, code, city, country, address, phone, email, status, business_type FROM dealerships WHERE id = $1`, [id]),
      query(
        `SELECT w.id, w.name, w.city, w.address, w.phone, w.email, w.timezone, w.currency_code, w.is_active, w.created_at,
                COUNT(DISTINCT m.user_id) FILTER (WHERE m.is_active = TRUE)::int AS staff_count,
                MAX(u.full_name) FILTER (WHERE m.role IN ('owner', 'director', 'manager')) AS admin_name
         FROM workshops w
         LEFT JOIN workshop_memberships m ON m.workshop_id = w.id
         LEFT JOIN users u ON u.id = m.user_id
         WHERE w.dealership_id = $1
         GROUP BY w.id
         ORDER BY w.created_at ASC`,
        [id]
      ),
      query(
        `SELECT d.id, d.name, d.code, d.is_active, d.created_at,
                COUNT(DISTINCT m.user_id) FILTER (WHERE m.is_active = TRUE)::int AS member_count
         FROM departments d
         LEFT JOIN workshops w ON w.dealership_id = d.dealership_id
         LEFT JOIN workshop_memberships m ON m.workshop_id = w.id AND m.department_code = d.code
         WHERE d.dealership_id = $1
         GROUP BY d.id
         ORDER BY d.code ASC`,
        [id]
      ),
    ]);
    if (dlRes.rows.length === 0) throw new NotFoundError('Business');
    res.json({
      dealership: dlRes.rows[0],
      workshops: wsRes.rows,
      departments: deptRes.rows,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/platform/tenants/:id/workshops
router.post('/tenants/:id/workshops', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, city, address, phone, email } = req.body || {};
    if (!name || String(name).trim().length < 2) throw new ValidationError('Workshop name is required.');

    const ws = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO workshops (dealership_id, name, city, address, phone, email, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, TRUE)
         RETURNING *`,
        [id, String(name).trim(), city || null, address || null, phone || null, email || null]
      );
      await client.query('SELECT provision_cashier_workshop($1)', [rows[0].id]);
      await logAudit({
        workshopId: null,
        dealershipId: id,
        departmentCode: 'DEP-PLT',
        actorId: req.user.id,
        action: 'PLATFORM_WORKSHOP_CREATED',
        entityType: 'workshop',
        entityId: rows[0].id,
        afterState: { name: rows[0].name, city: rows[0].city },
        ipAddress: req.ip,
        client,
      });
      return rows[0];
    });
    res.status(201).json({ success: true, workshop: ws });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/platform/tenants/:id/workshops/:wsId
router.patch('/tenants/:id/workshops/:wsId', async (req, res, next) => {
  try {
    const { id, wsId } = req.params;
    const { name, city, address, phone, isActive } = req.body || {};
    const { rows } = await query(
      `UPDATE workshops
       SET name = COALESCE($3, name),
           city = COALESCE($4, city),
           address = COALESCE($5, address),
           phone = COALESCE($6, phone),
           is_active = COALESCE($7, is_active),
           updated_at = NOW()
       WHERE id = $1 AND dealership_id = $2
       RETURNING *`,
      [wsId, id, name ?? null, city ?? null, address ?? null, phone ?? null, typeof isActive === 'boolean' ? isActive : null]
    );
    if (rows.length === 0) throw new NotFoundError('Workshop location');
    await logAudit({
      workshopId: null,
      dealershipId: id,
      departmentCode: 'DEP-PLT',
      actorId: req.user.id,
      action: 'PLATFORM_WORKSHOP_UPDATED',
      entityType: 'workshop',
      entityId: wsId,
      afterState: { name: rows[0].name, is_active: rows[0].is_active },
      ipAddress: req.ip,
    });
    res.json({ success: true, workshop: rows[0] });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/platform/tenants/:id/departments/:deptId
router.patch('/tenants/:id/departments/:deptId', async (req, res, next) => {
  try {
    const { id, deptId } = req.params;
    const { isActive, name } = req.body || {};
    const { rows } = await query(
      `UPDATE departments
       SET is_active = COALESCE($3, is_active),
           name = COALESCE($4, name),
           updated_at = NOW()
       WHERE id = $1 AND dealership_id = $2
       RETURNING *`,
      [deptId, id, typeof isActive === 'boolean' ? isActive : null, name ?? null]
    );
    if (rows.length === 0) throw new NotFoundError('Department');
    res.json({ success: true, department: rows[0] });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 2. Global Platform Users (/api/platform/users)
// ==========================================
router.get('/users', async (req, res, next) => {
  try {
    const { search = '', dealershipId = 'all', status = 'all', role = 'all', accountType = 'all', limit = 50, offset = 0 } = req.query;
    const params = [];
    const conds = [];

    if (search.trim()) {
      params.push(`%${search.trim()}%`);
      conds.push(`(u.full_name ILIKE $${params.length} OR u.email ILIKE $${params.length} OR d.name ILIKE $${params.length})`);
    }
    if (dealershipId !== 'all') {
      params.push(String(dealershipId));
      conds.push(`d.id = $${params.length}`);
    }
    if (status === 'active') conds.push(`u.is_active = TRUE`);
    if (status === 'inactive') conds.push(`u.is_active = FALSE`);
    if (accountType === 'platform') conds.push(`u.is_platform_admin = TRUE`);
    if (accountType === 'tenant') conds.push(`u.is_platform_admin = FALSE`);
    if (role !== 'all') {
      params.push(String(role));
      conds.push(`(CASE WHEN u.is_platform_admin THEN 'platform_super_admin' ELSE COALESCE(r.code, m.role) END) = $${params.length}`);
    }

    const whereSql = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
    const countRes = await query(
      `SELECT COUNT(DISTINCT u.id)::int AS cnt
       FROM users u
       LEFT JOIN workshop_memberships m ON m.user_id = u.id
       LEFT JOIN workshops w ON w.id = m.workshop_id
       LEFT JOIN dealerships d ON d.id = w.dealership_id
       LEFT JOIN roles r ON r.id = m.role_id
       ${whereSql}`,
      params
    );

    const lim = Math.min(parseInt(limit, 10) || 50, 200);
    const off = Math.max(parseInt(offset, 10) || 0, 0);
    const listParams = [...params, lim, off];

    const { rows } = await query(
      `SELECT u.id, u.full_name, u.email, u.is_active, u.is_platform_admin, u.last_login_at, u.created_at,
              COALESCE(
                json_agg(
                  DISTINCT jsonb_build_object(
                    'dealershipId', d.id,
                    'dealershipName', d.name,
                    'dealershipCode', d.code,
                    'workshopId', w.id,
                    'workshopName', w.name,
                    'roleCode', COALESCE(r.code, m.role),
                    'roleName', COALESCE(r.name, m.role),
                    'departmentCode', m.department_code,
                    'membershipActive', m.is_active
                  )
                ) FILTER (WHERE d.id IS NOT NULL),
                '[]'::json
              ) AS memberships
       FROM users u
       LEFT JOIN workshop_memberships m ON m.user_id = u.id
       LEFT JOIN workshops w ON w.id = m.workshop_id
       LEFT JOIN dealerships d ON d.id = w.dealership_id
       LEFT JOIN roles r ON r.id = m.role_id
       ${whereSql}
       GROUP BY u.id
       ORDER BY u.is_platform_admin DESC, u.created_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      listParams
    );

    res.json({ total: countRes.rows[0]?.cnt || 0, items: rows, limit: lim, offset: off });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/platform/users/:id
router.patch('/users/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { isActive } = req.body || {};
    if (typeof isActive !== 'boolean') throw new ValidationError('isActive boolean is required.');
    if (id === req.user.id && !isActive) {
      throw new BusinessRuleError('You cannot deactivate your own active Super Admin account.');
    }

    const updated = await withTransaction(async (client) => {
      const { rows: beforeRows } = await client.query(`SELECT id, email, full_name, is_active, is_platform_admin FROM users WHERE id = $1`, [id]);
      if (beforeRows.length === 0) throw new NotFoundError('User');
      const before = beforeRows[0];

      const { rows } = await client.query(
        `UPDATE users SET is_active = $2, updated_at = NOW() WHERE id = $1 RETURNING id, email, full_name, is_active, is_platform_admin`,
        [id, isActive]
      );
      if (!isActive) {
        await client.query(`DELETE FROM refresh_sessions WHERE user_id = $1`, [id]);
      }

      await logAudit({
        workshopId: null,
        dealershipId: null,
        departmentCode: 'DEP-PLT',
        actorId: req.user.id,
        action: isActive ? 'PLATFORM_USER_ACTIVATED' : 'PLATFORM_USER_DEACTIVATED',
        entityType: 'user',
        entityId: id,
        beforeState: { is_active: before.is_active },
        afterState: { is_active: isActive, email: before.email },
        ipAddress: req.ip,
        client,
      });

      return rows[0];
    });

    res.json({ success: true, user: updated });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 3. Tenant Activity (/api/platform/activity)
// ==========================================
router.get('/activity', async (req, res, next) => {
  try {
    const { search = '', dealershipId = 'all', action = 'all', actorId = 'all', from = '', to = '', limit = 50, offset = 0 } = req.query;
    const params = [];
    const conds = [];

    if (search.trim()) {
      params.push(`%${search.trim()}%`);
      conds.push(`(a.action ILIKE $${params.length} OR a.entity_type ILIKE $${params.length} OR d.name ILIKE $${params.length} OR u.full_name ILIKE $${params.length})`);
    }
    if (dealershipId !== 'all') {
      params.push(String(dealershipId));
      conds.push(`COALESCE(a.dealership_id, w.dealership_id) = $${params.length}`);
    }
    if (action !== 'all') {
      params.push(String(action));
      conds.push(`a.action = $${params.length}`);
    }
    if (actorId !== 'all') {
      params.push(String(actorId));
      conds.push(`a.user_id = $${params.length}`);
    }
    if (from) {
      params.push(String(from));
      conds.push(`a.created_at >= $${params.length}::timestamptz`);
    }
    if (to) {
      params.push(`${String(to)}T23:59:59.999Z`);
      conds.push(`a.created_at <= $${params.length}::timestamptz`);
    }

    const whereSql = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
    const lim = Math.min(parseInt(limit, 10) || 50, 200);
    const off = Math.max(parseInt(offset, 10) || 0, 0);

    const [countRes, itemsRes, actionsRes, actorsRes] = await Promise.all([
      query(
        `SELECT COUNT(*)::int AS cnt
         FROM audit_log a
         LEFT JOIN workshops w ON w.id = a.workshop_id
         LEFT JOIN dealerships d ON d.id = COALESCE(a.dealership_id, w.dealership_id)
         LEFT JOIN users u ON u.id = a.user_id
         ${whereSql}`,
        params
      ),
      query(
        `SELECT a.id, a.action, a.entity_type, a.entity_id, a.department_code,
                a.before_state, a.after_state, a.metadata, a.ip_address, a.created_at,
                u.id AS actor_id, u.full_name AS actor_name, u.email AS actor_email,
                d.id AS dealership_id, d.name AS dealership_name, d.code AS dealership_code,
                w.name AS workshop_name
         FROM audit_log a
         LEFT JOIN users u ON u.id = a.user_id
         LEFT JOIN workshops w ON w.id = a.workshop_id
         LEFT JOIN dealerships d ON d.id = COALESCE(a.dealership_id, w.dealership_id)
         ${whereSql}
         ORDER BY a.created_at DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, lim, off]
      ),
      query(`SELECT DISTINCT action FROM audit_log ORDER BY action ASC LIMIT 100`),
      query(`SELECT DISTINCT u.id, u.full_name, u.email FROM audit_log a JOIN users u ON u.id = a.user_id ORDER BY u.full_name ASC LIMIT 100`),
    ]);

    res.json({
      total: countRes.rows[0]?.cnt || 0,
      items: itemsRes.rows,
      limit: lim,
      offset: off,
      availableActions: actionsRes.rows.map((r) => r.action),
      availableActors: actorsRes.rows,
    });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 4. Editions Detail, Onboarding Catalog & Impact Preview
// ==========================================
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

router.get('/onboarding/catalog', async (req, res, next) => {
  try {
    const [reg, editionsRes, settingsRes] = await Promise.all([
      getCanonicalRegistry(),
      query(`
        SELECT pe.id, pe.key, pe.name, pe.description, pe.is_system, pe.is_template, pe.is_active,
               pe.default_user_limit, pe.created_at, pe.updated_at,
               COUNT(DISTINCT d.id)::int AS business_count
        FROM product_editions pe
        LEFT JOIN dealerships d ON d.edition_id = pe.id
        WHERE pe.is_active = TRUE
        GROUP BY pe.id
        ORDER BY
          CASE pe.key WHEN 'workshop' THEN 1 WHEN 'dealer' THEN 2 WHEN 'erp' THEN 3 WHEN 'custom' THEN 4 ELSE 5 END,
          pe.name ASC
      `),
      query(`SELECT key, value FROM platform_settings WHERE key = 'tenant_defaults'`),
    ]);

    const editions = editionsRes.rows.map((ed) => {
      const edMods = reg.editionModules.filter((em) => em.edition_id === ed.id);
      const edFeats = reg.editionFeatures.filter((ef) => ef.edition_id === ed.id);
      return {
        ...ed,
        modules: edMods,
        features: edFeats,
      };
    });

    res.json({
      editions,
      modules: reg.modules,
      features: reg.features,
      featureDependencies: reg.featureDependencies,
      pages: reg.pages,
      defaults: settingsRes.rows[0]?.value || {
        defaultEditionKey: 'workshop',
        defaultTrialDays: 14,
        defaultGracePeriodDays: 7,
      },
      subscriptionPlans: [
        { key: 'starter', name: 'Starter', description: 'Essential plan for single-branch workshops or small showrooms.' },
        { key: 'standard', name: 'Standard', description: 'Full operational suite for growing service centers and dealerships.' },
        { key: 'enterprise', name: 'Enterprise', description: 'Multi-branch operations, advanced reporting, and priority governance.' },
        { key: 'enterprise_3s', name: 'Enterprise 3S', description: 'Complete Sales, Service, and Spare Parts ERP with finance & insurance.' },
      ],
    });
  } catch (err) {
    next(err);
  }
});

router.get('/editions/:id', async (req, res, next) => {
  try {
    const idOrKey = String(req.params.id || '').trim();
    const { rows: edRows } = UUID_RE.test(idOrKey)
      ? await query(`SELECT * FROM product_editions WHERE id = $1`, [idOrKey])
      : await query(`SELECT * FROM product_editions WHERE key = $1`, [idOrKey.toLowerCase()]);
    if (edRows.length === 0) throw new NotFoundError('Product Edition');
    const id = edRows[0].id;

    const [modRes, featRes, pageRes, bizRes] = await Promise.all([
      query(
        `SELECT m.id AS module_id, m.key, m.name, m.category, m.is_core, m.is_implemented, m.depends_on,
                COALESCE(em.availability, 'unavailable') AS availability,
                COALESCE(em.default_enabled, FALSE) AS default_enabled
         FROM platform_modules m
         LEFT JOIN edition_modules em ON em.module_id = m.id AND em.edition_id = $1
         WHERE m.is_active = TRUE
         ORDER BY m.sort_order ASC, m.name ASC`,
        [id]
      ),
      query(
        `SELECT pf.id AS feature_id, pf.key, pf.name, pm.key AS module_key, pf.is_optional,
                COALESCE(ef.availability, 'unavailable') AS availability,
                COALESCE(ef.default_enabled, FALSE) AS default_enabled
         FROM platform_features pf
         JOIN platform_modules pm ON pm.id = pf.module_id
         LEFT JOIN edition_features ef ON ef.feature_id = pf.id AND ef.edition_id = $1
         WHERE pf.is_active = TRUE
         ORDER BY pf.sort_order ASC`,
        [id]
      ),
      query(
        `SELECT pp.id AS page_id, pp.key, pp.route_path, pp.default_label, pp.default_group, pp.default_order, pp.is_default_visible,
                pm.key AS module_key,
                epc.custom_label, epc.custom_group, epc.sort_order, epc.is_visible
         FROM platform_pages pp
         JOIN platform_modules pm ON pm.id = pp.module_id
         LEFT JOIN page_configurations epc ON epc.page_id = pp.id AND epc.scope_type = 'edition' AND epc.edition_id = $1
         ORDER BY COALESCE(epc.sort_order, pp.default_order) ASC`,
        [id]
      ),
      query(
        `SELECT id, name, code, city, status, subscription_status, created_at
         FROM dealerships WHERE edition_id = $1 ORDER BY name ASC`,
        [id]
      ),
    ]);

    res.json({
      edition: edRows[0],
      modules: modRes.rows,
      features: featRes.rows,
      pages: pageRes.rows,
      assignedBusinesses: bizRes.rows,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/platform/editions/:id/impact-preview
router.post('/editions/:id/impact-preview', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { moduleAssignments = [] } = req.body || {};
    const { rows: bizRows } = await query(`SELECT id, name, code FROM dealerships WHERE edition_id = $1`, [id]);

    const impacts = [];
    for (const biz of bizRows) {
      const caps = await resolveTenantCapabilities(biz.id, { useCache: false });
      const gained = [];
      const lost = [];
      const preservedByOverride = [];

      for (const ma of moduleAssignments) {
        const cur = caps.moduleDetails.find((m) => m.key === ma.moduleKey);
        if (!cur || cur.isCore) continue;
        if (cur.overrideEnabled !== null) {
          if (ma.availability === 'unavailable' && !cur.explicitGrant && cur.effectiveEnabled) {
            lost.push(cur.name);
          } else {
            preservedByOverride.push(cur.name);
          }
        } else {
          const nextDefault = Boolean(ma.defaultEnabled);
          if (!cur.effectiveEnabled && nextDefault) gained.push(cur.name);
          if (cur.effectiveEnabled && !nextDefault) lost.push(cur.name);
        }
      }

      impacts.push({
        dealershipId: biz.id,
        name: biz.name,
        code: biz.code,
        modulesGained: gained,
        modulesLost: lost,
        preservedByOverride,
      });
    }

    res.json({ affectedBusinessesCount: bizRows.length, impacts });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 5. Modules & Features Registry CRUD
// ==========================================
router.get('/modules', async (req, res, next) => {
  try {
    const { search = '', category = 'all' } = req.query;
    const params = [];
    const conds = [];
    if (search.trim()) {
      params.push(`%${search.trim()}%`);
      conds.push(`(m.name ILIKE $${params.length} OR m.key ILIKE $${params.length} OR m.description ILIKE $${params.length})`);
    }
    if (category !== 'all') {
      params.push(String(category));
      conds.push(`m.category = $${params.length}`);
    }
    const whereSql = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';

    const { rows } = await query(
      `SELECT m.*,
              COUNT(DISTINCT pf.id)::int AS feature_count,
              COUNT(DISTINCT em.edition_id) FILTER (WHERE em.availability IN ('included', 'optional'))::int AS edition_count,
              COALESCE(array_length(m.depends_on, 1), 0)::int AS dependency_count
       FROM platform_modules m
       LEFT JOIN platform_features pf ON pf.module_id = m.id
       LEFT JOIN edition_modules em ON em.module_id = m.id
       ${whereSql}
       GROUP BY m.id
       ORDER BY m.sort_order ASC, m.name ASC`,
      params
    );

    res.json({ total: rows.length, items: rows });
  } catch (err) {
    next(err);
  }
});

router.get('/modules/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { rows: modRows } = await query(`SELECT * FROM platform_modules WHERE id = $1`, [id]);
    if (modRows.length === 0) throw new NotFoundError('Module');
    const mod = modRows[0];

    const [featRes, depRes, edRes, pageRes] = await Promise.all([
      query(`SELECT * FROM platform_features WHERE module_id = $1 ORDER BY sort_order ASC`, [id]),
      query(
        `SELECT fd.id, f.key AS feature_key, f.name AS feature_name,
                df.key AS depends_on_feature_key, df.name AS depends_on_feature_name,
                dm.key AS depends_on_module_key, dm.name AS depends_on_module_name
         FROM feature_dependencies fd
         JOIN platform_features f ON f.id = fd.feature_id
         LEFT JOIN platform_features df ON df.id = fd.depends_on_feature_id
         LEFT JOIN platform_modules dm ON dm.id = fd.depends_on_module_id
         WHERE f.module_id = $1`,
        [id]
      ),
      query(
        `SELECT pe.id AS edition_id, pe.key AS edition_key, pe.name AS edition_name, pe.is_system,
                COALESCE(em.availability, 'unavailable') AS availability,
                COALESCE(em.default_enabled, FALSE) AS default_enabled
         FROM product_editions pe
         LEFT JOIN edition_modules em ON em.edition_id = pe.id AND em.module_id = $1
         WHERE pe.is_active = TRUE
         ORDER BY pe.is_system DESC, pe.name ASC`,
        [id]
      ),
      query(`SELECT * FROM platform_pages WHERE module_id = $1 ORDER BY default_order ASC`, [id]),
    ]);

    res.json({
      module: mod,
      features: featRes.rows,
      featureDependencies: depRes.rows,
      editions: edRes.rows,
      pages: pageRes.rows,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/modules', async (req, res, next) => {
  try {
    const schema = z.object({
      key: z.string().min(2).max(50).regex(/^[a-z0-9_]+$/),
      name: z.string().min(2),
      description: z.string().optional().default(''),
      category: z.string().min(2),
      dependsOn: z.array(z.string()).optional().default([]),
      sortOrder: z.number().int().optional().default(250),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error?.issues?.[0]?.message || 'Invalid module payload');
    const data = parsed.data;

    const created = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO platform_modules (key, name, description, category, depends_on, sort_order, is_core, is_implemented, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, FALSE, TRUE, TRUE)
         RETURNING *`,
        [data.key, data.name, data.description, data.category, data.dependsOn, data.sortOrder]
      );
      const mod = rows[0];
      await client.query(
        `INSERT INTO edition_modules (edition_id, module_id, availability, default_enabled)
         SELECT id, $1, 'optional', FALSE FROM product_editions`,
        [mod.id]
      );
      await logAudit({
        workshopId: null,
        dealershipId: null,
        departmentCode: 'DEP-PLT',
        actorId: req.user.id,
        action: 'PLATFORM_MODULE_CREATED',
        entityType: 'platform_module',
        entityId: mod.id,
        afterState: { key: mod.key, name: mod.name, category: mod.category },
        ipAddress: req.ip,
        client,
      });
      return mod;
    });

    invalidateTenantCapabilities();
    res.status(201).json({ success: true, module: created });
  } catch (err) {
    next(err);
  }
});

router.patch('/modules/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, description, category, isActive, editionAvailability } = req.body || {};

    await withTransaction(async (client) => {
      const { rows: mRows } = await client.query(`SELECT * FROM platform_modules WHERE id = $1`, [id]);
      if (mRows.length === 0) throw new NotFoundError('Module');
      const mod = mRows[0];

      if (isActive === false) {
        if (mod.is_core) throw new BusinessRuleError(`Core module '${mod.name}' cannot be deactivated.`);
        const { rows: revMods } = await client.query(
          `SELECT name FROM platform_modules WHERE is_active = TRUE AND $1 = ANY(depends_on) AND id <> $2`,
          [mod.key, id]
        );
        if (revMods.length > 0) {
          throw new BusinessRuleError(`Cannot deactivate '${mod.name}' because active modules depend on it: ${revMods.map((r) => r.name).join(', ')}.`);
        }
      }

      await client.query(
        `UPDATE platform_modules
         SET name = COALESCE($2, name),
             description = COALESCE($3, description),
             category = COALESCE($4, category),
             is_active = COALESCE($5, is_active),
             updated_at = NOW()
         WHERE id = $1`,
        [id, name ?? null, description ?? null, category ?? null, typeof isActive === 'boolean' ? isActive : null]
      );

      if (Array.isArray(editionAvailability)) {
        for (const ea of editionAvailability) {
          await client.query(
            `INSERT INTO edition_modules (edition_id, module_id, availability, default_enabled)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (edition_id, module_id)
             DO UPDATE SET availability = EXCLUDED.availability, default_enabled = EXCLUDED.default_enabled`,
            [ea.editionId, id, ea.availability, Boolean(ea.defaultEnabled)]
          );
        }
      }

      await logAudit({
        workshopId: null,
        dealershipId: null,
        departmentCode: 'DEP-PLT',
        actorId: req.user.id,
        action: 'PLATFORM_MODULE_UPDATED',
        entityType: 'platform_module',
        entityId: id,
        afterState: { key: mod.key, name: name ?? mod.name, isActive: isActive ?? mod.is_active },
        ipAddress: req.ip,
        client,
      });
    });

    invalidateTenantCapabilities();
    res.json({ success: true, message: 'Module updated.' });
  } catch (err) {
    next(err);
  }
});

router.post('/features', async (req, res, next) => {
  try {
    const schema = z.object({
      moduleId: z.string().uuid(),
      key: z.string().min(3).max(80).regex(/^[a-z0-9_.]+$/),
      name: z.string().min(2),
      description: z.string().optional().default(''),
      isOptional: z.boolean().optional().default(true),
      defaultEnabled: z.boolean().optional().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error?.issues?.[0]?.message || 'Invalid feature payload');
    const d = parsed.data;

    const feat = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO platform_features (module_id, key, name, description, is_optional, default_enabled, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, TRUE)
         RETURNING *`,
        [d.moduleId, d.key, d.name, d.description, d.isOptional, d.defaultEnabled]
      );
      await client.query(
        `INSERT INTO edition_features (edition_id, feature_id, availability, default_enabled)
         SELECT em.edition_id, $1, em.availability, CASE WHEN em.default_enabled AND $2 THEN TRUE ELSE FALSE END
         FROM edition_modules em WHERE em.module_id = $3`,
        [rows[0].id, d.defaultEnabled, d.moduleId]
      );
      await logAudit({
        workshopId: null,
        dealershipId: null,
        departmentCode: 'DEP-PLT',
        actorId: req.user.id,
        action: 'PLATFORM_FEATURE_CREATED',
        entityType: 'platform_feature',
        entityId: rows[0].id,
        afterState: { key: d.key, name: d.name },
        ipAddress: req.ip,
        client,
      });
      return rows[0];
    });

    invalidateTenantCapabilities();
    res.status(201).json({ success: true, feature: feat });
  } catch (err) {
    next(err);
  }
});

router.patch('/features/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, description, isOptional, defaultEnabled, isActive } = req.body || {};
    const { rows } = await query(
      `UPDATE platform_features
       SET name = COALESCE($2, name),
           description = COALESCE($3, description),
           is_optional = COALESCE($4, is_optional),
           default_enabled = COALESCE($5, default_enabled),
           is_active = COALESCE($6, is_active),
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [id, name ?? null, description ?? null, typeof isOptional === 'boolean' ? isOptional : null, typeof defaultEnabled === 'boolean' ? defaultEnabled : null, typeof isActive === 'boolean' ? isActive : null]
    );
    if (rows.length === 0) throw new NotFoundError('Feature');
    invalidateTenantCapabilities();
    res.json({ success: true, feature: rows[0] });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 6. Feature Dependencies Graph & Cycle Validation
// ==========================================
function detectCycles(adjacency) {
  const visited = new Set();
  const stack = new Set();
  const cycles = [];

  function dfs(node, path) {
    visited.add(node);
    stack.add(node);
    for (const next of adjacency.get(node) || []) {
      if (!visited.has(next)) {
        dfs(next, [...path, next]);
      } else if (stack.has(next)) {
        const idx = path.indexOf(next);
        cycles.push(path.slice(idx >= 0 ? idx : 0).concat(next));
      }
    }
    stack.delete(node);
  }

  for (const node of adjacency.keys()) {
    if (!visited.has(node)) dfs(node, [node]);
  }
  return cycles;
}

router.get('/dependencies', async (req, res, next) => {
  try {
    const reg = await getCanonicalRegistry();
    const modKeySet = new Set(reg.modules.map((m) => m.key));
    const featKeySet = new Set(reg.features.map((f) => f.key));

    // Build unified graph for cycle & missing dependency checks
    const adj = new Map();
    const missingDependencies = [];

    for (const m of reg.modules) {
      const node = `module:${m.key}`;
      adj.set(node, []);
      for (const dep of m.depends_on || []) {
        if (!modKeySet.has(dep)) {
          missingDependencies.push({ source: m.key, sourceType: 'module', missingTarget: dep, targetType: 'module' });
        } else {
          adj.get(node).push(`module:${dep}`);
        }
      }
    }

    for (const f of reg.features) {
      const node = `feature:${f.key}`;
      adj.set(node, [`module:${f.module_key}`]);
    }

    for (const d of reg.featureDependencies) {
      const node = `feature:${d.feature_key}`;
      if (!adj.has(node)) adj.set(node, []);
      if (d.depends_on_module_key) {
        if (!modKeySet.has(d.depends_on_module_key)) {
          missingDependencies.push({ source: d.feature_key, sourceType: 'feature', missingTarget: d.depends_on_module_key, targetType: 'module' });
        } else {
          adj.get(node).push(`module:${d.depends_on_module_key}`);
        }
      }
      if (d.depends_on_feature_key) {
        if (!featKeySet.has(d.depends_on_feature_key)) {
          missingDependencies.push({ source: d.feature_key, sourceType: 'feature', missingTarget: d.depends_on_feature_key, targetType: 'feature' });
        } else {
          adj.get(node).push(`feature:${d.depends_on_feature_key}`);
        }
      }
    }

    const circularDependencies = detectCycles(adj);

    // Check edition configuration conflicts (module enabled by default while a required module is unavailable/disabled by default)
    const { rows: editions } = await query(`SELECT id, key, name FROM product_editions WHERE is_active = TRUE`);
    const editionConflicts = [];
    for (const ed of editions) {
      const edMods = reg.editionModules.filter((em) => em.edition_id === ed.id);
      const byKey = new Map(edMods.map((em) => [em.module_key, em]));
      for (const m of reg.modules) {
        const assign = byKey.get(m.key);
        if (!assign || !assign.default_enabled) continue;
        for (const depKey of m.depends_on || []) {
          const depAssign = byKey.get(depKey);
          if (!depAssign || depAssign.availability === 'unavailable' || !depAssign.default_enabled) {
            editionConflicts.push({
              editionKey: ed.key,
              editionName: ed.name,
              moduleKey: m.key,
              moduleName: m.name,
              missingModuleKey: depKey,
            });
          }
        }
      }
    }

    res.json({
      modules: reg.modules,
      features: reg.features,
      featureDependencies: reg.featureDependencies,
      diagnostics: {
        circularDependencies,
        missingDependencies,
        editionConflicts,
        isHealthy: circularDependencies.length === 0 && missingDependencies.length === 0 && editionConflicts.length === 0,
      },
    });
  } catch (err) {
    next(err);
  }
});

// PUT /api/platform/modules/:id/dependencies
router.put('/modules/:id/dependencies', async (req, res, next) => {
  try {
    const { id } = req.params;
    const dependsOn = Array.isArray(req.body?.dependsOn) ? req.body.dependsOn.map(String) : [];

    const { rows: allMods } = await query(`SELECT id, key, name, depends_on FROM platform_modules WHERE is_active = TRUE`);
    const targetMod = allMods.find((m) => m.id === id);
    if (!targetMod) throw new NotFoundError('Module');
    if (dependsOn.includes(targetMod.key)) {
      throw new BusinessRuleError('A module cannot depend on itself.');
    }

    const adj = new Map();
    for (const m of allMods) {
      adj.set(m.key, m.id === id ? dependsOn : (m.depends_on || []));
    }
    const cycles = detectCycles(adj);
    if (cycles.length > 0) {
      throw new BusinessRuleError(`Circular dependency rejected: ${cycles[0].join(' -> ')}`);
    }

    await query(`UPDATE platform_modules SET depends_on = $2, updated_at = NOW() WHERE id = $1`, [id, dependsOn]);
    await logAudit({
      workshopId: null,
      dealershipId: null,
      departmentCode: 'DEP-PLT',
      actorId: req.user.id,
      action: 'PLATFORM_MODULE_DEPENDENCIES_UPDATED',
      entityType: 'platform_module',
      entityId: id,
      afterState: { moduleKey: targetMod.key, dependsOn },
      ipAddress: req.ip,
    });
    invalidateTenantCapabilities();
    res.json({ success: true, message: 'Module dependencies updated.' });
  } catch (err) {
    next(err);
  }
});

// POST /api/platform/dependencies (add feature dependency)
router.post('/dependencies', async (req, res, next) => {
  try {
    const { featureId, dependsOnFeatureId, dependsOnModuleId } = req.body || {};
    if (!featureId || (!dependsOnFeatureId && !dependsOnModuleId) || (dependsOnFeatureId && dependsOnModuleId)) {
      throw new ValidationError('Provide featureId and exactly one of dependsOnFeatureId or dependsOnModuleId.');
    }
    if (featureId === dependsOnFeatureId) {
      throw new BusinessRuleError('A feature cannot depend on itself.');
    }

    // Cycle check if feature -> feature
    if (dependsOnFeatureId) {
      const { rows: deps } = await query(`SELECT feature_id, depends_on_feature_id FROM feature_dependencies WHERE depends_on_feature_id IS NOT NULL`);
      const adj = new Map();
      for (const d of deps) {
        if (!adj.has(d.feature_id)) adj.set(d.feature_id, []);
        adj.get(d.feature_id).push(d.depends_on_feature_id);
      }
      if (!adj.has(featureId)) adj.set(featureId, []);
      adj.get(featureId).push(dependsOnFeatureId);
      const cycles = detectCycles(adj);
      if (cycles.length > 0) {
        throw new BusinessRuleError('Circular feature dependency rejected.');
      }
    }

    const { rows } = await query(
      `INSERT INTO feature_dependencies (feature_id, depends_on_feature_id, depends_on_module_id)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [featureId, dependsOnFeatureId || null, dependsOnModuleId || null]
    );
    invalidateTenantCapabilities();
    res.status(201).json({ success: true, dependency: rows[0] });
  } catch (err) {
    next(err);
  }
});

router.delete('/dependencies/:id', async (req, res, next) => {
  try {
    await query(`DELETE FROM feature_dependencies WHERE id = $1`, [req.params.id]);
    invalidateTenantCapabilities();
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 7. Page & Menu Builder
// ==========================================
router.get('/page-builder', async (req, res, next) => {
  try {
    const [pagesRes, editionsRes, tenantsRes, modulesRes, featuresRes] = await Promise.all([
      query(
        `SELECT pp.*, pm.key AS module_key, pm.name AS module_name, pf.key AS feature_key
         FROM platform_pages pp
         JOIN platform_modules pm ON pm.id = pp.module_id
         LEFT JOIN platform_features pf ON pf.id = pp.feature_id
         ORDER BY pp.default_order ASC, pp.default_label ASC`
      ),
      query(`SELECT id, key, name FROM product_editions WHERE is_active = TRUE ORDER BY is_system DESC, name ASC`),
      query(`SELECT id, code, name, edition_id FROM dealerships ORDER BY name ASC`),
      query(`SELECT id, key, name FROM platform_modules WHERE is_active = TRUE ORDER BY sort_order ASC`),
      query(`SELECT id, key, name, module_id FROM platform_features WHERE is_active = TRUE ORDER BY sort_order ASC`),
    ]);
    res.json({
      pages: pagesRes.rows,
      editions: editionsRes.rows,
      tenants: tenantsRes.rows,
      modules: modulesRes.rows,
      features: featuresRes.rows,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/pages', async (req, res, next) => {
  try {
    const schema = z.object({
      key: z.string().min(3).max(80).regex(/^[a-z0-9_.]+$/),
      moduleId: z.string().uuid(),
      featureId: z.string().uuid().nullable().optional(),
      routePath: z.string().min(1).startsWith('/'),
      defaultLabel: z.string().min(2),
      defaultGroup: z.string().default('OPERATIONS'),
      iconName: z.string().default('FileText'),
      defaultOrder: z.number().int().default(100),
      requiredResource: z.string().min(2),
      requiredAction: z.string().default('view'),
      isDefaultVisible: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error?.issues?.[0]?.message || 'Invalid page payload');
    const p = parsed.data;

    const { rows } = await query(
      `INSERT INTO platform_pages (key, module_id, feature_id, route_path, default_label, default_group, icon_name, default_order, required_resource, required_action, is_default_visible)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [p.key, p.moduleId, p.featureId || null, p.routePath, p.defaultLabel, p.defaultGroup, p.iconName, p.defaultOrder, p.requiredResource, p.requiredAction, p.isDefaultVisible]
    );
    invalidateTenantCapabilities();
    res.status(201).json({ success: true, page: rows[0] });
  } catch (err) {
    next(err);
  }
});

router.patch('/pages/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { defaultLabel, defaultGroup, routePath, moduleId, featureId, requiredResource, requiredAction, defaultOrder, isDefaultVisible, iconName } = req.body || {};
    const { rows } = await query(
      `UPDATE platform_pages
       SET default_label = COALESCE($2, default_label),
           default_group = CASE WHEN $3::boolean THEN $4 ELSE default_group END,
           route_path = COALESCE($5, route_path),
           module_id = COALESCE($6, module_id),
           feature_id = CASE WHEN $7::boolean THEN $8 ELSE feature_id END,
           required_resource = COALESCE($9, required_resource),
           required_action = COALESCE($10, required_action),
           default_order = COALESCE($11, default_order),
           is_default_visible = COALESCE($12, is_default_visible),
           icon_name = COALESCE($13, icon_name)
       WHERE id = $1
       RETURNING *`,
      [
        id,
        defaultLabel ?? null,
        defaultGroup !== undefined,
        defaultGroup ?? '',
        routePath ?? null,
        moduleId ?? null,
        featureId !== undefined,
        featureId || null,
        requiredResource ?? null,
        requiredAction ?? null,
        defaultOrder ?? null,
        typeof isDefaultVisible === 'boolean' ? isDefaultVisible : null,
        iconName ?? null,
      ]
    );
    if (rows.length === 0) throw new NotFoundError('Page');
    invalidateTenantCapabilities();
    res.json({ success: true, page: rows[0] });
  } catch (err) {
    next(err);
  }
});

router.get('/editions/:id/pages', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { rows } = await query(
      `SELECT pp.id AS page_id, pp.key, pp.route_path, pp.default_label, pp.default_group, pp.default_order, pp.icon_name, pp.is_default_visible,
              pm.key AS module_key, pm.name AS module_name,
              COALESCE(em.default_enabled, FALSE) AS module_enabled_in_edition,
              COALESCE(epc.custom_label, pp.default_label) AS label,
              COALESCE(epc.custom_group, pp.default_group) AS group_name,
              COALESCE(epc.sort_order, pp.default_order) AS sort_order,
              COALESCE(epc.is_visible, pp.is_default_visible) AS is_visible
       FROM platform_pages pp
       JOIN platform_modules pm ON pm.id = pp.module_id
       LEFT JOIN edition_modules em ON em.module_id = pm.id AND em.edition_id = $1
       LEFT JOIN page_configurations epc ON epc.page_id = pp.id AND epc.scope_type = 'edition' AND epc.edition_id = $1
       ORDER BY COALESCE(epc.sort_order, pp.default_order) ASC`,
      [id]
    );
    res.json({ pages: rows });
  } catch (err) {
    next(err);
  }
});

router.put('/editions/:id/pages', async (req, res, next) => {
  try {
    const { id } = req.params;
    const pages = Array.isArray(req.body?.pages) ? req.body.pages : [];

    await withTransaction(async (client) => {
      for (const p of pages) {
        const { rows: pRows } = await client.query(`SELECT id FROM platform_pages WHERE key = $1`, [p.pageKey]);
        if (pRows.length === 0) continue;
        await client.query(
          `INSERT INTO page_configurations (scope_type, edition_id, page_id, custom_label, custom_group, sort_order, is_visible, updated_by, updated_at)
           VALUES ('edition', $1, $2, $3, $4, $5, $6, $7, NOW())
           ON CONFLICT (edition_id, page_id) WHERE scope_type = 'edition'
           DO UPDATE SET
             custom_label = EXCLUDED.custom_label,
             custom_group = EXCLUDED.custom_group,
             sort_order = EXCLUDED.sort_order,
             is_visible = EXCLUDED.is_visible,
             updated_by = EXCLUDED.updated_by,
             updated_at = NOW()`,
          [id, pRows[0].id, p.customLabel || null, p.customGroup ?? null, p.sortOrder ?? null, Boolean(p.isVisible), req.user.id]
        );
      }

      await logAudit({
        workshopId: null,
        dealershipId: null,
        departmentCode: 'DEP-PLT',
        actorId: req.user.id,
        action: 'PLATFORM_EDITION_PAGES_UPDATED',
        entityType: 'product_edition',
        entityId: id,
        afterState: { updatedCount: pages.length },
        ipAddress: req.ip,
        client,
      });
    });

    invalidateTenantCapabilities();
    res.json({ success: true, message: 'Edition default navigation saved.' });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 8. Platform Roles & Permissions
// ==========================================
router.get('/roles', async (req, res, next) => {
  try {
    const [rolesRes, adminsRes] = await Promise.all([
      query(`SELECT * FROM platform_roles ORDER BY is_system DESC, name ASC`),
      query(`SELECT id, full_name, email, is_active, last_login_at, created_at FROM users WHERE is_platform_admin = TRUE ORDER BY created_at ASC`),
    ]);
    res.json({
      roles: rolesRes.rows,
      administrators: adminsRes.rows,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/roles', async (req, res, next) => {
  try {
    const schema = z.object({
      code: z.string().min(3).max(50).regex(/^[a-z0-9_]+$/),
      name: z.string().min(2),
      description: z.string().optional().default(''),
      permissions: z.array(z.string()).min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error?.issues?.[0]?.message || 'Invalid platform role');
    const d = parsed.data;

    const { rows } = await query(
      `INSERT INTO platform_roles (code, name, description, permissions, is_system)
       VALUES ($1, $2, $3, $4::jsonb, FALSE)
       RETURNING *`,
      [d.code, d.name, d.description, JSON.stringify(d.permissions)]
    );
    await logAudit({
      workshopId: null,
      dealershipId: null,
      departmentCode: 'DEP-PLT',
      actorId: req.user.id,
      action: 'PLATFORM_ROLE_CREATED',
      entityType: 'platform_role',
      entityId: rows[0].id,
      afterState: { code: d.code, permissions: d.permissions },
      ipAddress: req.ip,
    });
    res.status(201).json({ success: true, role: rows[0] });
  } catch (err) {
    next(err);
  }
});

router.patch('/roles/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, description, permissions } = req.body || {};
    const { rows: existing } = await query(`SELECT * FROM platform_roles WHERE id = $1`, [id]);
    if (existing.length === 0) throw new NotFoundError('Platform role');
    if (existing[0].code === 'platform_super_admin' && Array.isArray(permissions) && !permissions.includes('platform:*')) {
      throw new BusinessRuleError('Critical protection: platform_super_admin must retain platform:* wildcard permission.');
    }

    const { rows } = await query(
      `UPDATE platform_roles
       SET name = COALESCE($2, name),
           description = COALESCE($3, description),
           permissions = COALESCE($4::jsonb, permissions),
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [id, name ?? null, description ?? null, Array.isArray(permissions) ? JSON.stringify(permissions) : null]
    );
    await logAudit({
      workshopId: null,
      dealershipId: null,
      departmentCode: 'DEP-PLT',
      actorId: req.user.id,
      action: 'PLATFORM_ROLE_UPDATED',
      entityType: 'platform_role',
      entityId: id,
      beforeState: { permissions: existing[0].permissions },
      afterState: { permissions: rows[0].permissions },
      ipAddress: req.ip,
    });
    res.json({ success: true, role: rows[0] });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 9. Plans & Subscriptions (/api/platform/subscriptions)
// ==========================================
router.get('/subscriptions', async (req, res, next) => {
  try {
    const { search = '', status = 'all', plan = 'all' } = req.query;
    const params = [];
    const conds = [];

    if (search.trim()) {
      params.push(`%${search.trim()}%`);
      conds.push(`(d.name ILIKE $${params.length} OR d.code ILIKE $${params.length})`);
    }
    if (status !== 'all') {
      params.push(String(status));
      conds.push(`d.subscription_status = $${params.length}`);
    }
    if (plan !== 'all') {
      params.push(String(plan));
      conds.push(`d.subscription_plan = $${params.length}`);
    }

    const whereSql = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
    const [dlRes, histRes] = await Promise.all([
      query(
        `SELECT d.id, d.name, d.code, d.status AS tenant_status, d.subscription_plan, d.subscription_status,
                d.grace_period_days, d.past_due_since, d.grace_extended_until, d.restricted_access_policy,
                d.trial_ends_at, d.subscription_ends_at, d.created_at,
                pe.key AS edition_key, pe.name AS edition_name
         FROM dealerships d
         LEFT JOIN product_editions pe ON pe.id = d.edition_id
         ${whereSql}
         ORDER BY
           CASE d.subscription_status WHEN 'past_due' THEN 1 WHEN 'expired' THEN 2 WHEN 'trial' THEN 3 ELSE 4 END,
           d.name ASC`,
        params
      ),
      query(
        `SELECT a.id, a.dealership_id, d.name AS dealership_name, d.code AS dealership_code,
                a.action, a.before_state, a.after_state, a.created_at, u.full_name AS actor_name
         FROM audit_log a
         LEFT JOIN dealerships d ON d.id = a.dealership_id
         LEFT JOIN users u ON u.id = a.user_id
         WHERE a.action IN ('PLATFORM_TENANT_UPDATED', 'PLATFORM_TENANT_GRACE_EXTENDED', 'PLATFORM_SUBSCRIPTION_UPDATED', 'PLATFORM_TENANT_REACTIVATED')
         ORDER BY a.created_at DESC
         LIMIT 50`
      ),
    ]);

    const items = dlRes.rows.map((r) => ({
      ...r,
      computed: computeSubscriptionState(r),
    }));

    res.json({ total: items.length, items, history: histRes.rows });
  } catch (err) {
    next(err);
  }
});

router.patch('/subscriptions/:dealershipId', async (req, res, next) => {
  try {
    const { dealershipId } = req.params;
    const { subscriptionPlan, subscriptionStatus, gracePeriodDays, restrictedAccessPolicy, trialEndsAt, subscriptionEndsAt, extendDays } = req.body || {};

    const updated = await withTransaction(async (client) => {
      const { rows: beforeRows } = await client.query(`SELECT * FROM dealerships WHERE id = $1`, [dealershipId]);
      if (beforeRows.length === 0) throw new NotFoundError('Business');
      const before = beforeRows[0];

      let nextSubEnds = subscriptionEndsAt !== undefined ? subscriptionEndsAt : before.subscription_ends_at;
      if (extendDays && Number(extendDays) > 0) {
        const base = nextSubEnds && new Date(nextSubEnds) > new Date() ? new Date(nextSubEnds) : new Date();
        nextSubEnds = new Date(base.getTime() + Number(extendDays) * 24 * 60 * 60 * 1000).toISOString();
      }

      const nextStatus = subscriptionStatus || before.subscription_status;
      const pastDueSince =
        nextStatus === 'past_due' && before.subscription_status !== 'past_due'
          ? new Date().toISOString()
          : nextStatus !== 'past_due'
            ? null
            : before.past_due_since;

      const { rows } = await client.query(
        `UPDATE dealerships
         SET subscription_plan = COALESCE($2, subscription_plan),
             subscription_status = $3,
             grace_period_days = COALESCE($4, grace_period_days),
             restricted_access_policy = COALESCE($5, restricted_access_policy),
             trial_ends_at = CASE WHEN $6::boolean THEN $7 ELSE trial_ends_at END,
             subscription_ends_at = $8,
             past_due_since = $9,
             grace_extended_until = CASE WHEN $3 <> 'past_due' THEN NULL ELSE grace_extended_until END,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [
          dealershipId,
          subscriptionPlan ?? null,
          nextStatus,
          gracePeriodDays ?? null,
          restrictedAccessPolicy ?? null,
          trialEndsAt !== undefined,
          trialEndsAt || null,
          nextSubEnds || null,
          pastDueSince,
        ]
      );

      await logAudit({
        workshopId: null,
        dealershipId,
        departmentCode: 'DEP-PLT',
        actorId: req.user.id,
        action: 'PLATFORM_SUBSCRIPTION_UPDATED',
        entityType: 'dealership',
        entityId: dealershipId,
        beforeState: {
          subscription_plan: before.subscription_plan,
          subscription_status: before.subscription_status,
          subscription_ends_at: before.subscription_ends_at,
          grace_period_days: before.grace_period_days,
        },
        afterState: {
          subscription_plan: rows[0].subscription_plan,
          subscription_status: rows[0].subscription_status,
          subscription_ends_at: rows[0].subscription_ends_at,
          grace_period_days: rows[0].grace_period_days,
        },
        ipAddress: req.ip,
        client,
      });
      return rows[0];
    });

    invalidateTenantCapabilities(dealershipId);
    res.json({ success: true, subscription: computeSubscriptionState(updated), tenant: updated });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 10. Usage & Analytics (/api/platform/usage)
// ==========================================
router.get('/usage', async (req, res, next) => {
  try {
    const { edition = 'all', dealershipId = 'all', from = '', to = '' } = req.query;
    const params = [];
    const conds = [];

    if (edition !== 'all') {
      params.push(String(edition));
      conds.push(`pe.key = $${params.length}`);
    }
    if (dealershipId !== 'all') {
      params.push(String(dealershipId));
      conds.push(`d.id = $${params.length}`);
    }
    const whereSql = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';

    // Date window filter for transaction volumes
    const txConds = [];
    if (from) {
      params.push(String(from));
      txConds.push(`created_at >= $${params.length}::timestamptz`);
    }
    if (to) {
      params.push(`${String(to)}T23:59:59.999Z`);
      txConds.push(`created_at <= $${params.length}::timestamptz`);
    }
    const dateAnd = txConds.length > 0 ? `AND ${txConds.join(' AND ')}` : '';

    const { rows } = await query(
      `SELECT d.id, d.code, d.name, d.status, d.subscription_status, d.subscription_plan,
              pe.key AS edition_key, pe.name AS edition_name,
              (SELECT COUNT(*)::int FROM workshops w WHERE w.dealership_id = d.id) AS location_count,
              (SELECT COUNT(DISTINCT m.user_id)::int FROM workshop_memberships m JOIN workshops w ON w.id = m.workshop_id WHERE w.dealership_id = d.id AND m.is_active = TRUE) AS active_users,
              (SELECT COUNT(*)::int FROM bookings b JOIN workshops w ON w.id = b.workshop_id WHERE w.dealership_id = d.id ${dateAnd}) AS bookings_count,
              (SELECT COUNT(*)::int FROM work_orders wo JOIN workshops w ON w.id = wo.workshop_id WHERE w.dealership_id = d.id ${dateAnd}) AS work_orders_count,
              (SELECT COUNT(*)::int FROM invoices inv JOIN workshops w ON w.id = inv.workshop_id WHERE w.dealership_id = d.id ${dateAnd}) AS invoices_count,
              (SELECT COUNT(*)::int FROM vehicle_sales_bookings vsb WHERE vsb.dealership_id = d.id ${dateAnd}) AS sales_bookings_count,
              (SELECT COUNT(*)::int FROM insurance_claims icl WHERE icl.dealership_id = d.id ${dateAnd}) AS claims_count,
              (SELECT COALESCE(SUM(cd.file_size_bytes), 0)::bigint FROM customer_documents cd WHERE cd.dealership_id = d.id) AS document_storage_bytes,
              (SELECT COUNT(*)::int FROM audit_log al WHERE COALESCE(al.dealership_id, (SELECT w2.dealership_id FROM workshops w2 WHERE w2.id = al.workshop_id)) = d.id ${dateAnd}) AS audit_events_count
       FROM dealerships d
       LEFT JOIN product_editions pe ON pe.id = d.edition_id
       ${whereSql}
       ORDER BY d.name ASC`,
      params
    );

    const enriched = await Promise.all(
      rows.map(async (r) => {
        const caps = await resolveTenantCapabilities(r.id);
        return {
          ...r,
          document_storage_bytes: Number(r.document_storage_bytes || 0),
          enabled_modules_count: caps ? Object.values(caps.modules).filter(Boolean).length : 0,
          api_requests_count: null, // Honest indicator: per-tenant HTTP request metering not enabled
        };
      })
    );

    const summary = enriched.reduce(
      (acc, item) => {
        if (item.status === 'active') acc.activeBusinesses += 1;
        acc.totalUsers += item.active_users;
        acc.totalLocations += item.location_count;
        acc.totalStorageBytes += item.document_storage_bytes;
        acc.totalTransactions += item.work_orders_count + item.invoices_count + item.bookings_count + item.sales_bookings_count;
        return acc;
      },
      { activeBusinesses: 0, totalUsers: 0, totalLocations: 0, totalStorageBytes: 0, totalTransactions: 0 }
    );

    res.json({
      summary,
      items: enriched,
      unavailableMetrics: [
        {
          key: 'api_requests_count',
          reason: 'Per-tenant HTTP request telemetry counter is not persisted in PostgreSQL; transaction and audit volumes are shown instead.',
        },
      ],
    });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 11. Backups & Audited Tenant Data Export
// ==========================================
router.get('/backups', async (req, res, next) => {
  try {
    const [backupsRes, tenantsRes] = await Promise.all([
      query(
        `SELECT pb.*, d.name AS dealership_name, d.code AS dealership_code, u.full_name AS initiated_by_name
         FROM platform_backups pb
         LEFT JOIN dealerships d ON d.id = pb.dealership_id
         LEFT JOIN users u ON u.id = pb.initiated_by
         ORDER BY pb.created_at DESC
         LIMIT 50`
      ),
      query(`SELECT id, code, name FROM dealerships ORDER BY name ASC`),
    ]);

    res.json({
      infrastructure: {
        fullDatabaseBackupConfigured: false,
        automatedRestoreConfigured: false,
        tenantScopedExportSupported: true,
        documentation:
          'Automated full-cluster pg_dump archiving to external object storage (S3/GCS) and automated point-in-time restore are not configured in this environment. Tenant-scoped JSON configuration & operational snapshot exports are supported and fully audited.',
      },
      backups: backupsRes.rows,
      tenants: tenantsRes.rows,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/backups/tenant-export/:dealershipId', async (req, res, next) => {
  try {
    const { dealershipId } = req.params;
    const { rows: dlRows } = await query(`SELECT * FROM dealerships WHERE id = $1`, [dealershipId]);
    if (dlRows.length === 0) throw new NotFoundError('Business');
    const dl = dlRows[0];

    const [wsRes, deptRes, custRes, vehRes, woRes, invRes, caps] = await Promise.all([
      query(`SELECT id, name, city, address, phone, email, is_active FROM workshops WHERE dealership_id = $1`, [dealershipId]),
      query(`SELECT id, code, name, is_active FROM departments WHERE dealership_id = $1`, [dealershipId]),
      query(`SELECT c.id, c.full_name, c.phone, c.email, c.created_at FROM customers c JOIN workshops w ON w.id = c.workshop_id WHERE w.dealership_id = $1`, [dealershipId]),
      query(`SELECT v.id, v.make, v.model, v.year, v.registration, v.vin FROM vehicles v JOIN workshops w ON w.id = v.workshop_id WHERE w.dealership_id = $1`, [dealershipId]),
      query(`SELECT wo.id, wo.job_reference, wo.status, wo.created_at FROM work_orders wo JOIN workshops w ON w.id = wo.workshop_id WHERE w.dealership_id = $1`, [dealershipId]),
      query(`SELECT i.id, i.reference, i.total, i.amount_paid, i.status, i.created_at FROM invoices i JOIN workshops w ON w.id = i.workshop_id WHERE w.dealership_id = $1`, [dealershipId]),
      resolveTenantCapabilities(dealershipId, { useCache: false }),
    ]);

    const snapshot = {
      exportedAt: new Date().toISOString(),
      exportedBy: req.user.email,
      scope: 'tenant_isolated_snapshot',
      tenant: {
        id: dl.id,
        code: dl.code,
        name: dl.name,
        city: dl.city,
        country: dl.country,
        businessType: dl.business_type,
        status: dl.status,
        subscriptionStatus: dl.subscription_status,
        edition: caps?.tenant?.edition,
      },
      effectiveModules: caps?.modules || {},
      effectiveFeatures: caps?.features || {},
      workshops: wsRes.rows,
      departments: deptRes.rows,
      counts: {
        customers: custRes.rows.length,
        vehicles: vehRes.rows.length,
        workOrders: woRes.rows.length,
        invoices: invRes.rows.length,
      },
      records: {
        customers: custRes.rows,
        vehicles: vehRes.rows,
        workOrders: woRes.rows,
        invoices: invRes.rows,
      },
    };

    const jsonBytes = Buffer.byteLength(JSON.stringify(snapshot), 'utf8');

    const record = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO platform_backups (backup_type, scope, dealership_id, status, size_bytes, retention_days, notes, initiated_by)
         VALUES ('tenant_json_export', 'tenant', $1, 'completed', $2, 30, $3, $4)
         RETURNING *`,
        [dealershipId, jsonBytes, `Tenant-scoped snapshot export for ${dl.code}`, req.user.id]
      );

      await logAudit({
        workshopId: null,
        dealershipId,
        departmentCode: 'DEP-PLT',
        actorId: req.user.id,
        action: 'PLATFORM_TENANT_DATA_EXPORTED',
        entityType: 'platform_backup',
        entityId: rows[0].id,
        afterState: { dealershipCode: dl.code, sizeBytes: jsonBytes },
        ipAddress: req.ip,
        client,
      });
      return rows[0];
    });

    res.status(201).json({ success: true, backupRecord: record, snapshot });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 12. Dedicated Platform Audit Logs (/api/platform/audit-logs)
// ==========================================
router.get('/audit-logs', async (req, res, next) => {
  try {
    const { search = '', dealershipId = 'all', action = 'all', actorId = 'all', from = '', to = '', limit = 50, offset = 0 } = req.query;
    const params = [];
    const conds = [`(a.workshop_id IS NULL OR a.action LIKE 'PLATFORM_%')`];

    if (search.trim()) {
      params.push(`%${search.trim()}%`);
      conds.push(`(a.action ILIKE $${params.length} OR a.entity_type ILIKE $${params.length} OR d.name ILIKE $${params.length} OR u.email ILIKE $${params.length})`);
    }
    if (dealershipId !== 'all') {
      params.push(String(dealershipId));
      conds.push(`a.dealership_id = $${params.length}`);
    }
    if (action !== 'all') {
      params.push(String(action));
      conds.push(`a.action = $${params.length}`);
    }
    if (actorId !== 'all') {
      params.push(String(actorId));
      conds.push(`a.user_id = $${params.length}`);
    }
    if (from) {
      params.push(String(from));
      conds.push(`a.created_at >= $${params.length}::timestamptz`);
    }
    if (to) {
      params.push(`${String(to)}T23:59:59.999Z`);
      conds.push(`a.created_at <= $${params.length}::timestamptz`);
    }

    const whereSql = `WHERE ${conds.join(' AND ')}`;
    const lim = Math.min(parseInt(limit, 10) || 50, 200);
    const off = Math.max(parseInt(offset, 10) || 0, 0);

    const [countRes, itemsRes, actionsRes, actorsRes] = await Promise.all([
      query(`SELECT COUNT(*)::int AS cnt FROM audit_log a LEFT JOIN dealerships d ON d.id = a.dealership_id LEFT JOIN users u ON u.id = a.user_id ${whereSql}`, params),
      query(
        `SELECT a.id, a.action, a.entity_type, a.entity_id, a.department_code,
                a.before_state, a.after_state, a.metadata, a.ip_address, a.created_at,
                u.id AS actor_id, u.full_name AS actor_name, u.email AS actor_email,
                d.id AS dealership_id, d.name AS dealership_name, d.code AS dealership_code
         FROM audit_log a
         LEFT JOIN users u ON u.id = a.user_id
         LEFT JOIN dealerships d ON d.id = a.dealership_id
         ${whereSql}
         ORDER BY a.created_at DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, lim, off]
      ),
      query(`SELECT DISTINCT action FROM audit_log WHERE workshop_id IS NULL OR action LIKE 'PLATFORM_%' ORDER BY action ASC`),
      query(`SELECT DISTINCT u.id, u.full_name, u.email FROM audit_log a JOIN users u ON u.id = a.user_id WHERE a.workshop_id IS NULL OR a.action LIKE 'PLATFORM_%' ORDER BY u.full_name ASC`),
    ]);

    res.json({
      total: countRes.rows[0]?.cnt || 0,
      items: itemsRes.rows,
      limit: lim,
      offset: off,
      availableActions: actionsRes.rows.map((r) => r.action),
      availableActors: actorsRes.rows,
    });
  } catch (err) {
    next(err);
  }
});

// ==========================================
// 13. Platform Settings (/api/platform/settings)
// ==========================================
router.get('/settings', async (req, res, next) => {
  try {
    const { rows } = await query(
      `SELECT ps.key, ps.category, ps.value, ps.updated_at, u.full_name AS updated_by_name
       FROM platform_settings ps
       LEFT JOIN users u ON u.id = ps.updated_by
       ORDER BY ps.key ASC`
    );
    const settings = {};
    for (const r of rows) {
      settings[r.key] = r.value;
    }
    res.json({ settings, records: rows });
  } catch (err) {
    next(err);
  }
});

router.put('/settings/:key', async (req, res, next) => {
  try {
    const { key } = req.params;
    const allowedKeys = ['general', 'tenant_defaults', 'security', 'notifications'];
    if (!allowedKeys.includes(key)) {
      throw new ValidationError(`Unsupported settings section '${key}'.`);
    }
    const value = req.body?.value;
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new ValidationError('Settings value object is required.');
    }

    const updated = await withTransaction(async (client) => {
      const { rows: beforeRows } = await client.query(`SELECT value FROM platform_settings WHERE key = $1`, [key]);
      const before = beforeRows[0]?.value || {};

      const { rows } = await client.query(
        `INSERT INTO platform_settings (key, category, value, updated_by, updated_at)
         VALUES ($1, $1, $2::jsonb, $3, NOW())
         ON CONFLICT (key)
         DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = NOW()
         RETURNING *`,
        [key, JSON.stringify(value), req.user.id]
      );

      await logAudit({
        workshopId: null,
        dealershipId: null,
        departmentCode: 'DEP-PLT',
        actorId: req.user.id,
        action: 'PLATFORM_SETTINGS_UPDATED',
        entityType: 'platform_settings',
        entityId: null,
        beforeState: { section: key, value: before },
        afterState: { section: key, value },
        ipAddress: req.ip,
        client,
      });
      return rows[0];
    });

    res.json({ success: true, record: updated });
  } catch (err) {
    next(err);
  }
});

export default router;
