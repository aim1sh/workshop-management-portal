-- Migration 023: Rollback Phase 1 Tenant Lifecycle, Product Editions & Module Overrides
-- Direction: DOWN

DROP INDEX IF EXISTS idx_audit_log_platform_actions;
DROP INDEX IF EXISTS idx_dealerships_edition;
DROP INDEX IF EXISTS idx_dealerships_sub_status;
DROP INDEX IF EXISTS idx_dealerships_status;

ALTER TABLE dealerships
  DROP CONSTRAINT IF EXISTS dealerships_grace_days_nonneg,
  DROP CONSTRAINT IF EXISTS dealerships_restricted_policy_valid,
  DROP CONSTRAINT IF EXISTS dealerships_subscription_status_valid,
  DROP CONSTRAINT IF EXISTS dealerships_status_valid;

ALTER TABLE dealerships
  DROP COLUMN IF EXISTS config_notes,
  DROP COLUMN IF EXISTS archived_at,
  DROP COLUMN IF EXISTS suspension_reason,
  DROP COLUMN IF EXISTS suspended_by,
  DROP COLUMN IF EXISTS suspended_at,
  DROP COLUMN IF EXISTS subscription_ends_at,
  DROP COLUMN IF EXISTS trial_ends_at,
  DROP COLUMN IF EXISTS user_limit_override,
  DROP COLUMN IF EXISTS restricted_access_policy,
  DROP COLUMN IF EXISTS grace_extended_until,
  DROP COLUMN IF EXISTS past_due_since,
  DROP COLUMN IF EXISTS grace_period_days,
  DROP COLUMN IF EXISTS subscription_status,
  DROP COLUMN IF EXISTS status,
  DROP COLUMN IF EXISTS edition_id;

DROP TABLE IF EXISTS tenant_module_overrides;
DROP TABLE IF EXISTS edition_modules;
DROP TABLE IF EXISTS platform_modules;
DROP TABLE IF EXISTS product_editions;
