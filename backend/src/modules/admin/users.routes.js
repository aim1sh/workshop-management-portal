import { Router } from 'express';
import bcryptjs from 'bcryptjs';
import { z } from 'zod';
import { query } from '../../shared/db.js';
import { validate } from '../../middleware/validate.js';
import { NotFoundError, ForbiddenError, ConflictError } from '../../shared/errors.js';
import { DEFAULT_WORKSHOP_ID, requireAuth } from '../../middleware/auth.js';

const router = Router();

// Protect all admin routes: only Managing Directors and Platform Admins
router.use((req, res, next) => {
  if (!req.user) {
    return next(new ForbiddenError('Authentication required'));
  }
  const isAuthorized = req.isPlatformAdmin || req.membership?.isSuper;
  if (!isAuthorized) {
    return next(new ForbiddenError('Administrative access restricted to Managing Director and Platform Administrators'));
  }
  next();
});

const createUserSchema = z.object({
  fullName: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(6),
  departmentCode: z.string().default('DEP-MEC'),
  roleCode: z.string().default('technician'),
});

// GET /api/admin/roles
router.get('/roles', async (req, res, next) => {
  try {
    const dealershipId = req.dealershipId || req.workshopId || DEFAULT_WORKSHOP_ID;
    const { rows: roles } = await query(
      `SELECT r.id, r.name, r.code, r.department_code, r.description, r.is_system, r.created_at
       FROM roles r
       WHERE r.dealership_id = $1
       ORDER BY r.name ASC`,
      [dealershipId]
    );

    const { rows: perms } = await query(
      `SELECT rp.role_id, rp.resource, rp.can_view, rp.can_create, rp.can_edit, 
              rp.can_approve, rp.can_export, rp.can_reverse, rp.can_delete
       FROM role_permissions rp
       JOIN roles r ON r.id = rp.role_id
       WHERE r.dealership_id = $1`,
      [dealershipId]
    );

    const rolesWithPerms = roles.map((role) => {
      const rolePerms = perms.filter((p) => p.role_id === role.id);
      return {
        ...role,
        permissions: rolePerms.reduce((acc, p) => {
          acc[p.resource] = {
            can_view: p.can_view,
            can_create: p.can_create,
            can_edit: p.can_edit,
            can_approve: p.can_approve,
            can_export: p.can_export,
            can_reverse: p.can_reverse,
            can_delete: p.can_delete,
          };
          return acc;
        }, {}),
      };
    });

    res.json({ roles: rolesWithPerms });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/users
router.get('/users', async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { rows: users } = await query(
      `SELECT u.id, u.email, u.full_name, u.is_active, u.created_at, u.last_login_at,
              m.role as legacy_role, m.department_code, m.is_active as membership_active,
              r.id as role_id, r.name as role_name, r.code as role_code,
              d.name as department_name
       FROM users u
       JOIN workshop_memberships m ON m.user_id = u.id AND m.workshop_id = $1
       LEFT JOIN roles r ON r.id = m.role_id
       LEFT JOIN departments d ON d.code = m.department_code
       ORDER BY u.created_at ASC`,
      [workshopId]
    );

    // Fetch permission matrix for all retrieved roles
    const roleIds = Array.from(new Set(users.map((u) => u.role_id).filter(Boolean)));
    let perms = [];
    if (roleIds.length > 0) {
      const { rows } = await query(
        `SELECT role_id, resource, can_view, can_create, can_edit, 
                can_approve, can_export, can_reverse, can_delete
         FROM role_permissions
         WHERE role_id = ANY($1)`,
        [roleIds]
      );
      perms = rows;
    }

    const payload = users.map((u) => {
      const rolePerms = perms.filter((p) => p.role_id === u.role_id);
      return {
        id: u.id,
        email: u.email,
        fullName: u.full_name,
        isActive: u.is_active,
        lastLoginAt: u.last_login_at,
        department: {
          code: u.department_code || 'DEP-MEC',
          name: u.department_name || 'Mechanical Workshop',
        },
        role: {
          id: u.role_id,
          code: u.role_code || u.legacy_role,
          name: u.role_name || u.legacy_role,
        },
        permissions: rolePerms.reduce((acc, p) => {
          acc[p.resource] = {
            view: p.can_view,
            create: p.can_create,
            edit: p.can_edit,
            approve: p.can_approve,
            export: p.can_export,
            reverse: p.can_reverse,
            delete: p.can_delete,
          };
          return acc;
        }, {}),
      };
    });

    res.json({ users: payload });
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/users
router.post('/users', validate(createUserSchema), async (req, res, next) => {
  try {
    const { fullName, email, password, departmentCode, roleCode } = req.body;
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const dealershipId = req.dealershipId || workshopId;

    // Check duplicate email
    const { rows: existing } = await query('SELECT id FROM users WHERE email = $1', [email.toLowerCase().trim()]);
    if (existing.length > 0) {
      throw new ConflictError('A user with this email address already exists');
    }

    // Resolve role ID
    const { rows: roleRows } = await query(
      `SELECT id, name, code FROM roles WHERE dealership_id = $1 AND code = $2`,
      [dealershipId, roleCode]
    );
    const roleId = roleRows[0]?.id || null;

    const passwordHash = await bcryptjs.hash(password, 10);

    // Insert user
    const { rows: userRows } = await query(
      `INSERT INTO users (email, password_hash, full_name)
       VALUES ($1, $2, $3)
       RETURNING id, email, full_name, is_active, created_at`,
      [email.toLowerCase().trim(), passwordHash, fullName.trim()]
    );
    const newUser = userRows[0];

    // Insert membership
    await query(
      `INSERT INTO workshop_memberships (workshop_id, user_id, role, role_id, department_code, joined_at)
       VALUES ($1, $2, $3, $4, $5, NOW())`,
      [workshopId, newUser.id, roleCode, roleId, departmentCode]
    );

    res.status(201).json({
      message: 'Employee account created successfully',
      user: {
        id: newUser.id,
        email: newUser.email,
        fullName: newUser.full_name,
        role: roleCode,
        departmentCode,
      },
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/admin/users/:id
router.patch('/users/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { isActive, roleCode, departmentCode } = req.body;
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const dealershipId = req.dealershipId || workshopId;

    if (isActive !== undefined) {
      await query('UPDATE users SET is_active = $1, updated_at = NOW() WHERE id = $2', [Boolean(isActive), id]);
      if (!isActive) {
        // Immediately revoke active sessions
        await query('DELETE FROM refresh_sessions WHERE user_id = $1', [id]).catch(() => {});
      }
    }

    if (roleCode) {
      const { rows: roleRows } = await query(
        'SELECT id FROM roles WHERE dealership_id = $1 AND code = $2',
        [dealershipId, roleCode]
      );
      const roleId = roleRows[0]?.id || null;
      await query(
        `UPDATE workshop_memberships 
         SET role = $1, role_id = $2, updated_at = NOW() 
         WHERE user_id = $3 AND workshop_id = $4`,
        [roleCode, roleId, id, workshopId]
      );
    }

    if (departmentCode) {
      await query(
        `UPDATE workshop_memberships 
         SET department_code = $1, updated_at = NOW() 
         WHERE user_id = $2 AND workshop_id = $3`,
        [departmentCode, id, workshopId]
      );
    }

    const { rows: updated } = await query(
      `SELECT u.id, u.email, u.full_name, u.is_active, m.role, m.department_code
       FROM users u
       JOIN workshop_memberships m ON m.user_id = u.id AND m.workshop_id = $2
       WHERE u.id = $1`,
      [id, workshopId]
    );

    if (updated.length === 0) {
      throw new NotFoundError('User');
    }

    res.json({
      message: 'Employee updated successfully',
      user: updated[0],
    });
  } catch (err) {
    next(err);
  }
});

export default router;

