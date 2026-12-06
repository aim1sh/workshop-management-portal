-- Migration 023 Rollback: Mechanical Intake and Job Cards Optimization

DROP INDEX IF EXISTS idx_work_orders_vehicle;
DROP INDEX IF EXISTS idx_customers_phone_search;
DROP INDEX IF EXISTS idx_vehicles_engine_number;
DROP INDEX IF EXISTS idx_vehicles_vin;
DROP INDEX IF EXISTS idx_vehicles_registration_search;

ALTER TABLE work_orders DROP COLUMN IF EXISTS department_code;
ALTER TABLE vehicles DROP COLUMN IF EXISTS engine_number;
