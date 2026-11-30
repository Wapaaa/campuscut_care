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

  const password = await promptHidden('Password angka baru (8-64 digit): ');
  const confirmation = await promptHidden('Ulangi password: ');
  if (password !== confirmation) {
    throw new Error('Password tidak cocok.');
  }
  const passwordHash = await hashNumericPassword(password);

  const [existingUsers] = await pool.execute(
    'SELECT user_id FROM users WHERE phone_number IN (?, ?, ?, ?) LIMIT 1',
    phoneAliases(phone)
  );
  if (existingUsers.length > 0) {
    throw new Error('Nomor HP sudah terdaftar pada akun lain.');
  }

  try {
    await pool.execute(
      `INSERT INTO users (full_name, phone_number, role, access_pin_hash)
       VALUES (?, ?, 'STYLIST', ?)`,
      [fullName, phone, passwordHash]
    );
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      throw new Error('Nomor HP sudah terdaftar pada akun lain.');
    }
    throw error;
  }

  console.log('Akun Capster berhasil dibuat dan password tersimpan sebagai hash.');
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
