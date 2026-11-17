-- Migration 014: Customer Documents and Encrypted KYC
-- Direction: UP
-- Rollback: see 014_customer_documents.down.sql

-- Add encrypted and masked CNIC, and salesperson assignment to customers
ALTER TABLE customers
  ADD COLUMN IF NOT EXISTS dealership_id UUID REFERENCES dealerships(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS salesperson_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cnic_encrypted TEXT,
  ADD COLUMN IF NOT EXISTS cnic_masked TEXT;

-- Backfill dealership_id from default dealership for existing records
UPDATE customers
SET dealership_id = '00000000-0000-0000-0000-000000000001'
WHERE dealership_id IS NULL;

-- Customer Document Vault table
CREATE TABLE IF NOT EXISTS customer_documents (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealership_id    UUID NOT NULL REFERENCES dealerships(id) ON DELETE RESTRICT,
  customer_id      UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  document_type    VARCHAR(50) NOT NULL, -- cnic_front, cnic_back, booking_order, driving_license, other
  file_name        VARCHAR(255) NOT NULL,
  storage_path     VARCHAR(500) NOT NULL,
  mime_type        VARCHAR(100) NOT NULL,
  file_size_bytes  BIGINT NOT NULL,
  uploaded_by      UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  uploaded_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_document_type CHECK (
    document_type IN ('cnic_front', 'cnic_back', 'booking_order', 'driving_license', 'payment_receipt', 'other')
  ),
  CONSTRAINT chk_mime_type CHECK (
    mime_type IN ('application/pdf', 'image/png', 'image/jpeg', 'image/jpg')
  ),
  CONSTRAINT chk_file_size CHECK (file_size_bytes > 0 AND file_size_bytes <= 10485760) -- Max 10MB
);

CREATE INDEX IF NOT EXISTS idx_customer_documents_customer ON customer_documents(customer_id);
CREATE INDEX IF NOT EXISTS idx_customer_documents_dealership ON customer_documents(dealership_id);
CREATE INDEX IF NOT EXISTS idx_customer_documents_uploaded_by ON customer_documents(uploaded_by);

