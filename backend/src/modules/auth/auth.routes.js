import { Router } from 'express';
import bcryptjs from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { query } from '../../shared/db.js';
import { config } from '../../config/index.js';
import { validate } from '../../middleware/validate.js';
import { AuthError, ForbiddenError, ValidationError } from '../../shared/errors.js';
import { DEFAULT_WORKSHOP_ID, DEFAULT_USER_ID, requireAuth } from '../../middleware/auth.js';
import { resolveTenantCapabilities } from '../platform/tenantCapabilities.js';
import { logAudit } from '../../middleware/audit.js';

const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

async function issueSessionForUser(user, req, res) {
  await query(
    `UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = NOW() WHERE id = $1`,
    [user.id]
  );

  const workshopId = user.workshop_id || DEFAULT_WORKSHOP_ID;
  const token = jwt.sign(
    { id: user.id, email: user.email, fullName: user.full_name },
    config.jwt.accessSecret,
    { expiresIn: config.jwt.accessExpiresIn }
  );

  const refreshToken = jwt.sign(
    { id: user.id, sessionToken: uuidv4() },
    config.jwt.refreshSecret,
    { expiresIn: config.jwt.refreshExpiresIn }
  );

  await query(
    `INSERT INTO refresh_sessions (user_id, token_hash, expires_at)
     VALUES ($1, $2, NOW() + INTERVAL '7 days')`,
    [user.id, refreshToken]
  );

  res.cookie('access_token', token, {
    httpOnly: true,
    secure: config.cookie.secure,
    sameSite: config.cookie.sameSite,
    maxAge: 15 * 60 * 1000,
  });

  await logAudit({
    workshopId,
    dealershipId: user.dealership_id || req.dealershipId || workshopId,
    departmentCode: req.departmentCode || 'DEP-ACC',
    actorId: user.id,
    action: 'LOGIN',
    entityType: 'user',
    entityId: user.id,
    afterState: { email: user.email, role: user.role || 'technician' },
    metadata: { role: user.role || 'technician', email: user.email },
    ipAddress: req.ip || req.connection?.remoteAddress,
  });

  return res.json({
    token,
    refreshToken,
    user: {
      id: user.id,
      name: user.full_name,
      email: user.email,
      role: user.role || 'technician',
      permissions: user.permissions || [],
    },
  });
}

router.post('/login', validate(loginSchema), async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const { rows } = await query(
      `SELECT u.id, u.email, u.password_hash, u.full_name, u.is_active, u.is_platform_admin,
              u.failed_login_attempts, u.locked_until,
              m.role, m.permissions, m.workshop_id,
              d.id AS dealership_id, d.status AS dealership_status, d.suspension_reason
       FROM users u
       LEFT JOIN workshop_memberships m ON m.user_id = u.id AND m.is_active = true
       LEFT JOIN workshops w ON w.id = m.workshop_id
       LEFT JOIN dealerships d ON d.id = w.dealership_id
       WHERE u.email = $1`,
      [email.toLowerCase().trim()]
    );

    if (rows.length === 0) {
      throw new AuthError('Invalid email or password');
    }

    const user = rows[0];

    // Check account lockout
    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      const remainingMinutes = Math.max(1, Math.ceil((new Date(user.locked_until).getTime() - Date.now()) / (60 * 1000)));
      const err = new AuthError(`Account is temporarily locked due to too many failed login attempts. Try again in ${remainingMinutes} minute(s).`);
      err.statusCode = 423;
      throw err;
    }

    // Check active status
    if (!user.is_active) {
      throw new AuthError('Account has been deactivated. Please contact your administrator.');
    }

    if (!user.is_platform_admin && user.dealership_status && user.dealership_status !== 'active') {
      const msg = user.dealership_status === 'suspended'
        ? (user.suspension_reason
            ? `This business account is suspended: ${user.suspension_reason}`
            : 'This business account is currently suspended. Please contact platform support.')
        : `This business account is currently ${user.dealership_status}.`;
      const err = new ForbiddenError(msg);
      err.code = user.dealership_status === 'suspended' ? 'TENANT_SUSPENDED' : 'TENANT_INACTIVE';
      throw err;
    }

    const match = await bcryptjs.compare(password, user.password_hash);
    if (!match) {
      const attempts = (user.failed_login_attempts || 0) + 1;
      if (attempts >= 5) {
        await query(
          `UPDATE users SET failed_login_attempts = $1, locked_until = NOW() + INTERVAL '15 minutes' WHERE id = $2`,
          [attempts, user.id]
        );
        const err = new AuthError('Account has been locked for 15 minutes due to 5 failed login attempts.');
        err.statusCode = 423;
        throw err;
      } else {
        await query(
          `UPDATE users SET failed_login_attempts = $1 WHERE id = $2`,
          [attempts, user.id]
        );
        throw new AuthError('Invalid email or password');
      }
    }

    // Successful login
    return await issueSessionForUser(user, req, res);
  } catch (err) {
    next(err);
  }
});

// Quick Login endpoint for development/demo environments only (guarded by config.enableDemoAccounts)
router.post('/demo-login', async (req, res, next) => {
  try {
    if (!config.enableDemoAccounts) {
      throw new ForbiddenError('Quick Login is disabled in this environment.');
    }
    const email = String(req.body?.email || '').toLowerCase().trim();
    if (!email) {
      throw new ValidationError('Email is required.');
    }

    const { rows } = await query(
      `SELECT u.id, u.email, u.full_name, u.is_active, u.is_platform_admin,
              m.role, m.permissions, m.workshop_id,
              d.id AS dealership_id, d.status AS dealership_status, d.suspension_reason
       FROM users u
       LEFT JOIN workshop_memberships m ON m.user_id = u.id AND m.is_active = true
       LEFT JOIN workshops w ON w.id = m.workshop_id
       LEFT JOIN dealerships d ON d.id = w.dealership_id
       WHERE u.email = $1`,
      [email]
    );

    if (rows.length === 0) {
      throw new AuthError('Account not found.');
    }
    const user = rows[0];
    if (!user.is_active) {
      throw new AuthError('Account has been deactivated.');
    }
    if (!user.is_platform_admin && user.dealership_status && user.dealership_status !== 'active') {
      throw new ForbiddenError(`This business account is currently ${user.dealership_status}.`);
    }

    return await issueSessionForUser(user, req, res);
  } catch (err) {
    next(err);
  }
});

router.post('/logout', async (req, res, next) => {
  try {
    const token = req.body?.refreshToken;
    if (token) {
      await query('DELETE FROM refresh_sessions WHERE token_hash = $1', [token]).catch(() => {});
    }
    if (req.user?.id) {
      await logAudit({
        workshopId: req.workshopId || DEFAULT_WORKSHOP_ID,
        dealershipId: req.dealershipId || req.workshopId || DEFAULT_WORKSHOP_ID,
        departmentCode: req.departmentCode || 'DEP-ACC',
        actorId: req.user.id,
        action: 'LOGOUT',
        entityType: 'user',
        entityId: req.user.id,
        afterState: { email: req.user.email },
        metadata: { email: req.user.email },
        ipAddress: req.ip || req.connection?.remoteAddress,
      });
    }
    res.clearCookie('access_token');
    res.json({ success: true, message: 'Logged out successfully' });
  } catch (err) {
    next(err);
  }
});

router.get('/demo-accounts', async (req, res, next) => {
  try {
    if (!config.enableDemoAccounts) {
      return res.status(403).json({
        enabled: false,
        message: 'Demonstration accounts are disabled in this environment.',
        businesses: [],
      });
    }

    // Query active dealerships
    const { rows: dealerships } = await query(`
      SELECT id, name, code, city, address
      FROM dealerships
      WHERE is_active = true AND COALESCE(status, 'active') = 'active'
      ORDER BY code ASC
    `);

    // Query seeded users and roles
    const { rows: users } = await query(`
      SELECT u.id, u.email, u.full_name,
             m.role, m.department_code, m.workshop_id,
             r.code as role_code, r.name as role_name, r.description as role_desc,
             w.name as workshop_name, w.dealership_id,
             d.name as department_name
      FROM users u
      JOIN workshop_memberships m ON m.user_id = u.id AND m.is_active = true
      JOIN workshops w ON w.id = m.workshop_id
      JOIN roles r ON r.id = m.role_id
      LEFT JOIN departments d ON d.dealership_id = w.dealership_id AND d.code = m.department_code
      WHERE u.is_active = true
      ORDER BY r.code ASC
    `);

    const ROLE_INTENDED_ACCESS = {
      director: 'Full administrative authority across all modules, approvals, and audit logs.',
      service_advisor: 'Vehicle reception, customer bookings, job card creation, and estimates.',
      technician: 'Mechanical bay job execution, task completion, and inspection checklist.',
      storekeeper: 'Parts catalog, inventory stock counts, parts issues, and reorder alerts.',
      cashier: 'Customer payment collection, receipt voucher issuance, and cashier reconciliation.',
      accounts_manager: 'General ledger oversight, invoice/payment approvals, and expense management.',
      salesperson: 'Vehicle sales leads, customer KYC vault, quotations, and booking orders.',
    };

    const businesses = dealerships.map(dl => {
      const accounts = users
        .filter(u => u.dealership_id === dl.id)
        .map(u => ({
          userId: u.id,
          email: u.email,
          fullName: u.full_name,
          roleCode: u.role_code || u.role,
          roleName: u.role_name || u.role,
          departmentCode: u.department_code,
          departmentName: u.department_name || u.department_code,
          workshopId: u.workshop_id,
          workshopName: u.workshop_name,
          dealershipId: dl.id,
          dealershipName: dl.name,
          dealershipCode: dl.code,
          city: dl.city,
          intendedAccess: ROLE_INTENDED_ACCESS[u.role_code] || u.role_desc || 'Authorized workspace access.',
          demoPassword: config.demoUserPassword,
        }));

      return {
        id: dl.id,
        name: dl.name,
        code: dl.code,
        city: dl.city,
        address: dl.address,
        accounts,
      };
    });

    res.json({
      enabled: true,
      platformAdmin: {
        implemented: true,
        name: 'Platform Super Admin',
        roleCode: 'platform_super_admin',
        description: 'Cross-tenant platform governance, dealership onboarding, and system-wide audit oversight.',
        accounts: [
          {
            userId: '00000000-0000-0000-0000-000000000000',
            email: 'superadmin@pitperks.platform',
            fullName: 'Platform Super Admin',
            roleCode: 'platform_super_admin',
            roleName: 'Platform Super Admin',
            departmentCode: 'DEP-PLT',
            departmentName: 'Global Platform Governance',
            dealershipName: 'PitPerks Platform Network',
            dealershipCode: 'PLATFORM',
            city: 'Cloud Network',
            intendedAccess: 'Global tenant provisioning, cross-tenant operational metrics, and audit oversight.',
            demoPassword: config.demoUserPassword,
          },
        ],
      },
      businesses: businesses.filter(b => b.accounts.length > 0),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/session', requireAuth, async (req, res, next) => {
  try {
    if (req.user?.isPlatformAdmin) {
      return res.json({
        user: {
          id: req.user.id,
          name: req.user.fullName,
          email: req.user.email,
          role: 'platform_super_admin',
          roleName: 'Platform Super Admin',
          isPlatformAdmin: true,
          permissions: ['*'],
          actions: {},
          departmentCode: 'DEP-PLT',
          dealershipId: null,
          dealershipName: 'PitPerks Platform Network',
          dealershipCode: 'PLATFORM',
        },
        workshop: {
          id: null,
          name: 'Global Platform Console',
          city: 'Cloud Network',
          dealershipName: 'PitPerks Platform Network',
          dealershipId: null,
        },
      });
    }

    const userId = req.user.id;
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;

    const { rows: userRows } = await query(
      `SELECT u.id, u.email, u.full_name, m.role, m.permissions, m.department_code, m.workshop_id,
              r.name as role_name, r.code as role_code,
              d.id as dealership_id, d.name as dealership_name, d.code as dealership_code
       FROM users u
       LEFT JOIN workshop_memberships m ON m.user_id = u.id AND m.workshop_id = $2
       LEFT JOIN roles r ON r.id = m.role_id
       LEFT JOIN workshops w ON w.id = m.workshop_id
       LEFT JOIN dealerships d ON d.id = w.dealership_id
       WHERE u.id = $1`,
      [userId, workshopId]
    );

    if (userRows.length === 0) {
      throw new AuthError('User session not found');
    }

    const { rows: wsRows } = await query(
      `SELECT id, name, address, city, phone, email, timezone, currency_code, operating_hours
       FROM workshops WHERE id = $1`,
      [workshopId]
    );

    const user = userRows[0];
    const resolvedDealershipId = user.dealership_id || req.dealershipId;
    const caps = resolvedDealershipId ? await resolveTenantCapabilities(resolvedDealershipId) : null;

    if (caps?.tenant && caps.tenant.status !== 'active') {
      const err = new ForbiddenError(
        caps.tenant.suspensionReason
          ? `This business account is suspended: ${caps.tenant.suspensionReason}`
          : `This business account is ${caps.tenant.status}.`
      );
      err.code = caps.tenant.status === 'suspended' ? 'TENANT_SUSPENDED' : 'TENANT_INACTIVE';
      throw err;
    }

    if (caps?.tenant?.subscription?.effectiveAccessMode === 'blocked') {
      const err = new ForbiddenError(
        caps.tenant.subscription.warningMessage || 'Subscription access is currently restricted.'
      );
      err.code = 'SUBSCRIPTION_BLOCKED';
      throw err;
    }

    const ws = wsRows[0] || {
      name: 'PitPerks Workshop',
      address: 'Main Boulevard',
      city: 'Faisalabad',
      phone: '',
      email: '',
      operatingHours: '',
    };

    res.json({
      user: {
        id: user.id,
        name: user.full_name,
        role: user.role_code || user.role || 'technician',
        roleName: user.role_name || user.role,
        email: user.email,
        permissions: req.membership?.permissions || user.permissions || [],
        actions: req.membership?.actions || {},
        departmentCode: user.department_code || req.departmentCode || 'DEP-MEC',
        dealershipId: user.dealership_id,
        dealershipName: user.dealership_name || 'PitPerks Dealership',
        dealershipCode: user.dealership_code || 'PP-01',
      },
      workshop: {
        id: ws.id,
        name: ws.name,
        address: ws.address,
        city: ws.city,
        dealershipName: user.dealership_name || 'PitPerks Dealership',
        dealershipId: user.dealership_id,
        phone: ws.phone,
        email: ws.email,
        operatingHours: ws.operating_hours,
      },
      tenant: caps ? caps.tenant : null,
      capabilities: caps ? { modules: caps.modules, features: caps.features } : { modules: {}, features: {} },
      navigation: caps ? caps.navigation : [],
    });
  } catch (err) {
    next(err);
  }
});

export default router;
