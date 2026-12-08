const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'campuscut_care',
  waitForConnections: true,
  connectionLimit: 10
});

const RATE_PER_KM = 2000;
const MIN_DELIVERY_FEE = 2000;

/**
 * Helper Spasial MySQL 8:
 * 1) ST_Contains(zone_polygon, point) untuk validasi batas area layanan UBB & Pangkalpinang.
 * 2) ST_Distance_Sphere(booth.location, point) untuk mencari jarak meter terdekat.
 */
async function evaluateSpatialLocation(lat, lon) {
  const pointWkt = `POINT(${Number(lon)} ${Number(lat)})`;

  // Validasi apakah titik kos berada di dalam polygon area layanan aktif
  const [zoneRows] = await pool.query(
    `SELECT id, zone_code, zone_name
     FROM service_zones
     WHERE is_active = 1
       AND ST_Contains(
         zone_polygon,
         ST_GeomFromText(?, 4326, 'axis-order=long-lat')
       )
     LIMIT 1`,
    [pointWkt]
  );

  if (zoneRows.length === 0) {
    return { inZone: false, zone: null, nearestBooth: null, distanceKm: 0 };
  }

  // Hitung jarak ke seluruh Pop-Up Booth aktif dan pilih yang terdekat
  const [boothRows] = await pool.query(
    `SELECT
       id,
       booth_name,
       address,
       operating_hours,
       latitude,
       longitude,
       ROUND(
         ST_Distance_Sphere(
           location,
           ST_GeomFromText(?, 4326, 'axis-order=long-lat')
         ) / 1000,
         2
       ) AS distance_km
     FROM popup_booths
     WHERE is_active = 1
     ORDER BY distance_km ASC
     LIMIT 1`,
    [pointWkt]
  );

  const nearest = boothRows[0] || null;
  const distanceKm = nearest ? Number(nearest.distance_km) : 0;

  return { inZone: true, zone: zoneRows[0], nearestBooth: nearest, distanceKm };
}

// GET /api/booths - Daftar Pop-Up Booth Aktif
app.get('/api/booths', async (_req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, booth_name, address, operating_hours, active_stylists, latitude, longitude FROM popup_booths WHERE is_active = 1'
    );
    res.json({ booths: rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/orders/estimate - Cek validitas zona & estimasi tarif spasial
app.post('/api/orders/estimate', async (req, res) => {
  try {
    const { lat, lon, serviceId = 'svc_reguler', serviceMode = 'HOME_SERVICE' } = req.body;
    const [[service]] = await pool.query('SELECT * FROM services WHERE id = ?', [serviceId]);
    if (!service) return res.status(404).json({ error: 'Layanan tidak ditemukan' });

    if (serviceMode === 'BOOTH_VISIT') {
      return res.json({
        inZone: true,
        distanceKm: 0,
        basePrice: service.base_price,
        deliveryFee: 0,
        totalPrice: service.base_price
      });
    }

    const spatial = await evaluateSpatialLocation(lat, lon);
    if (!spatial.inZone) {
      return res.status(422).json({
        inZone: false,
        message: 'Lokasi di luar jangkauan layanan UBB Balunijuk & Pangkalpinang.'
      });
    }

    const deliveryFee = Math.max(MIN_DELIVERY_FEE, Math.round(spatial.distanceKm * RATE_PER_KM));
    res.json({
      inZone: true,
      zone: spatial.zone,
      nearestBooth: spatial.nearestBooth,
      distanceKm: spatial.distanceKm,
      basePrice: service.base_price,
      deliveryFee,
      totalPrice: service.base_price + deliveryFee
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/orders - Buat pesanan baru dengan validasi MySQL Spatial
app.post('/api/orders', async (req, res) => {
  try {
    const {
      customerName,
      customerPhone,
      serviceId = 'svc_reguler',
      serviceMode = 'HOME_SERVICE',
      boothId = 'booth_ubb',
      lat,
      lon,
      addressNote = ''
    } = req.body;

    const [[service]] = await pool.query('SELECT * FROM services WHERE id = ?', [serviceId]);
    if (!service) return res.status(404).json({ error: 'Layanan tidak ditemukan' });

    let resolvedBoothId = boothId;
    let distanceKm = 0;
    let deliveryFee = 0;
    let resolvedLat = Number(lat);
    let resolvedLon = Number(lon);

    if (serviceMode === 'HOME_SERVICE') {
      const spatial = await evaluateSpatialLocation(resolvedLat, resolvedLon);
      if (!spatial.inZone) {
        return res.status(422).json({
          error: 'Titik lokasi kos berada di luar batas area layanan UBB Balunijuk & Pangkalpinang.'
        });
      }
      resolvedBoothId = spatial.nearestBooth.id;
      distanceKm = spatial.distanceKm;
      deliveryFee = Math.max(MIN_DELIVERY_FEE, Math.round(distanceKm * RATE_PER_KM));
    } else {
      const [[booth]] = await pool.query('SELECT * FROM popup_booths WHERE id = ?', [boothId]);
      if (!booth) return res.status(404).json({ error: 'Booth tidak ditemukan' });
      resolvedLat = Number(booth.latitude);
      resolvedLon = Number(booth.longitude);
    }

    const totalPrice = service.base_price + deliveryFee;
    const orderCode = `CC-${Date.now().toString().slice(-4)}`;
    const pointWkt = `POINT(${resolvedLon} ${resolvedLat})`;

    const [result] = await pool.query(
      `INSERT INTO orders (
        order_code, customer_name, customer_phone, service_id, service_mode, booth_id,
        customer_lat, customer_lon, customer_point, address_note,
        distance_km, base_price, delivery_fee, total_price, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ST_GeomFromText(?, 4326, 'axis-order=long-lat'), ?, ?, ?, ?, ?, 'PENDING')`,
      [
        orderCode, customerName, customerPhone, service.id, serviceMode, resolvedBoothId,
        resolvedLat, resolvedLon, pointWkt, addressNote,
        distanceKm, service.base_price, deliveryFee, totalPrice
      ]
    );

    res.status(201).json({
      id: result.insertId,
      orderCode,
      boothId: resolvedBoothId,
      distanceKm,
      basePrice: service.base_price,
      deliveryFee,
      totalPrice,
      status: 'PENDING'
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/orders - Riwayat pesanan & ringkasan pendapatan
app.get('/api/orders', async (_req, res) => {
  try {
    const [orders] = await pool.query(
      `SELECT o.*, s.service_name, b.booth_name
       FROM orders o
       JOIN services s ON o.service_id = s.id
       JOIN popup_booths b ON o.booth_id = b.id
       ORDER BY o.created_at DESC`
    );
    res.json({ orders });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/orders/:id/status - Lunasi (PAID) atau Batalkan (CANCELLED)
app.patch('/api/orders/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    if (!['PAID', 'CANCELLED', 'PENDING'].includes(status)) {
      return res.status(400).json({ error: 'Status tidak valid' });
    }
    await pool.query('UPDATE orders SET status = ? WHERE id = ?', [status, req.params.id]);
    res.json({ id: Number(req.params.id), status });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const PORT = Number(process.env.PORT || 4000);
app.listen(PORT, () => {
  console.log(`CampusCut & Care Spatial API running on http://localhost:${PORT}`);
});
