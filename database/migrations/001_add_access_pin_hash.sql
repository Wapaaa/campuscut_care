USE campuscut_care;

SET @has_pin_hash := (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'users'
    AND column_name = 'access_pin_hash'
);

SET @pin_sql := IF(
  @has_pin_hash = 0,
  'ALTER TABLE users ADD COLUMN access_pin_hash VARCHAR(255) NULL AFTER role',
  'SELECT ''access_pin_hash sudah tersedia'' AS migration_status'
);

PREPARE pin_stmt FROM @pin_sql;
EXECUTE pin_stmt;
DEALLOCATE PREPARE pin_stmt;
