import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { checkConnection, closePool, query } from '../src/shared/db.js';
import { runUp } from '../src/db/migrate.js';
import { logAudit, calculateDiff } from '../src/middleware/audit.js';
import { DEFAULT_WORKSHOP_ID, DEFAULT_USER_ID } from '../src/middleware/auth.js';

describe('PitPerks PostgreSQL Immutable Audit Trail & Diff Tests', () => {
  let createdAuditId = null;

  before(async () => {
    await checkConnection();
    await runUp();

    // 1. Insert a test audit record
    const beforeState = { status: 'booked', estimatedCost: 5000 };
    const afterState = { status: 'in_progress', estimatedCost: 6500, technician: 'Ali Raza' };

    await logAudit({
      workshopId: DEFAULT_WORKSHOP_ID,
      dealershipId: DEFAULT_WORKSHOP_ID,
      departmentCode: 'DEP-MEC',
      actorId: DEFAULT_USER_ID,
      action: 'TEST_AUDIT_ENTRY',
      entityType: 'work_orders',
      entityId: '00000000-0000-0000-0000-000000000060',
      beforeState,
      afterState,
    });

    const { rows } = await query(
      "SELECT id FROM audit_log WHERE action = 'TEST_AUDIT_ENTRY' ORDER BY created_at DESC LIMIT 1"
    );
    createdAuditId = rows[0]?.id;
  });

  after(async () => {
    await closePool();
  });

  test('1. Shallow diff calculation correctly detects added, removed, and changed keys', () => {
    const before = { name: 'Old Name', price: 100, active: true };
    const after = { name: 'New Name', price: 100, category: 'Service' };
    const diff = calculateDiff(before, after);

    assert.deepEqual(diff.added, { category: 'Service' });
    assert.deepEqual(diff.removed, { active: true });
    assert.deepEqual(diff.changed, { name: { from: 'Old Name', to: 'New Name' } });
  });

  test('2. PostgreSQL trigger strictly prevents UPDATE on audit_log table', async () => {
    assert.ok(createdAuditId, 'Created audit record must exist');

    await assert.rejects(
      async () => {
        await query(
          "UPDATE audit_log SET action = 'tampered' WHERE id = $1",
          [createdAuditId]
        );
      },
      (err) => {
        assert.match(err.message, /Financial Compliance Error: Audit log records are immutable and cannot be updated or deleted/);
        return true;
      }
    );
  });

  test('3. PostgreSQL trigger strictly prevents DELETE on audit_log table', async () => {
    assert.ok(createdAuditId, 'Created audit record must exist');

    await assert.rejects(
      async () => {
        await query(
          "DELETE FROM audit_log WHERE id = $1",
          [createdAuditId]
        );
      },
      (err) => {
        assert.match(err.message, /Financial Compliance Error: Audit log records are immutable and cannot be updated or deleted/);
        return true;
      }
    );
  });
});

