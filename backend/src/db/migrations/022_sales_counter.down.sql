DO $$
BEGIN
  IF EXISTS (SELECT FROM parts WHERE barcode IS NOT NULL) THEN
    RAISE EXCEPTION 'Preserve part barcodes before rolling back the sales counter migration';
  END IF;
END;
$$;
ALTER TABLE parts DROP COLUMN barcode;
-- Keep existing role assignments and explicit grants intact.
