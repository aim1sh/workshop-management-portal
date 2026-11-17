-- Migration 012: Concurrency-Safe Document Reference Sequences
-- Direction: UP
-- Rollback: see 012_document_sequences.down.sql

CREATE TABLE IF NOT EXISTS document_sequences (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id    UUID NOT NULL REFERENCES dealerships(id) ON DELETE CASCADE,
  department_code  TEXT NOT NULL,
  document_type    TEXT NOT NULL,
  fiscal_year      INT NOT NULL,
  last_number      INT NOT NULL DEFAULT 0,
  prefix           TEXT NOT NULL,
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT document_sequences_unique UNIQUE (dealership_id, department_code, document_type, fiscal_year)
);

CREATE INDEX IF NOT EXISTS idx_doc_sequences_lookup 
  ON document_sequences (dealership_id, department_code, document_type, fiscal_year);

-- Seed initial 2026 sequences for default dealership
INSERT INTO document_sequences (dealership_id, department_code, document_type, fiscal_year, last_number, prefix)
VALUES
  ('00000000-0000-0000-0000-000000000001', 'DEP-MEC', 'job_card', 2026, 0, 'PP-MEC'),
  ('00000000-0000-0000-0000-000000000001', 'DEP-SLS', 'sales_booking', 2026, 0, 'PP-SLS'),
  ('00000000-0000-0000-0000-000000000001', 'DEP-ACC', 'money_receipt', 2026, 0, 'PP-REC'),
  ('00000000-0000-0000-0000-000000000001', 'DEP-ACC', 'sales_invoice', 2026, 0, 'PP-INV'),
  ('00000000-0000-0000-0000-000000000001', 'DEP-PRT', 'purchase_order', 2026, 0, 'PP-PO'),
  ('00000000-0000-0000-0000-000000000001', 'DEP-MEC', 'gate_pass', 2026, 0, 'PP-GP')
ON CONFLICT (dealership_id, department_code, document_type, fiscal_year) DO NOTHING;

