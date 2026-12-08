USE campuscut_care;

SET @has_activated_by_stylist_id := (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'customer_memberships'
    AND column_name = 'activated_by_stylist_id'
);
SET @activated_by_stylist_id_sql := IF(
  @has_activated_by_stylist_id = 0,
  'ALTER TABLE customer_memberships ADD COLUMN activated_by_stylist_id INT NULL',
  'SELECT ''activated_by_stylist_id sudah tersedia'' AS migration_status'
);
PREPARE activated_by_stylist_id_stmt FROM @activated_by_stylist_id_sql;
EXECUTE activated_by_stylist_id_stmt;
DEALLOCATE PREPARE activated_by_stylist_id_stmt;

SET @has_activated_at := (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'customer_memberships'
    AND column_name = 'activated_at'
);
SET @activated_at_sql := IF(
  @has_activated_at = 0,
  'ALTER TABLE customer_memberships ADD COLUMN activated_at DATETIME NULL',
  'SELECT ''activated_at sudah tersedia'' AS migration_status'
);
PREPARE activated_at_stmt FROM @activated_at_sql;
EXECUTE activated_at_stmt;
DEALLOCATE PREPARE activated_at_stmt;
