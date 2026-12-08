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
const {
  HAIR_STYLES,
  canCancelPaidMembershipBooking,
  canRedeemMembership,
  calculateBundledMembershipCharge,
  calculateMembershipCharge,
  getBundledMembershipLifecycleAction,
  getMembershipPackage,
  isMembershipEligibleService,
  mapMembershipRow
} = require('./membership');

const app = express();
const PORT = Number(process.env.PORT || 5000);

const BASE_SERVICE_PRICE = 35000;
const RATE_PER_KM = 2000;
const MIN_DELIVERY_FEE = 2000;

const ALLOWED_SERVICE_MODES = new Set(['HOME_SERVICE', 'BOOTH']);
const ALLOWED_STATUSES = new Set(['PENDING', 'PAID', 'CANCELLED']);
const ALLOWED_HAIR_STYLE_CODES = new Set(Object.keys(HAIR_STYLES));
const AUTH_TOKEN_ISSUER = 'campuscut-care';
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_FAILURES = 5;
const loginFailures = new Map();
const dummyPasswordHash = hashNumericPassword('11223344');

const MEMBERSHIP_SELECT_FIELDS = `
  cm.membership_id, cm.customer_id, cm.package_code, cm.package_name,
  cm.package_price, cm.quota_total, cm.quota_remaining, cm.status,
  EXISTS (
    SELECT 1
    FROM booking_sessions bundle_order
    WHERE bundle_order.membership_id = cm.membership_id
      AND bundle_order.membership_purchase_amount > 0
  ) AS is_bundled,
  DATE_FORMAT(cm.requested_at, '%Y-%m-%dT%H:%i:%sZ') AS requested_at,
  DATE_FORMAT(cm.activated_at, '%Y-%m-%dT%H:%i:%sZ') AS activated_at,
  DATE_FORMAT(cm.expires_at, '%Y-%m-%dT%H:%i:%sZ') AS expires_at
`;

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
    bs.hair_style_code,
    hp.preferred_style AS hair_profile_style,
    hp.preference_notes AS hair_profile_notes,
    cm.membership_id,
    cm.package_code AS membership_package_code,
    cm.package_name AS membership_package_name,
    cm.status AS membership_status,
    cm.quota_remaining AS membership_quota_remaining,
    cm.quota_total AS membership_quota_total,
    mr.status AS membership_redemption_status,
    COALESCE(bs.membership_discount, 0) AS membership_discount,
    COALESCE(bs.membership_purchase_amount, 0) AS membership_purchase_amount,
    CASE
      WHEN cl.coordinates IS NOT NULL AND COALESCE(b.location, pb.coordinates) IS NOT NULL
      THEN ROUND(ST_Distance_Sphere(COALESCE(b.location, pb.coordinates), cl.coordinates) / 1000, 2)
      ELSE 0
    END AS distance_km,
    COALESCE(bs.base_price, ?) AS base_price,
    CASE
      WHEN bs.delivery_fee IS NOT NULL THEN bs.delivery_fee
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
  LEFT JOIN customer_memberships cm ON cm.membership_id = bs.membership_id
  LEFT JOIN membership_redemptions mr ON mr.booking_session_id = bs.session_id
  LEFT JOIN customer_hair_profiles hp ON hp.customer_id = bs.customer_id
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
    membership_discount: Number(row.membership_discount || 0),
    membership_purchase_amount: Number(row.membership_purchase_amount || 0),
    membership_id: toNumberOrNull(row.membership_id),
    membership_quota_remaining: toNumberOrNull(row.membership_quota_remaining),
    membership_quota_total: toNumberOrNull(row.membership_quota_total),
    hair_style: HAIR_STYLES[row.hair_style_code] || HAIR_STYLES.CUSTOM,
    hair_style_code: row.hair_style_code || 'CUSTOM',
    hair_profile_style: row.hair_profile_style || null,
    hair_profile_notes: row.hair_profile_notes || null,
    membership_used: Boolean(row.membership_id),
    membership_quota_restored: row.membership_redemption_status === 'RESTORED',
    delivery_fee: Number(row.delivery_fee || 0),
    total_price: Number(row.total_price || 0),
    scheduled_at: toNumberOrNull(row.scheduled_at)
  };
}

async function findUserByPhone(connection, phoneNumber, lockRows = false) {
  const [rows] = await connection.execute(
    `SELECT user_id, full_name, phone_number, role
     FROM users
     WHERE phone_number IN (?, ?, ?, ?)
     ORDER BY user_id ASC
     LIMIT 1${lockRows ? ' FOR UPDATE' : ''}`,
    phoneAliases(phoneNumber)
  );
  return rows[0] || null;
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
  const preciseDistanceExpression = customerPointWkt
    ? `ST_Distance_Sphere(
         b.location,
         ST_GeomFromText(?, 4326, 'axis-order=long-lat')
       ) / 1000`
    : '0';
  if (customerPointWkt) params.push(customerPointWkt, customerPointWkt);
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
       ${distanceExpression} AS distance_km,
       ${preciseDistanceExpression} AS distance_km_precise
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
    distance_km: Number(row.distance_km || 0),
    distance_km_precise: Number(row.distance_km_precise || 0)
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
          'Kolom hash password belum tersedia. Jalankan database/migrations/001_add_access_pin_hash.sql.'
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

// POST /api/memberships - Pengajuan CampusCut Pass oleh Customer
app.post('/api/memberships', async (req, res) => {
  const customerName = sanitizeText(req.body?.customer_name, 100);
  const customerPhone = normalizePhone15(req.body?.customer_phone);
  const membershipPackage = getMembershipPackage(
    sanitizeText(req.body?.package_code, 24).toUpperCase()
  );

  if (customerName.length < 2 || !/^[0-9+]{8,15}$/.test(customerPhone)) {
    return res.status(400).json({ message: 'Nama atau nomor HP Customer tidak valid.' });
  }
  if (!membershipPackage) {
    return res.status(400).json({ message: 'Paket CampusCut Pass tidak valid.' });
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();

    let customer = await findUserByPhone(connection, customerPhone, true);
    if (customer && customer.role !== 'CUSTOMER') {
      await connection.rollback();
      return res.status(409).json({
        message:
          'Nomor WhatsApp ini sudah terdaftar pada akun Capster. Gunakan nomor Customer yang berbeda.'
      });
    }
    if (!customer) {
      const [insertResult] = await connection.execute(
        `INSERT INTO users (full_name, phone_number, role)
         VALUES (?, ?, 'CUSTOMER')`,
        [customerName, customerPhone]
      );
      customer = {
        user_id: insertResult.insertId,
        full_name: customerName,
        phone_number: customerPhone
      };
    }

    await connection.execute(
      `UPDATE customer_memberships
       SET status = 'EXPIRED'
       WHERE customer_id = ? AND status = 'ACTIVE'
         AND expires_at IS NOT NULL AND expires_at <= UTC_TIMESTAMP()`,
      [customer.user_id]
    );
    const [existing] = await connection.execute(
      `SELECT membership_id, status
       FROM customer_memberships
       WHERE customer_id = ? AND status IN ('PENDING', 'ACTIVE')
       ORDER BY membership_id DESC
       LIMIT 1
       FOR UPDATE`,
      [customer.user_id]
    );
    if (existing.length > 0) {
      await connection.rollback();
      return res.status(409).json({
        message:
          existing[0].status === 'PENDING'
            ? 'Pengajuan membership Anda masih menunggu verifikasi pembayaran.'
            : 'Anda masih memiliki membership yang aktif.'
      });
    }

    const [inserted] = await connection.execute(
      `INSERT INTO customer_memberships (
         customer_id, package_code, package_name, package_price,
         quota_total, quota_remaining, status
       ) VALUES (?, ?, ?, ?, ?, ?, 'PENDING')`,
      [
        customer.user_id,
        membershipPackage.code,
        membershipPackage.name,
        membershipPackage.price,
        membershipPackage.quota,
        membershipPackage.quota
      ]
    );
    await connection.commit();

    const [rows] = await pool.execute(
      `SELECT ${MEMBERSHIP_SELECT_FIELDS},
              u.full_name AS customer_name, u.phone_number AS customer_phone,
              NULL AS activated_by_name
       FROM customer_memberships cm
       INNER JOIN users u ON u.user_id = cm.customer_id
       WHERE cm.membership_id = ?`,
      [inserted.insertId]
    );
    return res.status(201).json({
      message: 'Pengajuan CampusCut Pass tersimpan dan menunggu verifikasi pembayaran.',
      membership: mapMembershipRow(rows[0])
    });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    console.error('Error creating membership request:', error);
    return res.status(500).json({ message: 'Gagal menyimpan pengajuan membership.' });
  } finally {
    if (connection) connection.release();
  }
});

// GET /api/customer/membership?phone=... - Status CampusCut Pass Customer
app.get('/api/customer/membership', async (req, res) => {
  const phoneNumber = normalizeIndonesianPhone(req.query.phone);
  if (!phoneNumber) {
    return res.status(400).json({ message: 'Nomor HP Indonesia tidak valid.' });
  }

  try {
    await pool.execute(
      `UPDATE customer_memberships cm
       INNER JOIN users u ON u.user_id = cm.customer_id
       SET cm.status = 'EXPIRED'
       WHERE u.role = 'CUSTOMER' AND u.phone_number IN (?, ?, ?, ?)
         AND cm.status = 'ACTIVE' AND cm.expires_at <= UTC_TIMESTAMP()`,
      phoneAliases(phoneNumber)
    );
    const [rows] = await pool.execute(
      `SELECT ${MEMBERSHIP_SELECT_FIELDS},
              u.full_name AS customer_name, u.phone_number AS customer_phone,
              activated.full_name AS activated_by_name
       FROM customer_memberships cm
       INNER JOIN users u ON u.user_id = cm.customer_id
       LEFT JOIN users activated ON activated.user_id = cm.activated_by_stylist_id
       WHERE u.role = 'CUSTOMER' AND u.phone_number IN (?, ?, ?, ?)
       ORDER BY cm.membership_id DESC
       LIMIT 1`,
      phoneAliases(phoneNumber)
    );
    return res.json({
      membership: rows.length ? mapMembershipRow(rows[0]) : null
    });
  } catch (error) {
    console.error('Error fetching customer membership:', error);
    return res.status(500).json({ message: 'Gagal mengambil status membership.' });
  }
});

// GET /api/stylist/memberships - Pengajuan dan membership aktif untuk Capster
app.get('/api/stylist/memberships', requireStylist, async (_req, res) => {
  try {
    await pool.execute(
      `UPDATE customer_memberships
       SET status = 'EXPIRED'
       WHERE status = 'ACTIVE' AND expires_at <= UTC_TIMESTAMP()`
    );
    const [rows] = await pool.execute(
      `SELECT ${MEMBERSHIP_SELECT_FIELDS},
              u.full_name AS customer_name, u.phone_number AS customer_phone,
              activated.full_name AS activated_by_name
       FROM customer_memberships cm
       INNER JOIN users u ON u.user_id = cm.customer_id
       LEFT JOIN users activated ON activated.user_id = cm.activated_by_stylist_id
       WHERE cm.status IN ('PENDING', 'ACTIVE')
       ORDER BY CASE cm.status WHEN 'PENDING' THEN 0 ELSE 1 END,
                cm.requested_at DESC`
    );
    return res.json({ memberships: rows.map(mapMembershipRow) });
  } catch (error) {
    console.error('Error fetching stylist memberships:', error);
    return res.status(500).json({ message: 'Gagal mengambil daftar membership.' });
  }
});

// PATCH /api/memberships/:id/activate - Verifikasi pembayaran manual oleh Capster
app.patch('/api/memberships/:id/activate', requireStylist, async (req, res) => {
  const membershipId = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(membershipId) || membershipId <= 0) {
    return res.status(400).json({ message: 'ID membership tidak valid.' });
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT membership_id, status,
              EXISTS (
                SELECT 1
                FROM booking_sessions bundle_order
                WHERE bundle_order.membership_id = customer_memberships.membership_id
                  AND bundle_order.membership_purchase_amount > 0
              ) AS is_bundled
       FROM customer_memberships
       WHERE membership_id = ?
       LIMIT 1
       FOR UPDATE`,
      [membershipId]
    );
    if (rows.length === 0) {
      await connection.rollback();
      return res.status(404).json({ message: 'Pengajuan membership tidak ditemukan.' });
    }
    if (rows[0].status !== 'PENDING') {
      await connection.rollback();
      return res.status(409).json({
        message: `Membership berstatus ${rows[0].status} dan tidak dapat diaktifkan.`
      });
    }
    if (Number(rows[0].is_bundled) === 1) {
      await connection.rollback();
      return res.status(409).json({
        message:
          'Membership bundling aktif otomatis setelah Capster mengonfirmasi pembayaran booking.'
      });
    }

    await connection.execute(
      `UPDATE customer_memberships
       SET status = 'ACTIVE',
           activated_at = UTC_TIMESTAMP(),
           expires_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 30 DAY),
           activated_by_stylist_id = ?
       WHERE membership_id = ? AND status = 'PENDING'`,
      [req.stylist.userId, membershipId]
    );
    await connection.commit();

    const [updated] = await pool.execute(
      `SELECT ${MEMBERSHIP_SELECT_FIELDS},
              u.full_name AS customer_name, u.phone_number AS customer_phone,
              activated.full_name AS activated_by_name
       FROM customer_memberships cm
       INNER JOIN users u ON u.user_id = cm.customer_id
       LEFT JOIN users activated ON activated.user_id = cm.activated_by_stylist_id
       WHERE cm.membership_id = ?`,
      [membershipId]
    );
    return res.json({
      message: 'Pembayaran diverifikasi dan membership aktif selama 30 hari.',
      membership: mapMembershipRow(updated[0])
    });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    console.error('Error activating membership:', error);
    return res.status(500).json({ message: 'Gagal mengaktifkan membership.' });
  } finally {
    if (connection) connection.release();
  }
});

// GET /api/customer/hair-profile?phone=... - Preferensi terakhir yang diklaim Customer
app.get('/api/customer/hair-profile', async (req, res) => {
  const phoneNumber = normalizeIndonesianPhone(req.query.phone);
  if (!phoneNumber) {
    return res.status(400).json({ message: 'Nomor HP Indonesia tidak valid.' });
  }

  try {
    const [rows] = await pool.execute(
      `SELECT hp.preferred_style, hp.preference_notes, hp.updated_at,
              stylist.full_name AS updated_by_name
       FROM users u
       INNER JOIN customer_hair_profiles hp ON hp.customer_id = u.user_id
       LEFT JOIN users stylist ON stylist.user_id = hp.updated_by_stylist_id
       WHERE u.role = 'CUSTOMER' AND u.phone_number IN (?, ?, ?, ?)
       LIMIT 1`,
      phoneAliases(phoneNumber)
    );
    return res.json({
      profile: rows.length
        ? {
            preferred_style: rows[0].preferred_style || null,
            preference_notes: rows[0].preference_notes,
            updated_at: rows[0].updated_at,
            updated_by_name: rows[0].updated_by_name || null
          }
        : null
    });
  } catch (error) {
    console.error('Error fetching customer hair profile:', error);
    return res.status(500).json({ message: 'Gagal mengambil catatan gaya rambut.' });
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
    const hairStyleCode = sanitizeText(req.body?.hair_style_code, 40).toUpperCase() || 'CUSTOM';
    const useMembershipQuota = req.body?.use_membership_quota === true;
    const requestedMembershipId = Number.parseInt(req.body?.membership_id, 10);
    const requestedBundlePackageCode =
      sanitizeText(req.body?.membership_bundle_package_code, 24).toUpperCase();
    const bundleMembershipPackage = requestedBundlePackageCode
      ? getMembershipPackage(requestedBundlePackageCode)
      : null;
    const hasMembershipBundle = Boolean(requestedBundlePackageCode);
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

    if (!ALLOWED_HAIR_STYLE_CODES.has(hairStyleCode)) {
      return res.status(400).json({ message: 'Pilihan gaya rambut tidak valid.' });
    }

    if (hasMembershipBundle && !bundleMembershipPackage) {
      return res.status(400).json({ message: 'Paket bundling CampusCut Pass tidak valid.' });
    }
    if (hasMembershipBundle && useMembershipQuota) {
      return res.status(400).json({
        message: 'Pilih bundling membership atau kuota membership aktif, bukan keduanya.'
      });
    }
    if (hasMembershipBundle && !isMembershipEligibleService(serviceType)) {
      return res.status(400).json({
        message: 'Bundling CampusCut Pass hanya tersedia untuk layanan cukur.'
      });
    }

    if (
      useMembershipQuota &&
      (!Number.isInteger(requestedMembershipId) || requestedMembershipId <= 0)
    ) {
      return res.status(400).json({ message: 'Pilih membership aktif untuk memakai kuota.' });
    }
    if (useMembershipQuota && !isMembershipEligibleService(serviceType)) {
      return res.status(400).json({
        message: 'Kuota CampusCut Pass hanya dapat digunakan untuk layanan cukur.'
      });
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
    const preciseDistanceKm =
      serviceMode === 'HOME_SERVICE'
        ? selectedStylist.distance_km_precise
        : 0;
    const standardDeliveryFee =
      serviceMode === 'HOME_SERVICE'
        ? Math.max(MIN_DELIVERY_FEE, Math.round(distanceKm * RATE_PER_KM))
        : 0;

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

    const existingCustomer = await findUserByPhone(
      conn,
      customerPhone,
      hasMembershipBundle
    );
    if (existingCustomer && existingCustomer.role !== 'CUSTOMER') {
      await conn.rollback();
      return res.status(409).json({
        message:
          'Nomor WhatsApp ini sudah terdaftar pada akun Capster. Gunakan nomor Customer yang berbeda.'
      });
    }

    let customerId;
    if (existingCustomer) {
      customerId = existingCustomer.user_id;
    } else {
      const [userRes] = await conn.execute(
        `INSERT INTO users (full_name, phone_number, role) VALUES (?, ?, 'CUSTOMER')`,
        [customerName, customerPhone]
      );
      customerId = userRes.insertId;
    }

    let bundledMembershipId = null;
    if (bundleMembershipPackage) {
      await conn.execute(
        `UPDATE customer_memberships
         SET status = 'EXPIRED'
         WHERE customer_id = ? AND status = 'ACTIVE'
           AND expires_at IS NOT NULL AND expires_at <= UTC_TIMESTAMP()`,
        [customerId]
      );
      const [existingMemberships] = await conn.execute(
        `SELECT membership_id, status
         FROM customer_memberships
         WHERE customer_id = ? AND status IN ('PENDING', 'ACTIVE')
         ORDER BY membership_id DESC
         LIMIT 1
         FOR UPDATE`,
        [customerId]
      );
      if (existingMemberships.length > 0) {
        await conn.rollback();
        return res.status(409).json({
          error: 'MEMBERSHIP_ALREADY_EXISTS',
          message:
            existingMemberships[0].status === 'PENDING'
              ? 'Pengajuan membership Anda masih menunggu verifikasi pembayaran. Selesaikan atau hubungi Capster sebelum membuat bundling baru.'
              : 'Anda masih memiliki membership aktif dan dapat menggunakan kuota yang tersedia.'
        });
      }

      const [membershipInsert] = await conn.execute(
        `INSERT INTO customer_memberships (
           customer_id, package_code, package_name, package_price,
           quota_total, quota_remaining, status
         ) VALUES (?, ?, ?, ?, ?, ?, 'PENDING')`,
        [
          customerId,
          bundleMembershipPackage.code,
          bundleMembershipPackage.name,
          bundleMembershipPackage.price,
          bundleMembershipPackage.quota,
          bundleMembershipPackage.quota
        ]
      );
      bundledMembershipId = membershipInsert.insertId;
    }

    let activeMembership = null;
    if (useMembershipQuota) {
      const [membershipRows] = await conn.execute(
        `SELECT membership_id, package_code, quota_remaining, status,
                DATE_FORMAT(expires_at, '%Y-%m-%dT%H:%i:%sZ') AS expires_at
         FROM customer_memberships
         WHERE membership_id = ? AND customer_id = ?
         LIMIT 1
         FOR UPDATE`,
        [requestedMembershipId, customerId]
      );
      if (membershipRows.length !== 1 || !canRedeemMembership(membershipRows[0])) {
        await conn.rollback();
        return res.status(409).json({
          error: 'MEMBERSHIP_UNAVAILABLE',
          message: 'Membership tidak aktif, sudah kedaluwarsa, atau kuotanya habis.'
        });
      }
      activeMembership = membershipRows[0];
    }

    const charge = bundleMembershipPackage
      ? calculateBundledMembershipCharge({
          serviceMode,
          distanceKm: preciseDistanceKm,
          basePrice: BASE_SERVICE_PRICE,
          deliveryFee: standardDeliveryFee,
          packageCode: bundleMembershipPackage.code
        })
      : calculateMembershipCharge({
          serviceMode,
          distanceKm: preciseDistanceKm,
          basePrice: BASE_SERVICE_PRICE,
          deliveryFee: standardDeliveryFee,
          packageCode: activeMembership?.package_code,
          useQuota: Boolean(activeMembership)
        });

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
         scheduled_time, is_scheduled, service_type, hair_style_code,
         base_price, membership_discount, delivery_fee, membership_id,
         membership_purchase_amount, total_amount, payment_status
       ) VALUES (?, ?, ?, ?, FROM_UNIXTIME(?), 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        customerId,
        selectedStylist.stylist_id,
        locationId,
        selectedBooth.id,
        scheduledAt,
        serviceType,
        hairStyleCode,
        charge.basePrice,
        charge.membershipDiscount,
        charge.deliveryFee,
        activeMembership?.membership_id || bundledMembershipId,
        charge.membershipPurchaseAmount ?? 0,
        charge.totalPrice,
        charge.paymentStatus
      ]
    );

    const redeemedMembershipId = activeMembership?.membership_id || bundledMembershipId;
    if (redeemedMembershipId) {
      let quotaUpdate;
      if (activeMembership) {
        [quotaUpdate] = await conn.execute(
          `UPDATE customer_memberships
           SET quota_remaining = quota_remaining - 1
           WHERE membership_id = ? AND quota_remaining > 0
             AND status = 'ACTIVE' AND expires_at > UTC_TIMESTAMP()`,
          [redeemedMembershipId]
        );
      } else {
        [quotaUpdate] = await conn.execute(
          `UPDATE customer_memberships
           SET quota_remaining = quota_remaining - 1
           WHERE membership_id = ? AND quota_remaining > 0 AND status = 'PENDING'`,
          [redeemedMembershipId]
        );
      }
      if (quotaUpdate.affectedRows !== 1) {
        await conn.rollback();
        return res.status(409).json({
          error: 'MEMBERSHIP_UNAVAILABLE',
          message: 'Kuota membership baru saja habis. Perbarui status membership dan coba lagi.'
        });
      }
      await conn.execute(
        `INSERT INTO membership_redemptions
           (membership_id, booking_session_id, quota_amount, status)
         VALUES (?, ?, 1, 'REDEEMED')`,
        [redeemedMembershipId, sessionRes.insertId]
      );
    }

    await conn.commit();

    const [createdRows] = await pool.execute(
      `${ORDER_SELECT_SQL} WHERE bs.session_id = ? LIMIT 1`,
      [BASE_SERVICE_PRICE, BASE_SERVICE_PRICE, sessionRes.insertId]
    );

    const formattedOrder = mapOrderRow(createdRows[0]);
    formattedOrder.notes = notes || null;

    let createdMembership = null;
    if (bundledMembershipId) {
      const [membershipRows] = await pool.execute(
        `SELECT ${MEMBERSHIP_SELECT_FIELDS},
                u.full_name AS customer_name, u.phone_number AS customer_phone,
                activated.full_name AS activated_by_name
         FROM customer_memberships cm
         INNER JOIN users u ON u.user_id = cm.customer_id
         LEFT JOIN users activated ON activated.user_id = cm.activated_by_stylist_id
         WHERE cm.membership_id = ?`,
        [bundledMembershipId]
      );
      createdMembership = mapMembershipRow(membershipRows[0]);
    }

    res.status(201).json({
      message: 'Pesanan berhasil dibuat.',
      order: formattedOrder,
      membership: createdMembership,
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
  let connection;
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

    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [existingRows] = await connection.execute(
      `SELECT session_id AS id, stylist_id, payment_status AS status,
              membership_id, membership_purchase_amount, total_amount
       FROM booking_sessions
       WHERE session_id = ?
       LIMIT 1
       FOR UPDATE`,
      [orderId]
    );

    if (existingRows.length === 0) {
      await connection.rollback();
      return res.status(404).json({ message: 'Pesanan tidak ditemukan.' });
    }
    if (Number(existingRows[0].stylist_id) !== req.stylist.userId) {
      await connection.rollback();
      return res.status(404).json({ message: 'Pesanan tidak ditemukan.' });
    }

    const currentStatus = existingRows[0].status;
    const canCancelQuotaPaidOrder = canCancelPaidMembershipBooking({
      currentStatus,
      nextStatus,
      membershipId: existingRows[0].membership_id,
      totalAmount: existingRows[0].total_amount
    });
    if (
      currentStatus !== 'PENDING' &&
      currentStatus !== nextStatus &&
      !canCancelQuotaPaidOrder
    ) {
      await connection.rollback();
      return res.status(409).json({
        message: `Pesanan berstatus ${currentStatus} tidak dapat diubah ke ${nextStatus}.`
      });
    }

    if (
      nextStatus === 'CANCELLED' &&
      (currentStatus === 'PENDING' || canCancelQuotaPaidOrder)
    ) {
      const [redemptions] = await connection.execute(
        `SELECT redemption_id, membership_id, quota_amount
         FROM membership_redemptions
         WHERE booking_session_id = ? AND status = 'REDEEMED'
         LIMIT 1
         FOR UPDATE`,
        [orderId]
      );
      if (redemptions.length > 0) {
        await connection.execute(
          `UPDATE customer_memberships
           SET quota_remaining = LEAST(quota_total, quota_remaining + ?)
           WHERE membership_id = ?`,
          [redemptions[0].quota_amount, redemptions[0].membership_id]
        );
        await connection.execute(
          `UPDATE membership_redemptions
           SET status = 'RESTORED', restored_at = UTC_TIMESTAMP()
           WHERE redemption_id = ? AND status = 'REDEEMED'`,
          [redemptions[0].redemption_id]
        );
      }
    }

    const membershipLifecycleAction = getBundledMembershipLifecycleAction({
      currentStatus,
      nextStatus,
      membershipPurchaseAmount: existingRows[0].membership_purchase_amount
    });
    if (membershipLifecycleAction === 'ACTIVATE') {
      const membershipId = Number(existingRows[0].membership_id);
      if (!Number.isInteger(membershipId) || membershipId <= 0) {
        await connection.rollback();
        return res.status(409).json({
          message: 'Data membership untuk booking bundling tidak ditemukan.'
        });
      }

      const [membershipRows] = await connection.execute(
        `SELECT membership_id, status
         FROM customer_memberships
         WHERE membership_id = ?
         LIMIT 1
         FOR UPDATE`,
        [membershipId]
      );
      if (membershipRows.length !== 1 || membershipRows[0].status !== 'PENDING') {
        await connection.rollback();
        return res.status(409).json({
          message: 'Membership bundling tidak lagi menunggu pembayaran dan tidak dapat diaktifkan.'
        });
      }

      const [activation] = await connection.execute(
        `UPDATE customer_memberships
         SET status = 'ACTIVE',
             activated_at = UTC_TIMESTAMP(),
             expires_at = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 30 DAY),
             activated_by_stylist_id = ?
         WHERE membership_id = ? AND status = 'PENDING'`,
        [req.stylist.userId, membershipId]
      );
      if (activation.affectedRows !== 1) {
        await connection.rollback();
        return res.status(409).json({
          message: 'Membership bundling berubah saat pembayaran dikonfirmasi. Muat ulang data.'
        });
      }
    }

    if (
      membershipLifecycleAction === 'EXPIRE' &&
      existingRows[0].membership_id
    ) {
      await connection.execute(
        `UPDATE customer_memberships
         SET status = 'EXPIRED'
         WHERE membership_id = ? AND status = 'PENDING'`,
        [existingRows[0].membership_id]
      );
    }

    await connection.execute(
      'UPDATE booking_sessions SET payment_status = ? WHERE session_id = ?',
      [nextStatus, orderId]
    );
    await connection.commit();

    const [updatedRows] = await pool.execute(
      `${ORDER_SELECT_SQL} WHERE bs.session_id = ? LIMIT 1`,
      [BASE_SERVICE_PRICE, BASE_SERVICE_PRICE, orderId]
    );

    res.json({
      message: `Status pesanan diperbarui menjadi ${nextStatus}.`,
      order: mapOrderRow(updatedRows[0])
    });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    console.error('Error updating order status:', error);
    res.status(500).json({ message: 'Gagal memperbarui status pesanan.' });
  } finally {
    if (connection) connection.release();
  }
});

// PATCH /api/orders/:id/hair-profile - Update preferensi customer oleh Capster pemilik order
app.patch('/api/orders/:id/hair-profile', requireStylist, async (req, res) => {
  const orderId = Number.parseInt(req.params.id, 10);
  const preferredStyleCode =
    sanitizeText(req.body?.preferred_style_code, 40).toUpperCase() || 'CUSTOM';
  const preferenceNotes = sanitizeText(req.body?.preference_notes, 500);

  if (!Number.isInteger(orderId) || orderId <= 0) {
    return res.status(400).json({ message: 'ID pesanan tidak valid.' });
  }
  if (!ALLOWED_HAIR_STYLE_CODES.has(preferredStyleCode) || preferenceNotes.length < 2) {
    return res.status(400).json({
      message: 'Pilih gaya yang valid dan isi catatan preferensi minimal 2 karakter.'
    });
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [orders] = await connection.execute(
      `SELECT session_id, customer_id, stylist_id
       FROM booking_sessions
       WHERE session_id = ?
       LIMIT 1
       FOR UPDATE`,
      [orderId]
    );
    if (orders.length === 0 || Number(orders[0].stylist_id) !== req.stylist.userId) {
      await connection.rollback();
      return res.status(404).json({ message: 'Pesanan tidak ditemukan.' });
    }

    await connection.execute(
      `INSERT INTO customer_hair_profiles (
         customer_id, preferred_style, preference_notes,
         last_order_session_id, updated_by_stylist_id
       ) VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         preferred_style = VALUES(preferred_style),
         preference_notes = VALUES(preference_notes),
         last_order_session_id = VALUES(last_order_session_id),
         updated_by_stylist_id = VALUES(updated_by_stylist_id),
         updated_at = CURRENT_TIMESTAMP`,
      [
        orders[0].customer_id,
        HAIR_STYLES[preferredStyleCode],
        preferenceNotes,
        orderId,
        req.stylist.userId
      ]
    );
    await connection.commit();

    const [updatedRows] = await pool.execute(
      `${ORDER_SELECT_SQL} WHERE bs.session_id = ? LIMIT 1`,
      [BASE_SERVICE_PRICE, BASE_SERVICE_PRICE, orderId]
    );
    return res.json({
      message: 'Catatan gaya pelanggan berhasil diperbarui.',
      order: mapOrderRow(updatedRows[0])
    });
  } catch (error) {
    if (connection) await connection.rollback().catch(() => {});
    console.error('Error updating customer hair profile:', error);
    return res.status(500).json({ message: 'Gagal memperbarui catatan gaya pelanggan.' });
  } finally {
    if (connection) connection.release();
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