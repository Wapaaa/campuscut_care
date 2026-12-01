const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const path = require('path');
const jwt = require('jsonwebtoken');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const { pool, testConnection } = require('./config/db');
const {
  hashNumericPassword,
  matchStylistByPassword,
  normalizeIndonesianPhone,
  phoneAliases,
  verifyNumericPassword
} = require('./auth');
const {
  MAX_MYSQL_TIMESTAMP_SECONDS,
  SLOT_DURATION_SECONDS,
  createSlots,
  getAvailableStylistIds,
  getJakartaDateParts,
  getJakartaDayBounds,
  isValidSlot
} = require('./scheduling');

const app = express();
const PORT = Number(process.env.PORT || 5000);

const BASE_SERVICE_PRICE = 35000;
const RATE_PER_KM = 2000;
const MIN_DELIVERY_FEE = 2000;

const ALLOWED_SERVICE_MODES = new Set(['HOME_SERVICE', 'BOOTH']);
const ALLOWED_STATUSES = new Set(['PENDING', 'PAID', 'CANCELLED']);
const AUTH_TOKEN_ISSUER = 'campuscut-care';
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_FAILURES = 5;
const loginFailures = new Map();
const dummyPasswordHash = hashNumericPassword('11223344');

const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error('Origin tidak diizinkan oleh konfigurasi CORS.'));
    },
    methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
  })
);

app.use(express.json({ limit: '64kb' }));

function generateOrderCode() {
  const randomSuffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  const datePart = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  return `CC-${datePart}-${randomSuffix}`;
}

function sanitizeText(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

function parseCoordinate(value, min, max) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < min || num > max) {
    return null;
  }
  return num;
}

function toNumberOrNull(value) {
  if (value === null || value === undefined) return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function normalizePhone15(rawPhone) {
  return normalizeIndonesianPhone(rawPhone) || '';
}

function getAuthTokenSecret() {
  const secret = process.env.AUTH_TOKEN_SECRET;
  return typeof secret === 'string' && Buffer.byteLength(secret) >= 32 ? secret : null;
}

function requireStylist(req, res, next) {
  const secret = getAuthTokenSecret();
  if (!secret) {
    return res.status(503).json({
      message: 'Autentikasi capster belum dikonfigurasi. Atur AUTH_TOKEN_SECRET minimal 32 byte.'
    });
  }

  const authorization = req.get('authorization') || '';
  const tokenMatch = authorization.match(/^Bearer\s+([^\s]+)$/i);
  if (!tokenMatch) {
    return res.status(401).json({ message: 'Sesi capster diperlukan.' });
  }

  try {
    const payload = jwt.verify(tokenMatch[1], secret, {
      algorithms: ['HS256'],
      issuer: AUTH_TOKEN_ISSUER
    });
    const userId = Number(payload.sub);
    if (payload.role !== 'STYLIST' || !Number.isInteger(userId) || userId <= 0) {
      return res.status(403).json({ message: 'Akses hanya tersedia untuk capster.' });
    }

    req.stylist = { userId };
    return next();
  } catch (_error) {
    return res.status(401).json({ message: 'Sesi capster tidak valid atau sudah kedaluwarsa.' });
  }
}

function limitStylistLogin(req, res, next) {
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const record = loginFailures.get(key);

  if (record && record.resetAt > now && record.count >= MAX_LOGIN_FAILURES) {
    const retryAfter = Math.max(1, Math.ceil((record.resetAt - now) / 1000));
    res.set('Retry-After', String(retryAfter));
    return res.status(429).json({
      message: 'Terlalu banyak percobaan masuk. Coba lagi setelah beberapa menit.'
    });
  }

  if (record && record.resetAt <= now) loginFailures.delete(key);
  req.loginRateKey = key;
  return next();
}

function recordFailedStylistLogin(key) {
  const now = Date.now();
  const record = loginFailures.get(key);
  if (!record || record.resetAt <= now) {
    loginFailures.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    record.count += 1;
  }

  if (loginFailures.size > 5000) {
    for (const [entryKey, entry] of loginFailures) {
      if (entry.resetAt <= now) loginFailures.delete(entryKey);
    }
  }
}

const ORDER_SELECT_SQL = `
  SELECT
    bs.session_id AS id,
    CONCAT('BK-', LPAD(bs.session_id, 4, '0')) AS order_code,
    COALESCE(cu.full_name, CONCAT('Customer #', bs.customer_id)) AS customer_name,
    COALESCE(cu.phone_number, '') AS customer_phone,
    assigned_stylist.full_name AS stylist_name,
    assigned_stylist.phone_number AS stylist_phone,
    CASE WHEN bs.location_id IS NOT NULL THEN 'HOME_SERVICE' ELSE 'BOOTH' END AS service_mode,
    COALESCE(bs.service_type, 'Cukur & Grooming Reguler') AS service_type,
    bs.booth_id,
    COALESCE(b.name, pb.booth_name, 'Pop-Up Booth') AS booth_name,
    COALESCE(b.area_tag, 'CampusCut Booth') AS booth_area_tag,
    COALESCE(ST_Latitude(b.location), ST_Latitude(pb.coordinates)) AS booth_latitude,
    COALESCE(ST_Longitude(b.location), ST_Longitude(pb.coordinates)) AS booth_longitude,
    cl.zone_id,
    sz.zone_name,
    CASE WHEN cl.coordinates IS NOT NULL THEN ST_Latitude(cl.coordinates) ELSE NULL END AS customer_latitude,
    CASE WHEN cl.coordinates IS NOT NULL THEN ST_Longitude(cl.coordinates) ELSE NULL END AS customer_longitude,
    COALESCE(cl.address_label, b.address, pb.location_description) AS address_detail,
    '' AS notes,
    CASE
      WHEN cl.coordinates IS NOT NULL AND COALESCE(b.location, pb.coordinates) IS NOT NULL
      THEN ROUND(ST_Distance_Sphere(COALESCE(b.location, pb.coordinates), cl.coordinates) / 1000, 2)
      ELSE 0
    END AS distance_km,
    ? AS base_price,
    CASE
      WHEN bs.location_id IS NOT NULL THEN GREATEST(0, bs.total_amount - ?)
      ELSE 0
    END AS delivery_fee,
    bs.total_amount AS total_price,
    bs.payment_status AS status,
    CASE
      WHEN bs.is_scheduled = 1 THEN UNIX_TIMESTAMP(bs.scheduled_time)
      ELSE NULL
    END AS scheduled_at,
    bs.scheduled_time AS created_at,
    bs.scheduled_time AS updated_at
  FROM booking_sessions bs
  LEFT JOIN users cu ON cu.user_id = bs.customer_id
  LEFT JOIN users assigned_stylist ON assigned_stylist.user_id = bs.stylist_id
  LEFT JOIN booths b ON b.id = bs.booth_id
  LEFT JOIN popup_booths pb ON pb.booth_id = bs.booth_id
  LEFT JOIN customer_locations cl ON cl.location_id = bs.location_id
  LEFT JOIN service_zones sz ON sz.zone_id = cl.zone_id
`;

function mapOrderRow(row) {
  return {
    ...row,
    id: Number(row.id),
    booth_id: Number(row.booth_id),
    stylist_phone: row.stylist_phone || null,
    booth_latitude: toNumberOrNull(row.booth_latitude) ?? 0,
    booth_longitude: toNumberOrNull(row.booth_longitude) ?? 0,
    zone_id: toNumberOrNull(row.zone_id),
    customer_latitude: toNumberOrNull(row.customer_latitude),
    customer_longitude: toNumberOrNull(row.customer_longitude),
    distance_km: Number(row.distance_km || 0),
    base_price: Number(row.base_price || 0),
    delivery_fee: Number(row.delivery_fee || 0),
    total_price: Number(row.total_price || 0),
    scheduled_at: toNumberOrNull(row.scheduled_at)
  };
}

async function getEligibleStylists(connection, options = {}) {
  const { boothId, customerPointWkt, lockRows = false, stylistId } = options;
  const conditions = [
    "u.role = 'STYLIST'",
    "u.access_pin_hash IS NOT NULL",
    "u.access_pin_hash <> ''",
    'b.is_active = 1',
    "pb.status = 'ACTIVE'"
  ];
  const params = [];
  const distanceExpression = customerPointWkt
    ? `ROUND(
         ST_Distance_Sphere(
           b.location,
           ST_GeomFromText(?, 4326, 'axis-order=long-lat')
         ) / 1000,
         2
       )`
    : '0';
  if (customerPointWkt) params.push(customerPointWkt);
  if (Number.isInteger(boothId)) {
    conditions.push('sb.booth_id = ?');
    params.push(boothId);
  }
  if (Number.isInteger(stylistId)) {
    conditions.push('u.user_id = ?');
    params.push(stylistId);
  }

  const [rows] = await connection.execute(
    `SELECT
       u.user_id AS stylist_id,
       u.full_name AS stylist_name,
       u.phone_number AS stylist_phone,
       sb.booth_id,
       b.name AS booth_name,
       b.area_tag AS booth_area_tag,
       b.address AS booth_address,
       b.open_hours,
       ST_Latitude(b.location) AS booth_latitude,
       ST_Longitude(b.location) AS booth_longitude,
       ${distanceExpression} AS distance_km
     FROM stylist_booths sb
     INNER JOIN users u ON u.user_id = sb.stylist_id
     INNER JOIN booths b ON b.id = sb.booth_id
     INNER JOIN popup_booths pb ON pb.booth_id = b.id
     WHERE ${conditions.join(' AND ')}
     ORDER BY sb.booth_id ASC, u.user_id ASC${lockRows ? ' FOR UPDATE' : ''}`,
    params
  );
  return rows.map((row) => ({
    ...row,
    stylist_id: Number(row.stylist_id),
    booth_id: Number(row.booth_id),
    id: Number(row.booth_id),
    name: row.booth_name,
    area_tag: row.booth_area_tag,
    address: row.booth_address,
    latitude: Number(row.booth_latitude),
    longitude: Number(row.booth_longitude),
    booth_latitude: Number(row.booth_latitude),
    booth_longitude: Number(row.booth_longitude),
    distance_km: Number(row.distance_km || 0)
  }));
}

async function getStylistBookings(connection, stylistIds, date) {
  if (stylistIds.length === 0) return [];

  const { start, end } = getJakartaDayBounds(date);
  const placeholders = stylistIds.map(() => '?').join(', ');
  const [rows] = await connection.execute(
    `SELECT stylist_id, UNIX_TIMESTAMP(scheduled_time) AS scheduled_at,
            payment_status AS status
     FROM booking_sessions
     WHERE stylist_id IN (${placeholders})
       AND is_scheduled = 1
       AND payment_status IN ('PENDING', 'PAID')
       AND scheduled_time >= FROM_UNIXTIME(?)
       AND scheduled_time < FROM_UNIXTIME(?)`,
    [...stylistIds, start - SLOT_DURATION_SECONDS, end]
  );
  return rows.map((row) => ({
    stylist_id: Number(row.stylist_id),
    scheduled_at: Number(row.scheduled_at),
    status: row.status
  }));
}

app.get('/api/health', async (_req, res) => {
  try {
    await testConnection();
    res.json({ status: 'ok', database: 'connected' });
  } catch (error) {
    console.error('Health check failed:', error.message);
    res.status(503).json({ status: 'error', message: 'Koneksi database MySQL belum siap.' });
  }
});

// POST /api/auth/stylist - Validasi nama dan password angka capster
app.post('/api/auth/stylist', limitStylistLogin, async (req, res) => {
  const secret = getAuthTokenSecret();
  if (!secret) {
    return res.status(503).json({
      message: 'Login capster belum dikonfigurasi. Atur AUTH_TOKEN_SECRET minimal 32 byte.'
    });
  }

  const fullName = sanitizeText(req.body?.full_name, 100);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (fullName.length < 2 || !/^\d{8,64}$/.test(password)) {
    return res
      .status(400)
      .json({ message: 'Masukkan nama Capster dan password angka 8-64 digit.' });
  }

  try {
    const [users] = await pool.execute(
      `SELECT user_id, full_name, phone_number, role, access_pin_hash
       FROM users
       WHERE role = 'STYLIST' AND LOWER(TRIM(full_name)) = LOWER(?)`,
      [fullName]
    );
    const user = await matchStylistByPassword(
      users,
      password,
      await dummyPasswordHash
    );

    if (!user) {
      recordFailedStylistLogin(req.loginRateKey);
      return res.status(401).json({ message: 'Nama Capster atau password tidak sesuai.' });
    }

    loginFailures.delete(req.loginRateKey);
    const token = jwt.sign(
      { role: 'STYLIST' },
      secret,
      {
        algorithm: 'HS256',
        subject: String(user.user_id),
        issuer: AUTH_TOKEN_ISSUER,
        expiresIn: '8h'
      }
    );
    const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();

    return res.json({
      message: 'Login capster berhasil.',
      session: {
        token,
        expires_at: expiresAt,
        user: {
          id: Number(user.user_id),
          full_name: user.full_name,
          phone_number: normalizeIndonesianPhone(user.phone_number) || user.phone_number,
          role: 'STYLIST'
        }
      }
    });
  } catch (error) {
    if (error.code === 'ER_BAD_FIELD_ERROR' && error.message.includes('access_pin_hash')) {
      return res.status(503).json({
        message:
          'Kolom hash password belum tersedia. Jalankan backend/migrations/001_add_access_pin_hash.sql.'
      });
    }
    console.error('Error authenticating stylist:', error);
    return res.status(500).json({ message: 'Gagal memproses login capster.' });
  }
});

// GET /api/booths - Daftar booth aktif dan zona layanan spasial
app.get('/api/booths', async (_req, res) => {
  try {
    const [booths] = await pool.execute(
      `SELECT
         id,
         name,
         area_tag,
         address,
         open_hours,
         ST_Latitude(location) AS latitude,
         ST_Longitude(location) AS longitude,
         b.is_active
       FROM booths b
       INNER JOIN popup_booths pb ON pb.booth_id = b.id AND pb.status = 'ACTIVE'
       WHERE b.is_active = 1
       ORDER BY b.id ASC`
    );

    const [zoneRows] = await pool.execute(
      `SELECT
         zone_id AS id,
         zone_name,
         CONCAT('Transport +Rp', FORMAT(extra_transport_fee, 0)) AS area_label,
         extra_transport_fee,
         ST_AsGeoJSON(boundary) AS boundary_geojson,
         1 AS is_active
       FROM service_zones
       ORDER BY zone_id ASC`
    );

    const zones = zoneRows.map((row) => {
      let coordinates = [];
      try {
        const parsed =
          typeof row.boundary_geojson === 'string'
            ? JSON.parse(row.boundary_geojson)
            : row.boundary_geojson;
        const ring = parsed?.coordinates?.[0] || [];
        coordinates = ring.map(([lng, lat]) => [lat, lng]);
      } catch (_err) {
        coordinates = [];
      }
      return {
        id: Number(row.id),
        zone_name: row.zone_name,
        area_label: row.area_label,
        coordinates,
        is_active: Boolean(row.is_active)
      };
    });

    res.json({
      booths: booths.map((b) => ({
        ...b,
        id: Number(b.id),
        latitude: Number(b.latitude),
        longitude: Number(b.longitude),
        is_active: Boolean(b.is_active)
      })),
      zones
    });
  } catch (error) {
    console.error('Error fetching booths:', error);
    res.status(500).json({ message: 'Gagal mengambil data booth dan zona layanan.' });
  }
});

app.get('/api/availability', async (req, res) => {
  let connection;
  try {
    const serviceMode = sanitizeText(req.query?.service_mode, 20).toUpperCase();
    const date = sanitizeText(req.query?.date, 10);
    if (!ALLOWED_SERVICE_MODES.has(serviceMode)) {
      return res.status(400).json({ message: 'Mode layanan tidak valid.' });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ message: 'Tanggal harus berformat YYYY-MM-DD.' });
    }
    try {
      getJakartaDayBounds(date);
    } catch (error) {
      return res.status(400).json({ message: error.message });
    }
    if (date < getJakartaDateParts(Date.now()).date) {
      return res.status(400).json({ message: 'Tanggal layanan tidak boleh di masa lampau.' });
    }

    connection = await pool.getConnection();
    let boothId;
    let customerPointWkt = null;
    let candidates;
    if (serviceMode === 'BOOTH') {
      boothId = Number.parseInt(req.query?.booth_id, 10);
      if (!Number.isInteger(boothId) || boothId <= 0) {
        return res.status(400).json({ message: 'Pilihan Pop-Up Booth tidak valid.' });
      }
      const [boothRows] = await connection.execute(
        `SELECT b.id
         FROM booths b
         INNER JOIN popup_booths pb ON pb.booth_id = b.id AND pb.status = 'ACTIVE'
         WHERE b.id = ? AND b.is_active = 1
         LIMIT 1`,
        [boothId]
      );
      if (boothRows.length === 0) {
        return res.status(404).json({
          message: 'Pop-Up Booth tidak ditemukan atau sedang nonaktif.'
        });
      }
      candidates = await getEligibleStylists(connection, { boothId });
    } else {
      const latitude = parseCoordinate(req.query?.latitude, -90, 90);
      const longitude = parseCoordinate(req.query?.longitude, -180, 180);
      if (latitude === null || longitude === null) {
        return res.status(400).json({ message: 'Koordinat lokasi kos tidak valid.' });
      }
      customerPointWkt = `POINT(${longitude} ${latitude})`;
      const [zoneMatches] = await connection.execute(
        `SELECT zone_id
         FROM service_zones
         WHERE ST_Contains(boundary, ST_GeomFromText(?, 4326, 'axis-order=long-lat'))
         LIMIT 1`,
        [customerPointWkt]
      );
      if (zoneMatches.length === 0) {
        return res.status(400).json({
          error: 'OUT_OF_ZONE',
          message: 'Lokasi berada di luar zona layanan aktif.'
        });
      }
      candidates = await getEligibleStylists(connection, { customerPointWkt });
    }

    if (candidates.length === 0) {
      return res.status(503).json({
        message:
          serviceMode === 'BOOTH'
            ? 'Booth ini belum memiliki Capster yang ditugaskan.'
            : 'Belum ada Capster aktif yang terhubung ke booth layanan.'
      });
    }

    const slotsByStart = new Map();
    for (const candidate of candidates) {
      let candidateSlots;
      try {
        candidateSlots = createSlots(date, candidate.open_hours);
      } catch (error) {
        console.error(
          `Invalid operating hours for booth ${candidate.booth_id}:`,
          error.message
        );
        return res.status(503).json({
          message: 'Format jam operasional booth belum dapat digunakan untuk penjadwalan.'
        });
      }
      for (const slot of candidateSlots) {
        let entry = slotsByStart.get(slot.scheduled_at);
        if (!entry) {
          entry = { ...slot, candidates: [] };
          slotsByStart.set(slot.scheduled_at, entry);
        }
        entry.candidates.push(candidate);
      }
    }

    const stylistIds = candidates.map((candidate) => candidate.stylist_id);
    const bookings = await getStylistBookings(connection, stylistIds, date);
    const availableSlots = [...slotsByStart.values()]
      .sort((left, right) => left.scheduled_at - right.scheduled_at)
      .map((slot) => {
        const availableIds = new Set(
          getAvailableStylistIds(
            slot.scheduled_at,
            slot.candidates.map((candidate) => candidate.stylist_id),
            bookings
          )
        );
        const availableStylists = slot.candidates
          .filter((candidate) => availableIds.has(candidate.stylist_id))
          .map((candidate) => ({
            stylist_id: candidate.stylist_id,
            stylist_name: candidate.stylist_name,
            booth_id: candidate.booth_id,
            booth_name: candidate.booth_name,
            distance_km: candidate.distance_km,
            delivery_fee:
              serviceMode === 'HOME_SERVICE'
                ? Math.max(
                    MIN_DELIVERY_FEE,
                    Math.round(candidate.distance_km * RATE_PER_KM)
                  )
                : 0
          }));
        return {
          scheduled_at: slot.scheduled_at,
          ends_at: slot.ends_at,
          label: slot.label,
          available: availableStylists.length > 0,
          available_capsters: availableStylists.length,
          capsters: availableStylists
        };
      });

    const displayBooth =
      serviceMode === 'BOOTH'
        ? candidates[0]
        : [...candidates].sort((left, right) => left.distance_km - right.distance_km)[0];

    return res.json({
      date,
      time_zone: 'Asia/Jakarta',
      booth: { id: displayBooth.booth_id, name: displayBooth.booth_name },
      slot_duration_minutes: SLOT_DURATION_SECONDS / 60,
      slots: availableSlots
    });
  } catch (error) {
    console.error('Error fetching booking availability:', error);
    return res.status(500).json({ message: 'Gagal memeriksa ketersediaan jadwal.' });
  } finally {
    if (connection) connection.release();
  }
});

// GET /api/orders - Daftar pesanan layanan dari booking_sessions
app.get('/api/orders', requireStylist, async (req, res) => {
  try {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : '';
    const params = [BASE_SERVICE_PRICE, BASE_SERVICE_PRICE, req.stylist.userId];
    let whereClause = 'WHERE bs.stylist_id = ?';

    if (statusFilter && statusFilter !== 'ALL') {
      if (!ALLOWED_STATUSES.has(statusFilter)) {
        return res.status(400).json({ message: 'Filter status pesanan tidak valid.' });
      }
      whereClause += ' AND bs.payment_status = ?';
      params.push(statusFilter);
    }

    const [rows] = await pool.execute(
      `${ORDER_SELECT_SQL}
       ${whereClause}
       ORDER BY bs.session_id DESC`,
      params
    );

    res.json({ orders: rows.map(mapOrderRow) });
  } catch (error) {
    console.error('Error fetching orders:', error);
    res.status(500).json({ message: 'Gagal mengambil daftar pesanan.' });
  }
});

// GET /api/customer/orders - Pesanan dengan nomor telepon yang diklaim Customer
app.get('/api/customer/orders', async (req, res) => {
  const phoneNumber = normalizeIndonesianPhone(req.query.phone);
  if (!phoneNumber) {
    return res.status(400).json({ message: 'Nomor HP Indonesia tidak valid.' });
  }

  try {
    const [rows] = await pool.execute(
      `${ORDER_SELECT_SQL}
       WHERE cu.phone_number IN (?, ?, ?, ?)
       ORDER BY bs.session_id DESC`,
      [BASE_SERVICE_PRICE, BASE_SERVICE_PRICE, ...phoneAliases(phoneNumber)]
    );
    return res.json({ orders: rows.map(mapOrderRow) });
  } catch (error) {
    console.error('Error fetching customer orders:', error);
    return res.status(500).json({ message: 'Gagal mengambil pesanan pelanggan.' });
  }
});

// POST /api/bookings - Simpan ke users, customer_locations (jika HOME_SERVICE), dan booking_sessions
app.post('/api/bookings', async (req, res) => {
  let conn;
  try {
    const customerName = sanitizeText(req.body?.customer_name, 100);
    const customerPhone = normalizePhone15(req.body?.customer_phone);
    const serviceMode = sanitizeText(req.body?.service_mode, 20).toUpperCase();
    const serviceType =
      sanitizeText(req.body?.service_type, 100) || 'Cukur & Grooming Reguler';
    const addressDetail = sanitizeText(req.body?.address_detail, 100);
    const notes = sanitizeText(req.body?.notes, 300);
    const scheduledAt = req.body?.scheduled_at;
    const requestedStylistId = Number.parseInt(req.body?.stylist_id, 10);

    if (customerName.length < 2) {
      return res.status(400).json({ message: 'Nama pelanggan minimal 2 karakter.' });
    }

    if (!/^[0-9+]{8,15}$/.test(customerPhone)) {
      return res
        .status(400)
        .json({ message: 'Nomor WhatsApp/telepon harus 8-15 digit angka.' });
    }

    if (!ALLOWED_SERVICE_MODES.has(serviceMode)) {
      return res
        .status(400)
        .json({ message: 'Mode layanan harus HOME_SERVICE atau BOOTH.' });
    }

    if (!Number.isInteger(requestedStylistId) || requestedStylistId <= 0) {
      return res.status(400).json({ message: 'Pilih Capster yang tersedia.' });
    }

    if (
      !Number.isSafeInteger(scheduledAt) ||
      scheduledAt <= 0 ||
      scheduledAt > MAX_MYSQL_TIMESTAMP_SECONDS
    ) {
      return res.status(400).json({ message: 'Pilih slot layanan yang tersedia.' });
    }

    let requestedBoothId = null;
    let zoneId = null;
    let zoneName = null;
    let customerPointWkt = null;

    if (serviceMode === 'HOME_SERVICE') {
      const latitude = parseCoordinate(req.body?.latitude, -90, 90);
      const longitude = parseCoordinate(req.body?.longitude, -180, 180);

      if (latitude === null || longitude === null) {
        return res.status(400).json({ message: 'Koordinat lokasi kos tidak valid.' });
      }

      if (addressDetail.length < 4) {
        return res
          .status(400)
          .json({ message: 'Mohon isi alamat atau patokan kos dengan jelas.' });
      }

      customerPointWkt = `POINT(${longitude} ${latitude})`;

      const [zoneMatches] = await pool.execute(
        `SELECT zone_id AS id, zone_name
         FROM service_zones
         WHERE ST_Contains(boundary, ST_GeomFromText(?, 4326, 'axis-order=long-lat'))
         LIMIT 1`,
        [customerPointWkt]
      );

      if (zoneMatches.length === 0) {
        return res.status(400).json({
          error: 'OUT_OF_ZONE',
          message:
            'Lokasi kos berada di luar zona layanan aktif UBB Balunijuk & Pangkalpinang.'
        });
      }

      zoneId = Number(zoneMatches[0].id);
      zoneName = zoneMatches[0].zone_name;
    } else {
      requestedBoothId = Number.parseInt(req.body?.booth_id, 10);
      if (!Number.isInteger(requestedBoothId) || requestedBoothId <= 0) {
        return res.status(400).json({ message: 'Pilihan Pop-Up Booth tidak valid.' });
      }
    }

    const scheduleDate = getJakartaDateParts(scheduledAt * 1000).date;
    try {
      getJakartaDayBounds(scheduleDate);
    } catch (error) {
      return res.status(400).json({ message: error.message });
    }

    conn = await pool.getConnection();
    await conn.beginTransaction();

    const assignedStylists = await getEligibleStylists(conn, {
      boothId: requestedBoothId,
      customerPointWkt,
      lockRows: true,
      stylistId: requestedStylistId
    });
    if (assignedStylists.length !== 1) {
      await conn.rollback();
      return res.status(409).json({
        error: 'STYLIST_UNAVAILABLE',
        message:
          serviceMode === 'BOOTH'
            ? 'Capster tetap untuk booth ini tidak cocok atau sedang tidak tersedia.'
            : 'Capster pilihan tidak aktif atau belum tersedia untuk layanan.'
      });
    }
    const selectedStylist = assignedStylists[0];
    const selectedBooth = selectedStylist;

    const distanceKm =
      serviceMode === 'HOME_SERVICE' ? selectedStylist.distance_km : 0;
    const deliveryFee =
      serviceMode === 'HOME_SERVICE'
        ? Math.max(MIN_DELIVERY_FEE, Math.round(distanceKm * RATE_PER_KM))
        : 0;
    const totalPrice = BASE_SERVICE_PRICE + deliveryFee;

    let slotIsValid;
    try {
      slotIsValid = isValidSlot(scheduledAt, scheduleDate, selectedBooth.open_hours);
    } catch (error) {
      console.error('Invalid booth operating hours during booking:', error.message);
      await conn.rollback();
      return res.status(503).json({
        message: 'Format jam operasional booth belum dapat digunakan untuk penjadwalan.'
      });
    }
    if (!slotIsValid) {
      await conn.rollback();
      return res.status(400).json({
        message: 'Slot harus berada dalam jam operasional dan belum lewat.'
      });
    }

    const bookings = await getStylistBookings(
      conn,
      [selectedStylist.stylist_id],
      scheduleDate
    );
    const availableStylistIds = getAvailableStylistIds(
      scheduledAt,
      [selectedStylist.stylist_id],
      bookings
    );
    if (availableStylistIds.length === 0) {
      await conn.rollback();
      return res.status(409).json({
        error: 'SLOT_UNAVAILABLE',
        message: 'Capster atau slot baru saja penuh. Muat ulang jadwal dan pilih yang lain.'
      });
    }

    const [existingUsers] = await conn.execute(
      `SELECT user_id FROM users
       WHERE role = 'CUSTOMER' AND phone_number IN (?, ?, ?, ?)
       ORDER BY user_id ASC
       LIMIT 1`,
      phoneAliases(customerPhone)
    );

    let customerId;
    if (existingUsers.length > 0) {
      customerId = existingUsers[0].user_id;
    } else {
      const [userRes] = await conn.execute(
        `INSERT INTO users (full_name, phone_number, role) VALUES (?, ?, 'CUSTOMER')`,
        [customerName, customerPhone]
      );
      customerId = userRes.insertId;
    }

    let locationId = null;
    if (serviceMode === 'HOME_SERVICE') {
      const [locRes] = await conn.execute(
        `INSERT INTO customer_locations (user_id, zone_id, address_label, coordinates)
         VALUES (?, ?, ?, ST_GeomFromText(?, 4326, 'axis-order=long-lat'))`,
        [customerId, zoneId, addressDetail, customerPointWkt]
      );
      locationId = locRes.insertId;
    }

    const [sessionRes] = await conn.execute(
      `INSERT INTO booking_sessions (
         customer_id, stylist_id, location_id, booth_id,
         scheduled_time, is_scheduled, service_type, total_amount, payment_status
       ) VALUES (?, ?, ?, ?, FROM_UNIXTIME(?), 1, ?, ?, 'PENDING')`,
      [
        customerId,
        selectedStylist.stylist_id,
        locationId,
        selectedBooth.id,
        scheduledAt,
        serviceType,
        totalPrice
      ]
    );

    await conn.commit();

    const [createdRows] = await pool.execute(
      `${ORDER_SELECT_SQL} WHERE bs.session_id = ? LIMIT 1`,
      [BASE_SERVICE_PRICE, BASE_SERVICE_PRICE, sessionRes.insertId]
    );

    const formattedOrder = mapOrderRow(createdRows[0]);
    formattedOrder.notes = notes || null;

    res.status(201).json({
      message: 'Pesanan berhasil dibuat.',
      order: formattedOrder,
      meta: {
        zone_name: zoneName,
        nearest_booth: selectedBooth.name
      }
    });
  } catch (error) {
    if (conn) {
      await conn.rollback().catch(() => {});
    }
    console.error('Error creating booking:', error);
    res.status(500).json({ message: 'Terjadi kesalahan saat memproses pesanan.' });
  } finally {
    if (conn) conn.release();
  }
});

// PATCH /api/orders/:id/status - Perbarui status pesanan (PENDING / PAID / CANCELLED)
app.patch('/api/orders/:id/status', requireStylist, async (req, res) => {
  try {
    const orderId = Number.parseInt(req.params.id, 10);
    if (!Number.isInteger(orderId) || orderId <= 0) {
      return res.status(400).json({ message: 'ID pesanan tidak valid.' });
    }

    const nextStatus = sanitizeText(req.body?.status, 20).toUpperCase();
    if (!ALLOWED_STATUSES.has(nextStatus)) {
      return res
        .status(400)
        .json({ message: 'Status harus PENDING, PAID, atau CANCELLED.' });
    }

    const [existingRows] = await pool.execute(
      'SELECT session_id AS id, stylist_id, payment_status AS status FROM booking_sessions WHERE session_id = ? LIMIT 1',
      [orderId]
    );

    if (existingRows.length === 0) {
      return res.status(404).json({ message: 'Pesanan tidak ditemukan.' });
    }
    if (Number(existingRows[0].stylist_id) !== req.stylist.userId) {
      return res.status(404).json({ message: 'Pesanan tidak ditemukan.' });
    }

    const currentStatus = existingRows[0].status;
    if (currentStatus !== 'PENDING' && currentStatus !== nextStatus) {
      return res.status(409).json({
        message: `Pesanan berstatus ${currentStatus} tidak dapat diubah ke ${nextStatus}.`
      });
    }

    await pool.execute(
      'UPDATE booking_sessions SET payment_status = ? WHERE session_id = ?',
      [nextStatus, orderId]
    );

    const [updatedRows] = await pool.execute(
      `${ORDER_SELECT_SQL} WHERE bs.session_id = ? LIMIT 1`,
      [BASE_SERVICE_PRICE, BASE_SERVICE_PRICE, orderId]
    );

    res.json({
      message: `Status pesanan diperbarui menjadi ${nextStatus}.`,
      order: mapOrderRow(updatedRows[0])
    });
  } catch (error) {
    console.error('Error updating order status:', error);
    res.status(500).json({ message: 'Gagal memperbarui status pesanan.' });
  }
});

app.use((err, _req, res, _next) => {
  if (err && err.message && err.message.includes('CORS')) {
    return res.status(403).json({ message: err.message });
  }
  console.error('Unhandled server error:', err);
  return res.status(500).json({ message: 'Terjadi kesalahan internal server.' });
});

const server = app.listen(PORT, () => {
  if (!getAuthTokenSecret()) {
    console.warn('AUTH_TOKEN_SECRET belum disetel; endpoint capster tidak akan tersedia.');
  }
  console.log(`CampusCut & Care API berjalan di http://localhost:${PORT}`);
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(
      `Port ${PORT} sudah digunakan. Hentikan proses backend lama sebelum menjalankan server baru.`
    );
  } else {
    console.error('Gagal menjalankan server API:', error);
  }
  process.exitCode = 1;
});