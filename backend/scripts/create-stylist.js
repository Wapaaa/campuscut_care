const {
  hashNumericPassword,
  normalizeIndonesianPhone,
  phoneAliases
} = require('../auth');
const { pool } = require('../config/db');
const { promptHidden, promptLine } = require('./terminalPrompt');

async function main() {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
    throw new Error('Jalankan skrip ini dari terminal interaktif.');
  }

  const fullName = await promptLine('Nama lengkap Capster: ');
  if (fullName.length < 2 || fullName.length > 100) {
    throw new Error('Nama Capster harus terdiri dari 2 sampai 100 karakter.');
  }

  const phone = normalizeIndonesianPhone(await promptLine('Nomor HP Capster: '));
  if (!phone) {
    throw new Error('Nomor HP Indonesia tidak valid.');
  }

  const [stylistCountRows] = await pool.execute(
    "SELECT COUNT(*) AS total FROM users WHERE role = 'STYLIST'"
  );
  if (Number(stylistCountRows[0].total) >= 3) {
    throw new Error('Target tiga akun Capster sudah terpenuhi.');
  }

  const [booths] = await pool.execute(
    `SELECT b.id, b.name
     FROM booths b
     INNER JOIN popup_booths pb ON pb.booth_id = b.id AND pb.status = 'ACTIVE'
     LEFT JOIN stylist_booths sb ON sb.booth_id = b.id
     WHERE b.is_active = 1 AND sb.booth_id IS NULL
     ORDER BY b.id ASC`
  );
  if (booths.length === 0) {
    throw new Error('Tidak ada booth aktif yang belum memiliki Capster.');
  }

  console.log('Booth aktif yang belum memiliki Capster:');
  for (const booth of booths) {
    console.log(`  ${booth.id}: ${booth.name}`);
  }
  const boothId = Number.parseInt(await promptLine('ID booth tugas Capster ini: '), 10);
  if (!booths.some((booth) => Number(booth.id) === boothId)) {
    throw new Error('Pilih ID booth aktif yang belum memiliki Capster.');
  }

  const password = await promptHidden('Password angka baru (8-64 digit): ');
  const confirmation = await promptHidden('Ulangi password: ');
  if (password !== confirmation) {
    throw new Error('Password tidak cocok.');
  }
  const passwordHash = await hashNumericPassword(password);

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [existingUsers] = await connection.execute(
      'SELECT user_id FROM users WHERE phone_number IN (?, ?, ?, ?) LIMIT 1',
      phoneAliases(phone)
    );
    if (existingUsers.length > 0) {
      throw new Error('Nomor HP sudah terdaftar pada akun lain.');
    }

    const [existingNames] = await connection.execute(
      `SELECT user_id FROM users
       WHERE role = 'STYLIST' AND LOWER(TRIM(full_name)) = LOWER(?)
       LIMIT 1`,
      [fullName]
    );
    if (existingNames.length > 0) {
      throw new Error('Nama Capster sudah digunakan. Gunakan nama yang unik untuk login.');
    }

    const [lockedBooths] = await connection.execute(
      `SELECT b.id
       FROM booths b
       INNER JOIN popup_booths pb ON pb.booth_id = b.id AND pb.status = 'ACTIVE'
       LEFT JOIN stylist_booths sb ON sb.booth_id = b.id
       WHERE b.id = ? AND b.is_active = 1 AND sb.booth_id IS NULL
       FOR UPDATE`,
      [boothId]
    );
    if (lockedBooths.length !== 1) {
      throw new Error('Booth baru saja ditugaskan ke Capster lain; jalankan ulang skrip.');
    }

    const [userResult] = await connection.execute(
      `INSERT INTO users (full_name, phone_number, role, access_pin_hash)
       VALUES (?, ?, 'STYLIST', ?)`,
      [fullName, phone, passwordHash]
    );
    await connection.execute(
      'INSERT INTO stylist_booths (stylist_id, booth_id) VALUES (?, ?)',
      [userResult.insertId, boothId]
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    if (error.code === 'ER_DUP_ENTRY') {
      throw new Error('Nomor HP, nama, atau booth sudah digunakan akun lain.');
    }
    throw error;
  } finally {
    connection.release();
  }

  console.log('Akun Capster berhasil dibuat dan ditugaskan ke booth. Password tersimpan sebagai hash.');
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
