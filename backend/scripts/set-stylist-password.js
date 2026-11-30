const {
  hashNumericPassword,
  normalizeIndonesianPhone,
  phoneAliases
} = require('../auth');
const { pool } = require('../config/db');
const { promptHidden } = require('./terminalPrompt');

async function main() {
  const phone = normalizeIndonesianPhone(process.argv[2] || '');
  if (!phone) {
    throw new Error('Pemakaian: node scripts/set-stylist-password.js <nomor-hp-capster>');
  }

  const password = await promptHidden('Password angka baru (8-64 digit): ');
  const confirmation = await promptHidden('Ulangi password: ');
  if (password !== confirmation) throw new Error('Password tidak cocok.');

  const aliases = phoneAliases(phone);
  const [users] = await pool.execute(
    `SELECT user_id
     FROM users
     WHERE role = 'STYLIST' AND phone_number IN (?, ?, ?, ?)
     LIMIT 2`,
    aliases
  );
  if (users.length !== 1) {
    throw new Error(
      users.length === 0
        ? 'Akun STYLIST dengan nomor tersebut tidak ditemukan.'
        : 'Nomor tersebut cocok dengan lebih dari satu akun STYLIST.'
    );
  }

  const passwordHash = await hashNumericPassword(password);
  await pool.execute(
    'UPDATE users SET access_pin_hash = ? WHERE user_id = ? AND role = \'STYLIST\'',
    [passwordHash, users[0].user_id]
  );
  console.log('Password capster berhasil disetel; password tidak disimpan sebagai teks.');
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
