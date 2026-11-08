import { query } from '../shared/db.js';

export async function logAudit(workshopId, actorId, action, entityType, entityId = null, details = null) {
  try {
    // Validate UUID format for entityId if provided
    const isUuid = entityId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(entityId);
    await query(
      `INSERT INTO audit_log (workshop_id, user_id, action, entity_type, entity_id, after_state)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [workshopId, actorId, action, entityType, isUuid ? entityId : null, details ? JSON.stringify(details) : null]
    );
  } catch (err) {
    console.error('[AUDIT] Failed to write audit log:', err.message);
  }
}
