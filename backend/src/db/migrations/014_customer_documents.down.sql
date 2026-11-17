-- Migration 014 Rollback: Customer Documents and Encrypted KYC

DROP TABLE IF EXISTS customer_documents;

ALTER TABLE customers
  DROP COLUMN IF EXISTS cnic_masked,
  DROP COLUMN IF EXISTS cnic_encrypted,
  DROP COLUMN IF EXISTS salesperson_id,
  DROP COLUMN IF EXISTS dealership_id;

