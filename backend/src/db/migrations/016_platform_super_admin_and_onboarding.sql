-- Migration 016: Platform Super Admin & Tenant Onboarding
-- Direction: UP

-- Drop legacy role check constraint on workshop_memberships if present
ALTER TABLE workshop_memberships DROP CONSTRAINT IF EXISTS workshop_memberships_role_valid;

-- Add platform administration flag to users table
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_platform_admin BOOLEAN NOT NULL DEFAULT FALSE;
CREATE INDEX IF NOT EXISTS idx_users_platform_admin ON users(is_platform_admin) WHERE is_platform_admin = TRUE;

-- Insert default Platform Super Admin user if not exists
-- Password bcrypt hash for 'DemoPassword123!'
INSERT INTO users (
  id,
  email,
  password_hash,
  full_name,
  is_active,
  is_platform_admin,
  created_at,
  updated_at
) VALUES (
  '00000000-0000-0000-0000-000000000000',
  'superadmin@pitperks.platform',
  '$2b$10$4FrhWR.Ib1lVgdRUCpcma.cyj64jgAiY6J7e.fQiyS0YVHAbR7Ode', -- DemoPassword123!
  'Platform Super Admin',
  TRUE,
  TRUE,
  NOW(),
  NOW()
) ON CONFLICT (email) DO UPDATE SET
  is_platform_admin = TRUE,
  is_active = TRUE;
