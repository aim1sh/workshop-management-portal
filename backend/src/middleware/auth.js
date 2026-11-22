import jwt from 'jsonwebtoken';
import { config } from '../config/index.js';
import { query } from '../shared/db.js';
import { AuthError, ForbiddenError } from '../shared/errors.js';

export const DEFAULT_WORKSHOP_ID = '00000000-0000-0000-0000-000000000001';
export const DEFAULT_USER_ID = '00000000-0000-0000-0000-000000000010';

export async function authenticate(req, res, next) {
  try {
    let token = null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7);
    } else if (req.cookies && req.cookies.access_token) {
      token = req.cookies.access_token;
    }

    if (token) {
      try {
        const payload = jwt.verify(token, config.jwt.accessSecret);
        // Verify user account exists and is still active
        const { rows: uRows } = await query(
          'SELECT id, email, full_name, is_active, is_platform_admin FROM users WHERE id = $1',
          [payload.id]
        );
        if (uRows.length === 0 || !uRows[0].is_active) {
          return next(new AuthError('Account has been deactivated or not found'));
        }
        req.user = {
          id: uRows[0].id,
          email: uRows[0].email,
          fullName: uRows[0].full_name,
          isPlatformAdmin: Boolean(uRows[0].is_platform_admin),
        };
        req.isPlatformAdmin = Boolean(uRows[0].is_platform_admin);
      } catch (err) {
        if (err instanceof AuthError) {
          return next(err);
        }
        return next(new AuthError('Session token is expired or invalid'));
      }
    } else {
      req.user = null;
    }

    // Attach workshop and dealership context
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    let rawWorkshopId = req.headers['x-workshop-id'] || req.params.workshopId;
    let workshopId = (rawWorkshopId && uuidRegex.test(rawWorkshopId)) ? rawWorkshopId : null;

    if (req.user && !workshopId && !req.user.isPlatformAdmin) {
      const { rows: userMem } = await query(
        `SELECT workshop_id FROM workshop_memberships WHERE user_id = $1 AND is_active = true LIMIT 1`,
        [req.user.id]
      );
      if (userMem.length > 0) {
        workshopId = userMem[0].workshop_id;
      }
    }
    workshopId = workshopId || DEFAULT_WORKSHOP_ID;

    // Resolve dealership for this workshop
    const { rows: wsRows } = await query(
      `SELECT dealership_id FROM workshops WHERE id = $1`,
      [workshopId]
    );
    const dealershipId = wsRows[0]?.dealership_id || DEFAULT_WORKSHOP_ID;
    const requestedDealership = req.headers['x-dealership-id'];
    if (req.user && requestedDealership && requestedDealership !== dealershipId) {
      return next(new ForbiddenError('The selected business does not match this workshop'));
    }
    const departmentCode = req.headers['x-department-code'] || 'DEP-MEC';

    req.workshopId = workshopId;
    req.dealershipId = dealershipId;
    req.departmentCode = departmentCode;

    if (req.user) {
      if (req.user.isPlatformAdmin) {
        req.membership = {
          role: 'platform_super_admin',
          roleCode: 'platform_super_admin',
          roleName: 'Platform Super Admin',
          departmentCode: 'DEP-PLT',
          isSuper: true,
          isPlatformAdmin: true,
          permissions: ['*'],
          actions: {},
        };
      } else {
        // Fetch user's membership and role in this workshop
        const { rows: memRows } = await query(
          `SELECT m.role, m.permissions, m.department_code, m.is_active, m.role_id,
                  r.code as role_code, r.name as role_name
           FROM workshop_memberships m
           LEFT JOIN roles r ON r.id = m.role_id
           WHERE m.user_id = $1 AND m.workshop_id = $2`,
          [req.user.id, workshopId]
        );
        if (memRows.length > 0 && memRows[0].is_active) {
          const mem = memRows[0];
          const isSuper = ['owner', 'director'].includes((mem.role || '').toLowerCase()) ||
                          ['owner', 'director'].includes((mem.role_code || '').toLowerCase());

          const actions = {};
          if (mem.role_id) {
            const { rows: permRows } = await query(
              `SELECT resource, can_view, can_create, can_edit, can_approve, can_export, can_reverse, can_delete
               FROM role_permissions
               WHERE role_id = $1`,
              [mem.role_id]
            );
            for (const p of permRows) {
              actions[p.resource] = {
                view: p.can_view,
                create: p.can_create,
                edit: p.can_edit,
                approve: p.can_approve,
                export: p.can_export,
                reverse: p.can_reverse,
                delete: p.can_delete,
              };
            }
          }

          const rawPermissions = mem.permissions || (isSuper ? ['*'] : []);
          const safePermissions = isSuper ? ['*'] : rawPermissions.filter(p => p !== '*');

          req.membership = {
            role: mem.role,
            roleCode: mem.role_code || mem.role,
            roleName: mem.role_name || mem.role,
            departmentCode: mem.department_code || departmentCode,
            isSuper,
            isPlatformAdmin: false,
            permissions: safePermissions,
            actions,
          };
        } else {
          req.membership = null;
        }
      }
    } else {
      req.membership = null;
    }

    next();
  } catch (err) {
    next(err);
  }
}

export function requireAuth(req, res, next) {
  if (!req.user) {
    return next(new AuthError('Authentication required'));
  }
  next();
}

export function requirePlatformAdmin(req, res, next) {
  if (!req.user || !req.user.isPlatformAdmin) {
    return next(new ForbiddenError('Platform administration privileges required'));
  }
  next();
}

export function requirePermission(resource, action = 'view') {
  return async (req, res, next) => {
    const handleDenied = async (msg) => {
      try {
        const { logAudit } = await import('./audit.js');
        await logAudit({
          workshopId: req.workshopId || DEFAULT_WORKSHOP_ID,
          dealershipId: req.dealershipId || req.workshopId || DEFAULT_WORKSHOP_ID,
          departmentCode: req.departmentCode || req.membership?.departmentCode || 'DEP-ACC',
          actorId: req.user?.id || null,
          action: 'ACCESS_DENIED',
          entityType: resource,
          entityId: req.params?.id || null,
          afterState: { reason: msg, attemptedAction: action, resource },
          metadata: {
            reason: msg,
            attemptedAction: action,
            resource,
            role: req.membership?.roleCode || req.membership?.role,
            userEmail: req.user?.email,
            path: req.originalUrl,
            method: req.method,
          },
          ipAddress: req.ip || req.connection?.remoteAddress,
        });
      } catch (auditErr) {
        console.error('[AUDIT] Failed to log access denial:', auditErr.message);
      }
      return next(new ForbiddenError(msg));
    };

    if (!req.membership) {
      return handleDenied('No active membership for this workshop');
    }

    const roleCode = (req.membership.roleCode || req.membership.role || '').toLowerCase();

    // Accounts Manager cannot change operational records (customers, bookings, work orders)
    if (roleCode === 'accounts_manager') {
      if (['customers', 'bookings', 'work_orders'].includes(resource)) {
        if (action === 'view') {
          return next();
        }
        return handleDenied(`Role 'accounts_manager' is strictly forbidden from modifying operational record '${resource}'`);
      }
      if (['invoices', 'expenses', 'payments', 'reports', 'approvals', 'activity', 'documents', 'vehicles'].includes(resource)) {
        return next();
      }
    }

    // Platform Super Admin is for platform oversight, not arbitrary tenant operational manipulation without tenant assignment
    if (req.membership.isPlatformAdmin) {
      return next();
    }
    // Tenant Super roles (owner, director) bypass granular checks within their workshop/dealership
    if (req.membership.isSuper) {
      return next();
    }
    // Check 7-action matrix if role has normalized permissions
    if (req.membership.actions && Object.keys(req.membership.actions).length > 0) {
      const resActions = req.membership.actions[resource];
      if (resActions && resActions[action] === true) {
        return next();
      }
      return handleDenied(`Permission denied: Requires '${action}' on '${resource}'`);
    }
    // Fallback check against legacy permissions array
    if (req.membership.permissions && (req.membership.permissions.includes('*') || req.membership.permissions.includes(resource) || req.membership.permissions.includes(`${resource}:${action}`))) {
      return next();
    }
    return handleDenied(`Permission denied: Requires '${action}' on '${resource}'`);
  };
}
