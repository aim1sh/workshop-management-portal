import { Router } from 'express';
import { query } from '../../shared/db.js';
import { DEFAULT_WORKSHOP_ID } from '../../middleware/auth.js';
import { ForbiddenError } from '../../shared/errors.js';

const router = Router();

function requireAuditAccess(req, res, next) {
  if (!req.membership) {
    return next(new ForbiddenError('No active membership for this workshop'));
  }
  const isPermitted = req.membership.isSuper || 
                      req.membership.isPlatformAdmin ||
                      ['director', 'owner', 'accounts_manager'].includes(req.membership.roleCode);
  if (!isPermitted) {
    return next(new ForbiddenError('Permission denied: Audit trail requires Director or Accounts Manager role'));
  }
  next();
}

// GET /api/activity (Legacy Overview feed)
router.get('/', async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { rows } = await query(
      `SELECT 
        a.id,
        a.action,
        a.entity_type,
        a.entity_id,
        a.department_code,
        a.before_state,
        a.after_state as details,
        a.metadata,
        a.created_at,
        u.full_name as actor_name
       FROM audit_log a
       LEFT JOIN users u ON u.id = a.user_id
       WHERE a.workshop_id = $1
       ORDER BY a.created_at DESC
       LIMIT 50`,
      [workshopId]
    );

    const items = rows.map((r) => ({
      id: r.id,
      action: r.action,
      type: r.entity_type,
      department: r.department_code || 'DEP-MEC',
      user: r.actor_name || 'System User',
      time: r.created_at,
      details: r.details,
      before: r.before_state,
      after: r.details,
      diff: r.metadata?.diff || null,
    }));

    res.json({ total: items.length, items });
  } catch (err) {
    next(err);
  }
});

// GET /api/activity/audit-trail (Comprehensive Immutable Audit Trail)
router.get('/audit-trail', requireAuditAccess, async (req, res, next) => {
  try {
    const workshopId = req.workshopId || DEFAULT_WORKSHOP_ID;
    const { department, action, startDate, endDate, limit = 50, offset = 0 } = req.query;

    const conditions = ['a.workshop_id = $1'];
    const params = [workshopId];

    if (department) {
      params.push(department);
      conditions.push(`a.department_code = $${params.length}`);
    }

    if (action) {
      params.push(action);
      conditions.push(`a.action = $${params.length}`);
    }

    if (startDate) {
      params.push(startDate);
      conditions.push(`a.created_at >= $${params.length}`);
    }

    if (endDate) {
      params.push(endDate);
      conditions.push(`a.created_at <= $${params.length}`);
    }

    const whereClause = conditions.join(' AND ');

    // Total count
    const { rows: countRows } = await query(
      `SELECT COUNT(*) as count FROM audit_log a WHERE ${whereClause}`,
      params
    );
    const total = parseInt(countRows[0]?.count || 0, 10);

    // Paginated rows
    params.push(parseInt(limit, 10) || 50);
    params.push(parseInt(offset, 10) || 0);

    const { rows } = await query(
      `SELECT 
        a.id,
        a.action,
        a.entity_type,
        a.entity_id,
        a.department_code,
        a.before_state,
        a.after_state,
        a.metadata,
        a.ip_address,
        a.created_at,
        u.full_name as actor_name,
        u.email as actor_email
       FROM audit_log a
       LEFT JOIN users u ON u.id = a.user_id
       WHERE ${whereClause}
       ORDER BY a.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    res.json({
      total,
      limit: parseInt(limit, 10) || 50,
      offset: parseInt(offset, 10) || 0,
      items: rows.map((r) => ({
        id: r.id,
        action: r.action,
        entityType: r.entity_type,
        entityId: r.entity_id,
        departmentCode: r.department_code || 'DEP-MEC',
        actor: {
          name: r.actor_name || 'System User',
          email: r.actor_email || '',
        },
        ipAddress: r.ip_address,
        createdAt: r.created_at,
        beforeState: r.before_state,
        afterState: r.after_state,
        diff: r.metadata?.diff || null,
        metadata: r.metadata,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// NOTE: Strictly no UPDATE, PATCH, or DELETE routes exist on audit_log.
// Immutability is enforced at the route level AND by PostgreSQL trigger trg_audit_log_immutable.

export default router;
