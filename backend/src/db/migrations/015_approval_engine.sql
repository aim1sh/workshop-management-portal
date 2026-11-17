-- Migration 015: Multi-Department Approval Workflow & Segregation of Duties
-- Direction: UP
-- Rollback: see 015_approval_engine.down.sql

CREATE TABLE IF NOT EXISTS approval_requests (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id       UUID NOT NULL REFERENCES dealerships(id) ON DELETE RESTRICT,
  department_code     VARCHAR(20) NOT NULL,
  approval_category   VARCHAR(50) NOT NULL, -- discount, reversal, cancellation, write_off, credit_limit
  reference_type      VARCHAR(50) NOT NULL, -- estimate, invoice, work_order, receipt, part
  reference_id        UUID NOT NULL,
  requested_by        UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  requested_amount    NUMERIC(12,2) DEFAULT 0,
  details_json        JSONB DEFAULT '{}'::jsonb,
  status              VARCHAR(20) NOT NULL DEFAULT 'pending', -- pending, approved, rejected
  decided_by          UUID REFERENCES users(id) ON DELETE RESTRICT,
  decided_at          TIMESTAMPTZ,
  decision_reason     TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_approval_status CHECK (status IN ('pending', 'approved', 'rejected')),
  -- Segregation of Duties: Hard PostgreSQL Anti-Self-Approval Constraint
  CONSTRAINT chk_anti_self_approval CHECK (decided_by IS NULL OR decided_by <> requested_by)
);

CREATE INDEX IF NOT EXISTS idx_approval_requests_dealership ON approval_requests(dealership_id);
CREATE INDEX IF NOT EXISTS idx_approval_requests_dept ON approval_requests(dealership_id, department_code);
CREATE INDEX IF NOT EXISTS idx_approval_requests_status ON approval_requests(dealership_id, status);
CREATE INDEX IF NOT EXISTS idx_approval_requests_reference ON approval_requests(reference_type, reference_id);
CREATE INDEX IF NOT EXISTS idx_approval_requests_requester ON approval_requests(requested_by);

