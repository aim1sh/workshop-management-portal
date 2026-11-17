-- Migration 013: Immutable Audit Log Trigger & Department Scoping
-- Direction: UP
-- Rollback: see 013_immutable_audit_log.down.sql

ALTER TABLE audit_log
  ADD COLUMN IF NOT EXISTS dealership_id UUID REFERENCES dealerships(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS department_code TEXT DEFAULT 'DEP-MEC',
  ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_audit_log_dealership ON audit_log (dealership_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_dept ON audit_log (department_code);

-- PostgreSQL trigger function enforcing append-only immutability
CREATE OR REPLACE FUNCTION prevent_audit_log_tampering()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Financial Compliance Error: Audit log records are immutable and cannot be updated or deleted.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_log_immutable ON audit_log;

CREATE TRIGGER trg_audit_log_immutable
BEFORE UPDATE OR DELETE ON audit_log
FOR EACH ROW
EXECUTE FUNCTION prevent_audit_log_tampering();

