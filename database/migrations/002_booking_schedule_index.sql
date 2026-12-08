USE campuscut_care;

SET @has_schedule_flag := (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'booking_sessions'
    AND column_name = 'is_scheduled'
);

SET @schedule_flag_sql := IF(
  @has_schedule_flag = 0,
  'ALTER TABLE booking_sessions ADD COLUMN is_scheduled TINYINT(1) NOT NULL DEFAULT 0 AFTER scheduled_time',
  'SELECT ''is_scheduled sudah tersedia'' AS migration_status'
);

PREPARE schedule_flag_stmt FROM @schedule_flag_sql;
EXECUTE schedule_flag_stmt;
DEALLOCATE PREPARE schedule_flag_stmt;

SET @has_service_type := (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'booking_sessions'
    AND column_name = 'service_type'
);

SET @service_type_sql := IF(
  @has_service_type = 0,
  'ALTER TABLE booking_sessions ADD COLUMN service_type VARCHAR(100) NOT NULL DEFAULT ''Cukur & Grooming Reguler'' AFTER is_scheduled',
  'SELECT ''service_type sudah tersedia'' AS migration_status'
);

PREPARE service_type_stmt FROM @service_type_sql;
EXECUTE service_type_stmt;
DEALLOCATE PREPARE service_type_stmt;

SET @has_schedule_index := (
  SELECT COUNT(*)
  FROM information_schema.statistics
  WHERE table_schema = DATABASE()
    AND table_name = 'booking_sessions'
    AND index_name = 'idx_booking_stylist_status_scheduled'
);

SET @schedule_index_sql := IF(
  @has_schedule_index = 0,
  'ALTER TABLE booking_sessions ADD INDEX idx_booking_stylist_status_scheduled (stylist_id, is_scheduled, payment_status, scheduled_time)',
  'SELECT ''idx_booking_stylist_status_scheduled sudah tersedia'' AS migration_status'
);

PREPARE schedule_index_stmt FROM @schedule_index_sql;
EXECUTE schedule_index_stmt;
DEALLOCATE PREPARE schedule_index_stmt;
