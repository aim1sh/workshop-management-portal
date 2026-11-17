-- Migration 011: Normalized Role-Based Access Control Rollback
-- Direction: DOWN

ALTER TABLE workshop_memberships DROP COLUMN IF EXISTS department_code;
ALTER TABLE workshop_memberships DROP COLUMN IF EXISTS role_id;
DROP TABLE IF EXISTS role_permissions;
DROP TABLE IF EXISTS roles;

