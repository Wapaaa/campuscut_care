-- =====================================================================
-- CampusCut & Care - MySQL 8 Spatial Schema (SRID 4326 / WGS 84)
-- Area Layanan: UBB Balunijuk & Kota Pangkalpinang
-- =====================================================================

CREATE DATABASE IF NOT EXISTS campuscut_care
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE campuscut_care;

-- 1. Tabel Zona Layanan Geospasial (POLYGON SRID 4326)
CREATE TABLE IF NOT EXISTS service_zones (
  id INT AUTO_INCREMENT PRIMARY KEY,
  zone_code VARCHAR(32) NOT NULL UNIQUE,
  zone_name VARCHAR(120) NOT NULL,
  zone_polygon POLYGON NOT NULL SRID 4326,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  SPATIAL INDEX idx_service_zone_poly (zone_polygon)
) ENGINE=InnoDB;

-- 2. Tabel Pop-Up Booth Aktif (POINT SRID 4326)
CREATE TABLE IF NOT EXISTS popup_booths (
  id VARCHAR(32) PRIMARY KEY,
  booth_name VARCHAR(120) NOT NULL,
  address VARCHAR(255) NOT NULL,
  operating_hours VARCHAR(64) NOT NULL,
  active_stylists INT NOT NULL DEFAULT 2,
  latitude DECIMAL(10, 7) NOT NULL,
  longitude DECIMAL(10, 7) NOT NULL,
  location POINT NOT NULL SRID 4326,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  SPATIAL INDEX idx_booth_location (location)
) ENGINE=InnoDB;

-- 3. Tabel Katalog Layanan Salon & Barber
CREATE TABLE IF NOT EXISTS services (
  id VARCHAR(32) PRIMARY KEY,
  service_name VARCHAR(120) NOT NULL,
  duration_minutes INT NOT NULL,
  base_price INT NOT NULL
) ENGINE=InnoDB;

-- 4. Tabel Pesanan / Transaksi On-Demand
CREATE TABLE IF NOT EXISTS orders (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  order_code VARCHAR(24) NOT NULL UNIQUE,
  customer_name VARCHAR(100) NOT NULL,
  customer_phone VARCHAR(24) NOT NULL,
  service_id VARCHAR(32) NOT NULL,
  service_mode ENUM('HOME_SERVICE', 'BOOTH_VISIT') NOT NULL,
  booth_id VARCHAR(32) NOT NULL,
  customer_lat DECIMAL(10, 7) NOT NULL,
  customer_lon DECIMAL(10, 7) NOT NULL,
  customer_point POINT NOT NULL SRID 4326,
  address_note VARCHAR(255) DEFAULT NULL,
  distance_km DECIMAL(8, 2) NOT NULL DEFAULT 0.00,
  base_price INT NOT NULL,
  delivery_fee INT NOT NULL DEFAULT 0,
  total_price INT NOT NULL,
  status ENUM('PENDING', 'PAID', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  SPATIAL INDEX idx_order_point (customer_point),
  CONSTRAINT fk_orders_service FOREIGN KEY (service_id) REFERENCES services(id),
  CONSTRAINT fk_orders_booth FOREIGN KEY (booth_id) REFERENCES popup_booths(id)
) ENGINE=InnoDB;

-- =====================================================================
-- Seed Data Zona Layanan (UBB Balunijuk - Pangkalpinang)
-- Catatan: axis-order=long-lat memastikan urutan (longitude latitude)
-- =====================================================================
INSERT INTO service_zones (zone_code, zone_name, zone_polygon, is_active)
VALUES (
  'ZONE_UBB_PKP',
  'Zona UBB Balunijuk & Pangkalpinang',
  ST_GeomFromText(
    'POLYGON((
      106.0880 -2.0670,
      106.1220 -2.0670,
      106.1320 -2.0920,
      106.1410 -2.1160,
      106.1420 -2.1480,
      106.1140 -2.1560,
      106.0850 -2.1460,
      106.0830 -2.1140,
      106.0820 -2.0880,
      106.0880 -2.0670
    ))',
    4326,
    'axis-order=long-lat'
  ),
  1
)
ON DUPLICATE KEY UPDATE zone_name = VALUES(zone_name);

-- Seed Data Pop-Up Booth Aktif
INSERT INTO popup_booths (
  id, booth_name, address, operating_hours, active_stylists, latitude, longitude, location, is_active
) VALUES
(
  'booth_ubb',
  'Booth Utama Kampus UBB Balunijuk',
  'Jl. Kampus Terpadu UBB, Balunijuk, Kec. Merawang, Kab. Bangka',
  '09.00 - 21.00 WIB',
  3,
  -2.0865000,
  106.1042000,
  ST_GeomFromText('POINT(106.1042 -2.0865)', 4326, 'axis-order=long-lat'),
  1
),
(
  'booth_pkp',
  'Booth Alun-Alun Taman Merdeka',
  'Kawasan Alun-Alun Taman Merdeka, Kec. Taman Sari, Kota Pangkalpinang',
  '10.00 - 22.00 WIB',
  4,
  -2.1291000,
  106.1139000,
  ST_GeomFromText('POINT(106.1139 -2.1291)', 4326, 'axis-order=long-lat'),
  1
)
ON DUPLICATE KEY UPDATE booth_name = VALUES(booth_name);

-- Seed Katalog Layanan
INSERT INTO services (id, service_name, duration_minutes, base_price) VALUES
('svc_reguler', 'Campus Cut & Styling', 35, 35000),
('svc_wash_cut', 'Cut + Wash & Massage', 45, 45000),
('svc_beard', 'Beard Trim & Grooming', 25, 25000),
('svc_care', 'Salon Hair Spa & Care', 50, 55000)
ON DUPLICATE KEY UPDATE base_price = VALUES(base_price);
