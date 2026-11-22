-- Migration 019: Rollback Parts Master Enhancement, Multi-Store Locations, and Bin Architecture

DROP TABLE IF EXISTS part_location_stocks CASCADE;

ALTER TABLE stock_movements
  DROP COLUMN IF EXISTS location_id,
  DROP COLUMN IF EXISTS dealership_id,
  ALTER COLUMN quantity TYPE INTEGER USING quantity::integer;

DROP TABLE IF EXISTS inventory_locations CASCADE;

ALTER TABLE parts
  DROP COLUMN IF EXISTS costing_method,
  DROP COLUMN IF EXISTS category,
  DROP COLUMN IF EXISTS brand,
  DROP COLUMN IF EXISTS oem_number,
  DROP COLUMN IF EXISTS dealership_id,
  ALTER COLUMN qty_on_hand TYPE INTEGER USING qty_on_hand::integer,
  ALTER COLUMN qty_reserved TYPE INTEGER USING qty_reserved::integer,
  ALTER COLUMN reorder_at TYPE INTEGER USING reorder_at::integer;
