-- Migration 008: Add permissions array column to workshop_memberships

ALTER TABLE workshop_memberships 
ADD COLUMN IF NOT EXISTS permissions TEXT[] DEFAULT '{"*"}';
