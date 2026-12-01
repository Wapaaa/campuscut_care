const {
  normalizeIndonesianPhone,
  phoneAliases
} = require('../auth');
const { pool } = require('../config/db');
const { promptLine } = require('./terminalPrompt');

async function main() {
  if (!process.stdin.isTTY) {
    throw new Error('Jalankan skrip ini dari terminal interaktif.');
  }

  const phone = normalizeIndonesianPhone(process.argv[2] || '');
  if (!phone) {
    throw new Error('Pemakaian: node scripts/assign-stylist-booth.js <nomor-hp-capster>');
  }

  const [stylists] = await pool.execute(
    `SELECT user_id, full_name
     FROM users
     WHERE role = 'STYLIST'
       AND access_pin_hash IS NOT NULL
       AND access_pin_hash <> ''
       AND phone_number IN (?, ?, ?, ?)
     LIMIT 2`,
    phoneAliases(phone)
  );
  if (stylists.length !== 1) {
    throw new Error(
      stylists.length === 0
        ? 'Akun Capster siap login dengan nomor tersebut tidak ditemukan.'
        : 'Nomor tersebut cocok dengan lebih dari satu akun Capster.'
    );
  }

  const [currentAssignments] = await pool.execute(
    `SELECT sb.booth_id, b.name
     FROM stylist_booths sb
     INNER JOIN booths b ON b.id = sb.booth_id
     WHERE sb.stylist_id = ?`,
    [stylists[0].user_id]
  );
  if (currentAssignments.length > 0) {
    throw new Error(
      `${stylists[0].full_name} sudah ditugaskan ke booth ${currentAssignments[0].booth_id} (${currentAssignments[0].name}).`
    );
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

  console.log(`Tentukan booth tugas untuk ${stylists[0].full_name}:`);
  for (const booth of booths) {
    console.log(`  ${booth.id}: ${booth.name}`);
  }
  const boothId = Number.parseInt(await promptLine('ID booth tugas: '), 10);
  if (!booths.some((booth) => Number(booth.id) === boothId)) {
    throw new Error('Pilih ID booth aktif yang belum memiliki Capster.');
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [lockedStylists] = await connection.execute(
      `SELECT user_id
       FROM users
       WHERE user_id = ? AND role = 'STYLIST'
         AND access_pin_hash IS NOT NULL AND access_pin_hash <> ''
       FOR UPDATE`,
      [stylists[0].user_id]
    );
    const [lockedBooths] = await connection.execute(
      `SELECT b.id
       FROM booths b
       INNER JOIN popup_booths pb ON pb.booth_id = b.id AND pb.status = 'ACTIVE'
       LEFT JOIN stylist_booths sb ON sb.booth_id = b.id
       WHERE b.id = ? AND b.is_active = 1 AND sb.booth_id IS NULL
       FOR UPDATE`,
      [boothId]
    );
    if (lockedStylists.length !== 1 || lockedBooths.length !== 1) {
      throw new Error('Akun atau booth baru saja berubah. Muat ulang dan jalankan ulang skrip.');
    }

    await connection.execute(
      'INSERT INTO stylist_booths (stylist_id, booth_id) VALUES (?, ?)',
      [stylists[0].user_id, boothId]
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    if (error.code === 'ER_DUP_ENTRY') {
      throw new Error('Akun Capster atau booth sudah ditugaskan.');
    }
    throw error;
  } finally {
    connection.release();
  }

  console.log(`${stylists[0].full_name} berhasil ditugaskan ke booth ${boothId}.`);
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
