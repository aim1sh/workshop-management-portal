-- Migration 016: Platform Super Admin & Tenant Onboarding
-- Direction: DOWN

DELETE FROM users WHERE email = 'superadmin@pitperks.platform';
DROP INDEX IF EXISTS idx_users_platform_admin;
ALTER TABLE users DROP COLUMN IF EXISTS is_platform_admin;

