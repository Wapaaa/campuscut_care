const test = require('node:test');
const assert = require('node:assert/strict');
const {
  hashNumericPassword,
  matchStylistByPassword,
  normalizeIndonesianPhone,
  phoneAliases,
  verifyNumericPassword
} = require('../auth');

test('normalizes local and international Indonesian mobile numbers', () => {
  assert.equal(normalizeIndonesianPhone('0897 8797 305'), '628978797305');
  assert.equal(normalizeIndonesianPhone('+62 (897) 8797-305'), '628978797305');
  assert.equal(normalizeIndonesianPhone('628978797305'), '628978797305');
  assert.equal(normalizeIndonesianPhone('0899-1234-5678'), '6289912345678');
  assert.equal(normalizeIndonesianPhone('6289912345678'), '6289912345678');
  assert.deepEqual(
    phoneAliases(normalizeIndonesianPhone('0899-1234-5678')),
    phoneAliases(normalizeIndonesianPhone('6289912345678'))
  );
});

test('rejects invalid or non-Indonesian mobile phone input', () => {
  assert.equal(normalizeIndonesianPhone('hello 08978797305'), null);
  assert.equal(normalizeIndonesianPhone('+1 202 555 0145'), null);
  assert.equal(normalizeIndonesianPhone('0812'), null);
});

test('numeric password hash verifies only the matching password', async () => {
  const storedHash = await hashNumericPassword('48392017');
  assert.match(storedHash, /^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/);
  assert.equal(await verifyNumericPassword('48392017', storedHash), true);
  assert.equal(await verifyNumericPassword('48392018', storedHash), false);
  assert.equal(await verifyNumericPassword('1234567', storedHash), false);
  assert.equal(await verifyNumericPassword('1'.repeat(65), storedHash), false);
  await assert.rejects(() => hashNumericPassword('1234567'));
  await assert.rejects(() => hashNumericPassword('1'.repeat(65)));
  const maxLengthHash = await hashNumericPassword('1'.repeat(64));
  assert.equal(await verifyNumericPassword('1'.repeat(64), maxLengthHash), true);
});

test('matches a stylist by name candidate and password without ambiguity', async () => {
  const firstUser = {
    user_id: 1,
    full_name: 'Rani Capster',
    access_pin_hash: await hashNumericPassword('48392017')
  };
  const secondUser = {
    user_id: 2,
    full_name: 'Rani Capster',
    access_pin_hash: await hashNumericPassword('92837465')
  };
  const dummyHash = await hashNumericPassword('11223344');

  assert.equal(
    await matchStylistByPassword([firstUser, secondUser], '92837465', dummyHash),
    secondUser
  );
  assert.equal(
    await matchStylistByPassword([firstUser, secondUser], '12345678', dummyHash),
    null
  );
  assert.equal(
    await matchStylistByPassword(
      [
        firstUser,
        { user_id: 3, full_name: 'Rani Capster', access_pin_hash: firstUser.access_pin_hash }
      ],
      '48392017',
      dummyHash
    ),
    null
  );
  assert.equal(await matchStylistByPassword([], '12345678', dummyHash), null);
});

test('provides legacy phone formats for lookups without changing stored data', () => {
  assert.deepEqual(phoneAliases('628978797305'), [
    '628978797305',
    '+628978797305',
    '08978797305',
    '8978797305'
  ]);
});
