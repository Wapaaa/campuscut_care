package com.example.domain

enum class BackendFileTab(val fileName: String, val languageLabel: String) {
    SCHEMA_SQL("schema.sql", "MySQL 8 Spatial DDL"),
    SERVER_JS("server.js", "Node.js Express API"),
    PACKAGE_JSON("package.json", "NPM Dependencies")
}

object BackendReferenceProvider {

    fun getContent(tab: BackendFileTab): String = when (tab) {
        BackendFileTab.SCHEMA_SQL -> SCHEMA_SQL_CONTENT
        BackendFileTab.SERVER_JS -> SERVER_JS_CONTENT
        BackendFileTab.PACKAGE_JSON -> PACKAGE_JSON_CONTENT
    }

    val fullBundleForShare: String by lazy {
        """
        |# CampusCut & Care - Backend Reference (Node.js + MySQL 8 Spatial)
        |
        |## 1. schema.sql
        |```sql
        |$SCHEMA_SQL_CONTENT
        |```
        |
        |## 2. server.js
        |```javascript
        |$SERVER_JS_CONTENT
        |```
        |
        |## 3. package.json
        |```json
        |$PACKAGE_JSON_CONTENT
        |```
        """.trimMargin()
    }

    private val SCHEMA_SQL_CONTENT = """
-- CampusCut & Care - MySQL 8 Spatial Schema (SRID 4326)
CREATE DATABASE IF NOT EXISTS campuscut_care
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE campuscut_care;

CREATE TABLE IF NOT EXISTS service_zones (
  id INT AUTO_INCREMENT PRIMARY KEY,
  zone_code VARCHAR(32) NOT NULL UNIQUE,
  zone_name VARCHAR(120) NOT NULL,
  zone_polygon POLYGON NOT NULL SRID 4326,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  SPATIAL INDEX idx_service_zone_poly (zone_polygon)
) ENGINE=InnoDB;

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

CREATE TABLE IF NOT EXISTS orders (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  order_code VARCHAR(24) NOT NULL UNIQUE,
  customer_name VARCHAR(100) NOT NULL,
  customer_phone VARCHAR(24) NOT NULL,
  service_mode ENUM('HOME_SERVICE', 'BOOTH_VISIT') NOT NULL,
  booth_id VARCHAR(32) NOT NULL,
  customer_point POINT NOT NULL SRID 4326,
  distance_km DECIMAL(8, 2) NOT NULL DEFAULT 0.00,
  base_price INT NOT NULL,
  delivery_fee INT NOT NULL DEFAULT 0,
  total_price INT NOT NULL,
  status ENUM('PENDING', 'PAID', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  SPATIAL INDEX idx_order_point (customer_point)
) ENGINE=InnoDB;

INSERT INTO popup_booths (id, booth_name, address, operating_hours, active_stylists, latitude, longitude, location)
VALUES
('booth_ubb', 'Booth Utama Kampus UBB Balunijuk', 'Jl. Kampus Terpadu UBB', '09.00 - 21.00 WIB', 3, -2.0865, 106.1042,
  ST_GeomFromText('POINT(106.1042 -2.0865)', 4326, 'axis-order=long-lat')),
('booth_pkp', 'Booth Alun-Alun Taman Merdeka', 'Taman Merdeka Pangkalpinang', '10.00 - 22.00 WIB', 4, -2.1291, 106.1139,
  ST_GeomFromText('POINT(106.1139 -2.1291)', 4326, 'axis-order=long-lat'));
    """.trimIndent()

    private val SERVER_JS_CONTENT = """
const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'campuscut_care'
});

async function evaluateSpatialLocation(lat, lon) {
  const pointWkt = `POINT(${'$'}{Number(lon)} ${'$'}{Number(lat)})`;

  const [zoneRows] = await pool.query(
    `SELECT id, zone_code, zone_name FROM service_zones
     WHERE is_active = 1
       AND ST_Contains(zone_polygon, ST_GeomFromText(?, 4326, 'axis-order=long-lat'))
     LIMIT 1`,
    [pointWkt]
  );
  if (zoneRows.length === 0) return { inZone: false };

  const [boothRows] = await pool.query(
    `SELECT id, booth_name,
       ROUND(ST_Distance_Sphere(location, ST_GeomFromText(?, 4326, 'axis-order=long-lat')) / 1000, 2) AS distance_km
     FROM popup_booths WHERE is_active = 1
     ORDER BY distance_km ASC LIMIT 1`,
    [pointWkt]
  );
  return { inZone: true, nearestBooth: boothRows[0], distanceKm: Number(boothRows[0].distance_km) };
}

app.post('/api/orders/estimate', async (req, res) => {
  const { lat, lon, basePrice = 35000 } = req.body;
  const spatial = await evaluateSpatialLocation(lat, lon);
  if (!spatial.inZone) return res.status(422).json({ inZone: false });
  const deliveryFee = Math.max(2000, Math.round(spatial.distanceKm * 2000));
  res.json({ ...spatial, deliveryFee, totalPrice: basePrice + deliveryFee });
});

app.listen(4000, () => console.log('Spatial API running on :4000'));
    """.trimIndent()

    private val PACKAGE_JSON_CONTENT = """
{
  "name": "campuscut-care-spatial-backend",
  "version": "1.0.0",
  "main": "server.js",
  "scripts": { "start": "node server.js" },
  "dependencies": {
    "cors": "^2.8.5",
    "dotenv": "^16.4.5",
    "express": "^4.19.2",
    "mysql2": "^3.11.0"
  }
}
    """.trimIndent()
}
