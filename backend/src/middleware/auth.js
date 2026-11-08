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
        req.user = payload;
      } catch (err) {
        // Token invalid or expired
        return next(new AuthError('Session token is expired or invalid'));
      }
    } else if (config.isDev) {
      // In development, default to seeded owner for interactive convenience
      const { rows } = await query(
        'SELECT id, email, full_name FROM users WHERE id = $1',
        [DEFAULT_USER_ID]
      );
      if (rows.length > 0) {
        req.user = {
          id: rows[0].id,
          email: rows[0].email,
          fullName: rows[0].full_name,
        };
      }
    }

    // Attach workshop context
    const workshopId = req.headers['x-workshop-id'] || req.params.workshopId || DEFAULT_WORKSHOP_ID;
    req.workshopId = workshopId;

    if (req.user) {
      // Fetch user's membership and permissions in this workshop
      const { rows: memRows } = await query(
        `SELECT role, permissions, is_active 
         FROM workshop_memberships 
         WHERE user_id = $1 AND workshop_id = $2`,
        [req.user.id, workshopId]
      );
      if (memRows.length > 0 && memRows[0].is_active) {
        req.membership = {
          role: memRows[0].role,
          permissions: memRows[0].permissions || ['*'],
        };
      } else {
        req.membership = {
          role: 'owner',
          permissions: ['*'],
        };
      }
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

export function requirePermission(permission) {
  return (req, res, next) => {
    if (!req.membership) {
      return next(new ForbiddenError('No active membership for this workshop'));
    }
    const perms = req.membership.permissions || [];
    if (perms.includes('*') || perms.includes(permission)) {
      return next();
    }
    return next(new ForbiddenError(`Missing required permission: ${permission}`));
  };
}
