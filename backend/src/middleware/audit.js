import { query } from '../shared/db.js';

export function calculateDiff(before = {}, after = {}) {
  const diff = { added: {}, changed: {}, removed: {} };
  const beforeObj = before || {};
  const afterObj = after || {};
  const allKeys = new Set([...Object.keys(beforeObj), ...Object.keys(afterObj)]);

  for (const key of allKeys) {
    if (!(key in beforeObj)) {
      diff.added[key] = afterObj[key];
    } else if (!(key in afterObj)) {
      diff.removed[key] = beforeObj[key];
    } else if (JSON.stringify(beforeObj[key]) !== JSON.stringify(afterObj[key])) {
      diff.changed[key] = { from: beforeObj[key], to: afterObj[key] };
    }
  }
  return diff;
}

async function logAuditObject({
  workshopId = '00000000-0000-0000-0000-000000000001',
  dealershipId = null,
  departmentCode = 'DEP-MEC',
  actorId = null,
  userId = null,
  action,
  entityType = null,
  entity = null,
  entityId = null,
  beforeState = null,
  afterState = null,
  metadata = {},
  ipAddress = null,
  client = null,
}) {
  try {
    const isUuid = entityId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(entityId);
    const resolvedDealership = dealershipId || workshopId;
    const resolvedActorId = actorId || userId || null;
    const resolvedEntityType = entityType || entity || 'system';

    const diff = beforeState && afterState ? calculateDiff(beforeState, afterState) : null;
    const finalMetadata = { ...(metadata || {}), ...(diff ? { diff } : {}) };

    await (client ? client.query.bind(client) : query)(
      `INSERT INTO audit_log (
         workshop_id, dealership_id, department_code, user_id, 
         action, entity_type, entity_id, before_state, after_state, metadata, ip_address
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        workshopId,
        resolvedDealership,
        departmentCode,
        resolvedActorId,
        action,
        resolvedEntityType,
        isUuid ? entityId : null,
        beforeState ? JSON.stringify(beforeState) : null,
        afterState ? JSON.stringify(afterState) : null,
        JSON.stringify(finalMetadata),
        ipAddress,
      ]
    );
  } catch (err) {
    if (client) throw err;
    console.error('[AUDIT] Failed to write audit log:', err.message);
  }
}

export async function logAudit(arg1, actorId, action, entityType, entityId = null, details = null) {
  if (typeof arg1 === 'object' && arg1 !== null && !actorId) {
    return logAuditObject(arg1);
  }
  return logAuditObject({
    workshopId: arg1,
    actorId,
    action,
    entityType,
    entityId,
    afterState: details,
  });
}
