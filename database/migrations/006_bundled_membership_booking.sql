USE campuscut_care;

SET @has_membership_purchase_amount := (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'booking_sessions'
    AND column_name = 'membership_purchase_amount'
);
SET @membership_purchase_amount_sql := IF(
  @has_membership_purchase_amount = 0,
  'ALTER TABLE booking_sessions ADD COLUMN membership_purchase_amount INT NOT NULL DEFAULT 0',
  'SELECT ''membership_purchase_amount sudah tersedia'' AS migration_status'
);
PREPARE membership_purchase_amount_stmt FROM @membership_purchase_amount_sql;
EXECUTE membership_purchase_amount_stmt;
DEALLOCATE PREPARE membership_purchase_amount_stmt;
