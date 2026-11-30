const crypto = require('crypto');
const { promisify } = require('util');

const scrypt = promisify(crypto.scrypt);

function normalizeIndonesianPhone(rawPhone) {
  if (typeof rawPhone !== 'string') return null;

  const value = rawPhone.trim();
  if (!value || !/^\+?[0-9\s()-]+$/.test(value)) return null;

  let digits = value.replace(/\D/g, '');
  if (digits.startsWith('0')) {
    digits = `62${digits.slice(1)}`;
  } else if (digits.startsWith('8')) {
    digits = `62${digits}`;
  }

  return /^628\d{7,11}$/.test(digits) ? digits : null;
}

function phoneAliases(normalizedPhone) {
  return [
    normalizedPhone,
    `+${normalizedPhone}`,
    `0${normalizedPhone.slice(2)}`,
    normalizedPhone.slice(2)
  ];
}

async function hashNumericPassword(password) {
  if (typeof password !== 'string' || !/^\d{8,64}$/.test(password)) {
    throw new Error('Password angka harus terdiri dari 8 sampai 64 digit.');
  }

  const salt = crypto.randomBytes(16);
  const derivedKey = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${derivedKey.toString('hex')}`;
}

async function verifyNumericPassword(password, storedHash) {
  if (typeof password !== 'string' || !/^\d{8,64}$/.test(password)) return false;
  if (typeof storedHash !== 'string') return false;

  const [algorithm, saltHex, keyHex] = storedHash.split('$');
  if (
    algorithm !== 'scrypt' ||
    !/^[a-f0-9]{32}$/i.test(saltHex || '') ||
    !/^[a-f0-9]{128}$/i.test(keyHex || '')
  ) {
    return false;
  }

  const expectedKey = Buffer.from(keyHex, 'hex');
  const actualKey = await scrypt(password, Buffer.from(saltHex, 'hex'), expectedKey.length);
  return crypto.timingSafeEqual(actualKey, expectedKey);
}

async function matchStylistByPassword(candidates, password, dummyHash) {
  const users = Array.isArray(candidates) ? candidates : [];
  const matchingUsers = [];

  if (users.length === 0) {
    await verifyNumericPassword(password, dummyHash);
    return null;
  }

  for (const user of users) {
    const storedHash = user.access_pin_hash || dummyHash;
    const passwordMatches = await verifyNumericPassword(password, storedHash);
    if (user.access_pin_hash && passwordMatches) matchingUsers.push(user);
  }

  return matchingUsers.length === 1 ? matchingUsers[0] : null;
}

module.exports = {
  hashNumericPassword,
  matchStylistByPassword,
  normalizeIndonesianPhone,
  phoneAliases,
  verifyNumericPassword
};
