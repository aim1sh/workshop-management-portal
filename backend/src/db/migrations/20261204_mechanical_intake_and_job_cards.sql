-- Migration 023: Mechanical Intake and Job Cards Optimization
-- Adds engine_number to vehicles, department_code to work_orders, and performance search indexes

ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS engine_number TEXT;
ALTER TABLE work_orders ADD COLUMN IF NOT EXISTS department_code TEXT DEFAULT 'DEP-MEC';

-- High-performance search indexes for rapid intake
CREATE INDEX IF NOT EXISTS idx_vehicles_registration_search ON vehicles (workshop_id, registration);
CREATE INDEX IF NOT EXISTS idx_vehicles_vin ON vehicles (workshop_id, vin);
CREATE INDEX IF NOT EXISTS idx_vehicles_engine_number ON vehicles (workshop_id, engine_number);
CREATE INDEX IF NOT EXISTS idx_customers_phone_search ON customers (workshop_id, phone);
CREATE INDEX IF NOT EXISTS idx_work_orders_vehicle ON work_orders (vehicle_id, created_at DESC);

-- Ensure job card sequence exists for secondary dealership if already seeded
INSERT INTO document_sequences (dealership_id, department_code, document_type, fiscal_year, last_number, prefix)
SELECT '00000000-0000-0000-0000-000000000002', 'DEP-MEC', 'job_card', 2026, 0, 'AP-MEC'
WHERE EXISTS (SELECT 1 FROM dealerships WHERE id = '00000000-0000-0000-0000-000000000002')
ON CONFLICT (dealership_id, department_code, document_type, fiscal_year) DO NOTHING;
