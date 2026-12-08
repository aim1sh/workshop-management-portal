DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pos_bank_settlements) THEN
    RAISE EXCEPTION 'Preserve bank settlement history; automatic rollback refused';
  END IF;
END $$;
DROP TABLE pos_bank_settlements;
