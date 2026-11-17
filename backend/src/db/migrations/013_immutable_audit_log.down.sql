-- Migration 013: Immutable Audit Log Trigger Rollback
-- Direction: DOWN

DROP TRIGGER IF EXISTS trg_audit_log_immutable ON audit_log;
DROP FUNCTION IF EXISTS prevent_audit_log_tampering();

ALTER TABLE audit_log
  DROP COLUMN IF EXISTS metadata,
  DROP COLUMN IF EXISTS department_code,
  DROP COLUMN IF EXISTS dealership_id;

