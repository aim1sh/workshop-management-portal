-- Migration 027: Phase 5 Insurance Management & Claims
-- Direction: UP
-- Rollback: see 027_insurance_and_custom_roles.down.sql

-- 1. Insurance Companies / Panel Providers
CREATE TABLE IF NOT EXISTS insurance_companies (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id  UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  panel_code     TEXT,
  contact_person TEXT,
  phone          TEXT,
  email          TEXT,
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ic_dealership_name_unique UNIQUE (dealership_id, name)
);

CREATE INDEX IF NOT EXISTS idx_ic_dealership ON insurance_companies (dealership_id);

-- 2. Insurance Claims (Body & Paint / Accident Split Billing)
CREATE TABLE IF NOT EXISTS insurance_claims (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id        UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  claim_number         TEXT NOT NULL,
  insurance_company_id UUID NOT NULL REFERENCES insurance_companies(id) ON DELETE RESTRICT,
  customer_id          UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  vehicle_id           UUID REFERENCES vehicles(id) ON DELETE SET NULL,
  work_order_id        UUID REFERENCES work_orders(id) ON DELETE SET NULL,
  total_estimate       NUMERIC(14, 2) NOT NULL DEFAULT 0,
  insurer_payable      NUMERIC(14, 2) NOT NULL DEFAULT 0,
  customer_deductible  NUMERIC(14, 2) NOT NULL DEFAULT 0,
  status               TEXT NOT NULL DEFAULT 'submitted',
  notes                TEXT,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT icl_claim_unique UNIQUE (dealership_id, claim_number),
  CONSTRAINT icl_status_valid CHECK (status IN ('submitted', 'surveyor_approved', 'in_repair', 'settled', 'rejected'))
);

CREATE INDEX IF NOT EXISTS idx_icl_dealership ON insurance_claims (dealership_id, status);

-- 3. Mark insurance module implemented & register canonical page
UPDATE platform_modules
SET is_implemented = TRUE, updated_at = NOW()
WHERE key = 'insurance';

INSERT INTO platform_pages (key, module_id, route_path, default_label, default_group, icon_name, default_order, required_resource, required_action, is_default_visible)
SELECT 'insurance.claims', id, '/insurance', 'Insurance & Claims', 'OPERATIONS', 'ShieldCheck', 55, 'customers', 'view', TRUE
FROM platform_modules
WHERE key = 'insurance'
ON CONFLICT (key) DO UPDATE SET
  module_id = EXCLUDED.module_id,
  route_path = EXCLUDED.route_path,
  default_label = EXCLUDED.default_label,
  default_group = EXCLUDED.default_group;
