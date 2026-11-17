-- Migration 011: Normalized Role-Based Access Control (RBAC) with 7-Action Matrix
-- Direction: UP
-- Rollback: see 011_normalized_rbac.down.sql

CREATE TABLE IF NOT EXISTS roles (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id    UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  name             TEXT NOT NULL,
  code             TEXT NOT NULL,
  department_code  TEXT,
  description      TEXT,
  is_system        BOOLEAN NOT NULL DEFAULT FALSE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT roles_dealership_code UNIQUE (dealership_id, code)
);

CREATE INDEX IF NOT EXISTS idx_roles_dealership ON roles (dealership_id);
CREATE INDEX IF NOT EXISTS idx_roles_code ON roles (code);

CREATE TABLE IF NOT EXISTS role_permissions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id      UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  resource     TEXT NOT NULL,
  can_view     BOOLEAN NOT NULL DEFAULT FALSE,
  can_create   BOOLEAN NOT NULL DEFAULT FALSE,
  can_edit     BOOLEAN NOT NULL DEFAULT FALSE,
  can_approve  BOOLEAN NOT NULL DEFAULT FALSE,
  can_export   BOOLEAN NOT NULL DEFAULT FALSE,
  can_reverse  BOOLEAN NOT NULL DEFAULT FALSE,
  can_delete   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT role_permissions_unique UNIQUE (role_id, resource)
);

CREATE INDEX IF NOT EXISTS idx_role_permissions_role ON role_permissions (role_id);
CREATE INDEX IF NOT EXISTS idx_role_permissions_res ON role_permissions (resource);

-- Alter workshop_memberships to link normalized roles and departments
ALTER TABLE workshop_memberships
  DROP CONSTRAINT IF EXISTS workshop_memberships_role_valid,
  ADD COLUMN IF NOT EXISTS role_id UUID REFERENCES roles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS department_code TEXT DEFAULT 'DEP-MEC';

-- Seed default standard roles for default dealership
INSERT INTO roles (id, dealership_id, name, code, department_code, description, is_system)
VALUES
  ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000000001', 'Managing Director', 'director', 'DEP-ACC', 'Full administrative authority across all modules and departments', TRUE),
  ('00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-000000000001', 'Service Advisor', 'service_advisor', 'DEP-MEC', 'Mechanical service reception, job card creation, and customer estimates', TRUE),
  ('00000000-0000-0000-0000-000000000103', '00000000-0000-0000-0000-000000000001', 'Technician', 'technician', 'DEP-MEC', 'Mechanical floor execution and task completion', TRUE),
  ('00000000-0000-0000-0000-000000000104', '00000000-0000-0000-0000-000000000001', 'Parts Storekeeper', 'storekeeper', 'DEP-PRT', 'Inventory replenishment, issuing, and stock counts', TRUE),
  ('00000000-0000-0000-0000-000000000105', '00000000-0000-0000-0000-000000000001', 'Cashier', 'cashier', 'DEP-ACC', 'Payment collection, receipt issuance, and cashier reconciliation', TRUE),
  ('00000000-0000-0000-0000-000000000106', '00000000-0000-0000-0000-000000000001', 'Accounts Manager', 'accounts_manager', 'DEP-ACC', 'Financial approvals, ledger oversight, and tax invoicing', TRUE),
  ('00000000-0000-0000-0000-000000000107', '00000000-0000-0000-0000-000000000001', 'Salesperson', 'salesperson', 'DEP-SLS', 'Vehicle sales orders, customer leads, and vehicle delivery', TRUE)
ON CONFLICT (dealership_id, code) DO NOTHING;

-- Seed Director permissions (full 7 actions across all resources)
INSERT INTO role_permissions (role_id, resource, can_view, can_create, can_edit, can_approve, can_export, can_reverse, can_delete)
SELECT '00000000-0000-0000-0000-000000000101', res, TRUE, TRUE, TRUE, TRUE, TRUE, TRUE, TRUE
FROM unnest(ARRAY['work_orders', 'bookings', 'customers', 'vehicles', 'invoices', 'payments', 'inventory', 'expenses', 'reports', 'organization', 'users', 'approvals', 'documents']) AS res
ON CONFLICT (role_id, resource) DO NOTHING;

-- Seed Service Advisor permissions
INSERT INTO role_permissions (role_id, resource, can_view, can_create, can_edit, can_approve, can_export, can_reverse, can_delete)
VALUES
  ('00000000-0000-0000-0000-000000000102', 'work_orders', TRUE, TRUE, TRUE, FALSE, FALSE, FALSE, FALSE),
  ('00000000-0000-0000-0000-000000000102', 'bookings',    TRUE, TRUE, TRUE, FALSE, FALSE, FALSE, FALSE),
  ('00000000-0000-0000-0000-000000000102', 'customers',   TRUE, TRUE, TRUE, FALSE, FALSE, FALSE, FALSE),
  ('00000000-0000-0000-0000-000000000102', 'vehicles',    TRUE, TRUE, TRUE, FALSE, FALSE, FALSE, FALSE),
  ('00000000-0000-0000-0000-000000000102', 'invoices',    TRUE, TRUE, FALSE, FALSE, FALSE, FALSE, FALSE),
  ('00000000-0000-0000-0000-000000000102', 'inventory',   TRUE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE)
ON CONFLICT (role_id, resource) DO NOTHING;

-- Seed Technician permissions (Execution only)
INSERT INTO role_permissions (role_id, resource, can_view, can_create, can_edit, can_approve, can_export, can_reverse, can_delete)
VALUES
  ('00000000-0000-0000-0000-000000000103', 'work_orders', TRUE, FALSE, TRUE, FALSE, FALSE, FALSE, FALSE),
  ('00000000-0000-0000-0000-000000000103', 'bookings',    TRUE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE),
  ('00000000-0000-0000-0000-000000000103', 'vehicles',    TRUE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE),
  ('00000000-0000-0000-0000-000000000103', 'inventory',   TRUE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE)
ON CONFLICT (role_id, resource) DO NOTHING;

-- Seed Cashier permissions
INSERT INTO role_permissions (role_id, resource, can_view, can_create, can_edit, can_approve, can_export, can_reverse, can_delete)
VALUES
  ('00000000-0000-0000-0000-000000000105', 'invoices',    TRUE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE),
  ('00000000-0000-0000-0000-000000000105', 'payments',    TRUE, TRUE, FALSE, FALSE, FALSE, FALSE, FALSE),
  ('00000000-0000-0000-0000-000000000105', 'customers',   TRUE, FALSE, FALSE, FALSE, FALSE, FALSE, FALSE)
ON CONFLICT (role_id, resource) DO NOTHING;

-- Link seeded owner to Director role
UPDATE workshop_memberships 
SET role_id = '00000000-0000-0000-0000-000000000101', role = 'owner' 
WHERE user_id = '00000000-0000-0000-0000-000000000010';

-- Link seeded technicians to Technician role
UPDATE workshop_memberships 
SET role_id = '00000000-0000-0000-0000-000000000103', role = 'technician' 
WHERE user_id IN (
  '00000000-0000-0000-0000-000000000011',
  '00000000-0000-0000-0000-000000000012',
  '00000000-0000-0000-0000-000000000013'
);

