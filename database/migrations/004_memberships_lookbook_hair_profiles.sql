USE campuscut_care;

CREATE TABLE IF NOT EXISTS customer_memberships (
  membership_id INT NOT NULL AUTO_INCREMENT,
  customer_id INT NOT NULL,
  package_code VARCHAR(24) NOT NULL,
  package_name VARCHAR(80) NOT NULL,
  package_price INT NOT NULL,
  quota_total TINYINT UNSIGNED NOT NULL,
  quota_remaining TINYINT UNSIGNED NOT NULL,
  status ENUM('PENDING', 'ACTIVE', 'EXPIRED') NOT NULL DEFAULT 'PENDING',
  requested_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  activated_at DATETIME NULL,
  expires_at DATETIME NULL,
  activated_by_stylist_id INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (membership_id),
  KEY idx_customer_memberships_customer_status (customer_id, status, expires_at),
  KEY idx_customer_memberships_status_requested (status, requested_at),
  CONSTRAINT fk_customer_memberships_customer
    FOREIGN KEY (customer_id) REFERENCES users (user_id),
  CONSTRAINT fk_customer_memberships_activator
    FOREIGN KEY (activated_by_stylist_id) REFERENCES users (user_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS membership_redemptions (
  redemption_id INT NOT NULL AUTO_INCREMENT,
  membership_id INT NOT NULL,
  booking_session_id INT NOT NULL,
  quota_amount TINYINT UNSIGNED NOT NULL DEFAULT 1,
  status ENUM('REDEEMED', 'RESTORED') NOT NULL DEFAULT 'REDEEMED',
  redeemed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  restored_at DATETIME NULL,
  PRIMARY KEY (redemption_id),
  UNIQUE KEY uq_membership_redemptions_booking (booking_session_id),
  KEY idx_membership_redemptions_membership_status (membership_id, status),
  CONSTRAINT fk_membership_redemptions_membership
    FOREIGN KEY (membership_id) REFERENCES customer_memberships (membership_id),
  CONSTRAINT fk_membership_redemptions_booking
    FOREIGN KEY (booking_session_id) REFERENCES booking_sessions (session_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS customer_hair_profiles (
  customer_id INT NOT NULL,
  preferred_style VARCHAR(80) NULL,
  preference_notes VARCHAR(500) NOT NULL,
  last_order_session_id INT NULL,
  updated_by_stylist_id INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (customer_id),
  KEY idx_customer_hair_profiles_last_order (last_order_session_id),
  CONSTRAINT fk_customer_hair_profiles_customer
    FOREIGN KEY (customer_id) REFERENCES users (user_id),
  CONSTRAINT fk_customer_hair_profiles_last_order
    FOREIGN KEY (last_order_session_id) REFERENCES booking_sessions (session_id),
  CONSTRAINT fk_customer_hair_profiles_stylist
    FOREIGN KEY (updated_by_stylist_id) REFERENCES users (user_id)
) ENGINE=InnoDB;

SET @has_hair_style_code := (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'booking_sessions'
    AND column_name = 'hair_style_code'
);
SET @hair_style_code_sql := IF(
  @has_hair_style_code = 0,
  'ALTER TABLE booking_sessions ADD COLUMN hair_style_code VARCHAR(40) NULL',
  'SELECT ''hair_style_code sudah tersedia'' AS migration_status'
);
PREPARE hair_style_code_stmt FROM @hair_style_code_sql;
EXECUTE hair_style_code_stmt;
DEALLOCATE PREPARE hair_style_code_stmt;

SET @has_base_price := (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'booking_sessions'
    AND column_name = 'base_price'
);
SET @base_price_sql := IF(
  @has_base_price = 0,
  'ALTER TABLE booking_sessions ADD COLUMN base_price INT NULL',
  'SELECT ''base_price sudah tersedia'' AS migration_status'
);
PREPARE base_price_stmt FROM @base_price_sql;
EXECUTE base_price_stmt;
DEALLOCATE PREPARE base_price_stmt;

SET @has_delivery_fee := (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'booking_sessions'
    AND column_name = 'delivery_fee'
);
SET @delivery_fee_sql := IF(
  @has_delivery_fee = 0,
  'ALTER TABLE booking_sessions ADD COLUMN delivery_fee INT NULL',
  'SELECT ''delivery_fee sudah tersedia'' AS migration_status'
);
PREPARE delivery_fee_stmt FROM @delivery_fee_sql;
EXECUTE delivery_fee_stmt;
DEALLOCATE PREPARE delivery_fee_stmt;

SET @has_membership_discount := (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'booking_sessions'
    AND column_name = 'membership_discount'
);
SET @membership_discount_sql := IF(
  @has_membership_discount = 0,
  'ALTER TABLE booking_sessions ADD COLUMN membership_discount INT NOT NULL DEFAULT 0',
  'SELECT ''membership_discount sudah tersedia'' AS migration_status'
);
PREPARE membership_discount_stmt FROM @membership_discount_sql;
EXECUTE membership_discount_stmt;
DEALLOCATE PREPARE membership_discount_stmt;

SET @has_membership_id := (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'booking_sessions'
    AND column_name = 'membership_id'
);
SET @membership_id_sql := IF(
  @has_membership_id = 0,
  'ALTER TABLE booking_sessions ADD COLUMN membership_id INT NULL',
  'SELECT ''membership_id sudah tersedia'' AS migration_status'
);
PREPARE membership_id_stmt FROM @membership_id_sql;
EXECUTE membership_id_stmt;
DEALLOCATE PREPARE membership_id_stmt;

SET @has_membership_index := (
  SELECT COUNT(*)
  FROM information_schema.statistics
  WHERE table_schema = DATABASE()
    AND table_name = 'booking_sessions'
    AND index_name = 'idx_booking_membership'
);
SET @membership_index_sql := IF(
  @has_membership_index = 0,
  'ALTER TABLE booking_sessions ADD INDEX idx_booking_membership (membership_id)',
  'SELECT ''idx_booking_membership sudah tersedia'' AS migration_status'
);
PREPARE membership_index_stmt FROM @membership_index_sql;
EXECUTE membership_index_stmt;
DEALLOCATE PREPARE membership_index_stmt;

SET @has_membership_fk := (
  SELECT COUNT(*)
  FROM information_schema.table_constraints
  WHERE constraint_schema = DATABASE()
    AND table_name = 'booking_sessions'
    AND constraint_name = 'fk_booking_sessions_membership'
    AND constraint_type = 'FOREIGN KEY'
);
SET @membership_fk_sql := IF(
  @has_membership_fk = 0,
  'ALTER TABLE booking_sessions ADD CONSTRAINT fk_booking_sessions_membership FOREIGN KEY (membership_id) REFERENCES customer_memberships (membership_id)',
  'SELECT ''fk_booking_sessions_membership sudah tersedia'' AS migration_status'
);
PREPARE membership_fk_stmt FROM @membership_fk_sql;
EXECUTE membership_fk_stmt;
DEALLOCATE PREPARE membership_fk_stmt;
