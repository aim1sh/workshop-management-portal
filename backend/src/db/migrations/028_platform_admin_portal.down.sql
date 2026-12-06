-- Migration 028: Rollback Platform Super Admin Portal tables
-- Direction: DOWN

DROP TABLE IF EXISTS platform_backups;
DROP TABLE IF EXISTS platform_settings;
DROP TABLE IF EXISTS platform_roles;

ALTER TABLE dealerships
  DROP COLUMN IF EXISTS subscription_plan,
  DROP COLUMN IF EXISTS country,
  DROP COLUMN IF EXISTS business_type;
