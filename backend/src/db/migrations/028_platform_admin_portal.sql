-- Migration 028: Platform Super Admin Portal (Platform Roles, Settings, Backups, Business Type)
-- Direction: UP
-- Rollback: see 028_platform_admin_portal.down.sql

-- 1. Extend dealerships with business_type, country, subscription_plan
ALTER TABLE dealerships
  ADD COLUMN IF NOT EXISTS business_type     TEXT NOT NULL DEFAULT 'workshop',
  ADD COLUMN IF NOT EXISTS country           TEXT NOT NULL DEFAULT 'Pakistan',
  ADD COLUMN IF NOT EXISTS subscription_plan TEXT NOT NULL DEFAULT 'standard';

UPDATE dealerships
SET business_type = '3s_dealership'
WHERE code = 'PP-01' OR id = '00000000-0000-0000-0000-000000000001';

-- 2. Platform-level Administrative Roles (separate from tenant business roles)
CREATE TABLE IF NOT EXISTS platform_roles (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  description TEXT,
  permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_system   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO platform_roles (code, name, description, permissions, is_system)
VALUES
  ('platform_super_admin', 'Platform Super Admin', 'Full platform governance across all businesses, editions, modules, and settings.', '["platform:*"]'::jsonb, TRUE),
  ('platform_operations',  'Platform Operations',  'Manage business onboarding, edition assignments, and tenant support.', '["platform:businesses:read","platform:businesses:write","platform:activity:read"]'::jsonb, TRUE),
  ('platform_billing',     'Platform Billing',     'Manage subscriptions, grace periods, and usage analytics.', '["platform:subscriptions:read","platform:subscriptions:write","platform:usage:read"]'::jsonb, TRUE)
ON CONFLICT (code) DO NOTHING;

-- 3. Global Platform Settings
CREATE TABLE IF NOT EXISTS platform_settings (
  key        TEXT PRIMARY KEY,
  category   TEXT NOT NULL,
  value      JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO platform_settings (key, category, value)
VALUES
  ('general', 'general', '{"platformName":"AutoCare ERP","supportEmail":"support@autocare.local","defaultTimezone":"Asia/Karachi","defaultCurrency":"PKR","defaultLocale":"en-PK"}'::jsonb),
  ('tenant_defaults', 'tenant_defaults', '{"defaultEdition":"workshop","defaultTenantStatus":"active","defaultSubscriptionStatus":"active","defaultGraceDays":7,"defaultRestrictedPolicy":"warn_only"}'::jsonb),
  ('security', 'security', '{"sessionTimeoutMinutes":30,"requireMfaForAdmins":false,"auditRetentionDays":365}'::jsonb),
  ('notifications', 'notifications', '{"subscriptionWarnings":true,"tenantLifecycleAlerts":true,"adminSecurityAlerts":true}'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- 4. Platform Backup & Data Export Records
CREATE TABLE IF NOT EXISTS platform_backups (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  backup_type   TEXT NOT NULL DEFAULT 'metadata_snapshot',
  scope         TEXT NOT NULL DEFAULT 'platform',
  dealership_id UUID REFERENCES dealerships(id) ON DELETE SET NULL,
  status        TEXT NOT NULL DEFAULT 'completed',
  size_bytes    BIGINT DEFAULT 0,
  retention_days INTEGER NOT NULL DEFAULT 30,
  notes         TEXT,
  initiated_by  UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
