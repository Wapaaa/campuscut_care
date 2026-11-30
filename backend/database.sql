-- CampusCut & Care - MySQL 8 Spatial Database Schema
-- Area Layanan: UBB Balunijuk & Pangkalpinang (SRID 4326 / WGS 84)

CREATE DATABASE IF NOT EXISTS campuscut_care
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE campuscut_care;

-- 1. Tabel Zona Layanan Geospasial (Poligon area UBB Balunijuk & Pangkalpinang)
CREATE TABLE IF NOT EXISTS service_zones (
  id INT AUTO_INCREMENT PRIMARY KEY,
  zone_name VARCHAR(120) NOT NULL,
  area_label VARCHAR(120) NOT NULL,
  boundary POLYGON NOT NULL SRID 4326,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  SPATIAL INDEX idx_service_zones_boundary (boundary)
) ENGINE=InnoDB;

-- 2. Tabel Pop-Up Booth Aktif
CREATE TABLE IF NOT EXISTS booths (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  area_tag VARCHAR(100) NOT NULL,
  address VARCHAR(255) NOT NULL,
  open_hours VARCHAR(80) NOT NULL,
  location POINT NOT NULL SRID 4326,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  SPATIAL INDEX idx_booths_location (location)
) ENGINE=InnoDB;

-- 3. Tabel Pesanan Layanan (Home-Service & Datang ke Booth)
CREATE TABLE IF NOT EXISTS orders (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_code VARCHAR(32) NOT NULL UNIQUE,
  customer_name VARCHAR(100) NOT NULL,
  customer_phone VARCHAR(25) NOT NULL,
  service_mode ENUM('HOME_SERVICE', 'BOOTH') NOT NULL,
  service_type VARCHAR(100) NOT NULL DEFAULT 'Cukur & Grooming Reguler',
  booth_id INT NOT NULL,
  zone_id INT NULL,
  customer_location POINT NULL SRID 4326,
  address_detail VARCHAR(255) NULL,
  notes VARCHAR(300) NULL,
  distance_km DECIMAL(8, 2) NOT NULL DEFAULT 0.00,
  base_price INT NOT NULL DEFAULT 35000,
  delivery_fee INT NOT NULL DEFAULT 0,
  total_price INT NOT NULL DEFAULT 35000,
  status ENUM('PENDING', 'PAID', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_orders_booth FOREIGN KEY (booth_id) REFERENCES booths(id),
  CONSTRAINT fk_orders_zone FOREIGN KEY (zone_id) REFERENCES service_zones(id),
  INDEX idx_orders_status_created (status, created_at DESC)
) ENGINE=InnoDB;

-- Seed Zona Layanan Aktif (Urutan counter-clockwise WGS84 axis-order=long-lat)
INSERT INTO service_zones (zone_name, area_label, boundary, is_active)
SELECT
  'Zona Kampus UBB & Balunijuk',
  'Balunijuk - Merawang',
  ST_GeomFromText(
    'POLYGON((106.0550 -2.1120, 106.1650 -2.1120, 106.1650 -2.0450, 106.0550 -2.0450, 106.0550 -2.1120))',
    4326,
    'axis-order=long-lat'
  ),
  1
WHERE NOT EXISTS (
  SELECT 1 FROM service_zones WHERE zone_name = 'Zona Kampus UBB & Balunijuk'
);

INSERT INTO service_zones (zone_name, area_label, boundary, is_active)
SELECT
  'Zona Kota Pangkalpinang',
  'Taman Merdeka - Pangkalpinang',
  ST_GeomFromText(
    'POLYGON((106.0550 -2.1750, 106.1700 -2.1750, 106.1700 -2.1050, 106.0550 -2.1050, 106.0550 -2.1750))',
    4326,
    'axis-order=long-lat'
  ),
  1
WHERE NOT EXISTS (
  SELECT 1 FROM service_zones WHERE zone_name = 'Zona Kota Pangkalpinang'
);

-- Seed Pop-Up Booth Aktif
INSERT INTO booths (name, area_tag, address, open_hours, location, is_active)
SELECT
  'Booth Utama Kampus UBB Balunijuk',
  'UBB Balunijuk',
  'Area Student Center & Parkir Utama Kampus Terpadu UBB, Balunijuk',
  '09.00 - 20.00 WIB',
  ST_GeomFromText('POINT(106.1042 -2.0865)', 4326, 'axis-order=long-lat'),
  1
WHERE NOT EXISTS (
  SELECT 1 FROM booths WHERE name = 'Booth Utama Kampus UBB Balunijuk'
);

INSERT INTO booths (name, area_tag, address, open_hours, location, is_active)
SELECT
  'Booth Alun-Alun Taman Merdeka Pangkalpinang',
  'Pangkalpinang',
  'Kawasan Alun-Alun Taman Merdeka, Kec. Taman Sari, Kota Pangkalpinang',
  '10.00 - 21.30 WIB',
  ST_GeomFromText('POINT(106.1139 -2.1291)', 4326, 'axis-order=long-lat'),
  1
WHERE NOT EXISTS (
  SELECT 1 FROM booths WHERE name = 'Booth Alun-Alun Taman Merdeka Pangkalpinang'
);
