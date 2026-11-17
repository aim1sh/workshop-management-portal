-- Migration 010: Dealerships and Departments Hierarchy Rollback
-- Direction: DOWN

DROP TABLE IF EXISTS departments;
ALTER TABLE workshops DROP COLUMN IF EXISTS dealership_id;
DROP TABLE IF EXISTS dealerships;

