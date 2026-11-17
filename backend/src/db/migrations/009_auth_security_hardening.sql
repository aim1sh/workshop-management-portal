-- Migration 009: Auth Security Hardening (failed attempts, account lockout, last login)
-- Direction: UP
-- Rollback: see 009_auth_security_hardening.down.sql

ALTER TABLE users 
  ADD COLUMN IF NOT EXISTS failed_login_attempts INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_users_locked_until ON users (locked_until) WHERE locked_until IS NOT NULL;

