-- Migration 001: Identity and access (users, workshops, memberships, sessions)
-- Direction: UP
-- Rollback: see 001_identity_and_access.down.sql

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Users table
CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  full_name     TEXT NOT NULL,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT users_email_unique UNIQUE (email),
  CONSTRAINT users_email_format CHECK (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);

CREATE INDEX idx_users_email ON users (email);

-- Workshops table
CREATE TABLE workshops (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name             TEXT NOT NULL,
  address          TEXT,
  city             TEXT,
  phone            TEXT,
  email            TEXT,
  timezone         TEXT NOT NULL DEFAULT 'Asia/Karachi',
  currency_code    TEXT NOT NULL DEFAULT 'PKR',
  operating_hours  TEXT,
  is_active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT workshops_name_notempty CHECK (char_length(name) > 0)
);

-- Workshop memberships (users belong to workshops with a role)
CREATE TABLE workshop_memberships (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workshop_id UUID NOT NULL REFERENCES workshops(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role        TEXT NOT NULL DEFAULT 'technician',
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  invited_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  joined_at   TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT workshop_memberships_role_valid CHECK (
    role IN ('owner', 'manager', 'service_advisor', 'technician', 'viewer')
  ),
  CONSTRAINT workshop_memberships_unique UNIQUE (workshop_id, user_id)
);

CREATE INDEX idx_memberships_workshop ON workshop_memberships (workshop_id);
CREATE INDEX idx_memberships_user ON workshop_memberships (user_id);

-- Refresh sessions for token rotation
CREATE TABLE refresh_sessions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash   TEXT NOT NULL,
  expires_at   TIMESTAMPTZ NOT NULL,
  revoked_at   TIMESTAMPTZ,
  ip_address   INET,
  user_agent   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT refresh_sessions_token_unique UNIQUE (token_hash)
);

CREATE INDEX idx_refresh_sessions_user ON refresh_sessions (user_id);
CREATE INDEX idx_refresh_sessions_token ON refresh_sessions (token_hash);
