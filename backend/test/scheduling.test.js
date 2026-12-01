const test = require('node:test');
const assert = require('node:assert/strict');
const {
  MAX_MYSQL_TIMESTAMP_SECONDS,
  createSlots,
  getAvailableStylistIds,
  getJakartaDateParts,
  getJakartaDayBounds,
  hasBookingOverlap,
  isValidSlot,
  parseBoothHours,
  wibDateTimeToEpochSeconds
} = require('../scheduling');

test('parses booth hours and rejects invalid ranges', () => {
  assert.deepEqual(parseBoothHours('09:00 - 20:00 WIB'), { open: 540, close: 1200 });
  assert.throws(() => parseBoothHours('09.00 - 20.00 WIB'));
  assert.throws(() => parseBoothHours('20:00 - 09:00 WIB'));
});

test('generates 30-minute WIB starts with 60-minute occupancy before closing', () => {
  const now = Date.parse('2026-11-29T00:00:00Z');
  const slots = createSlots('2026-11-30', '09:00 - 11:00 WIB', now);
  assert.deepEqual(
    slots.map((slot) => slot.label),
    ['09.00 WIB', '09.30 WIB', '10.00 WIB']
  );
  assert.equal(slots[0].scheduled_at, Date.parse('2026-11-30T02:00:00Z') / 1000);
  assert.equal(slots[0].ends_at - slots[0].scheduled_at, 3600);
  assert.equal(slots.at(-1).ends_at, Date.parse('2026-11-30T04:00:00Z') / 1000);
});

test('omits past starts and validates only exact future slot starts', () => {
  const now = Date.parse('2026-11-30T02:45:00Z');
  const slots = createSlots('2026-11-30', '09:00 - 11:00 WIB', now);
  const tenOClock = Date.parse('2026-11-30T03:00:00Z') / 1000;
  assert.deepEqual(slots.map((slot) => slot.label), ['10.00 WIB']);
  assert.equal(isValidSlot(tenOClock, '2026-11-30', '09:00 - 11:00 WIB', now), true);
  assert.equal(
    isValidSlot(tenOClock + 1800, '2026-11-30', '09:00 - 11:00 WIB', now),
    false
  );
  assert.equal(getJakartaDateParts(tenOClock * 1000).date, '2026-11-30');
});

test('detects overlapping active bookings but ignores cancelled bookings', () => {
  const start = Date.parse('2026-11-30T02:30:00Z') / 1000;
  assert.equal(
    hasBookingOverlap(start, [{ scheduled_at: start - 1800, status: 'PENDING' }]),
    true
  );
  assert.equal(
    hasBookingOverlap(start, [{ scheduled_at: start - 3600, status: 'PAID' }]),
    false
  );
  assert.equal(
    hasBookingOverlap(start, [{ scheduled_at: start - 1800, status: 'CANCELLED' }]),
    false
  );
});

test('filters available Capsters independently for the requested slot', () => {
  const start = Date.parse('2026-11-30T02:30:00Z') / 1000;
  const available = getAvailableStylistIds(
    start,
    [1, 2, 3],
    [
      { stylist_id: 1, scheduled_at: start - 1800, status: 'PENDING' },
      { stylist_id: 2, scheduled_at: start - 1800, status: 'CANCELLED' }
    ]
  );
  assert.deepEqual(available, [2, 3]);
});

test('converts Jakarta day boundaries and accepts a close at midnight', () => {
  assert.deepEqual(getJakartaDayBounds('2026-11-30'), {
    start: Date.parse('2026-11-29T17:00:00Z') / 1000,
    end: Date.parse('2026-11-30T17:00:00Z') / 1000
  });
  assert.equal(wibDateTimeToEpochSeconds('2026-11-30', 1440), Date.parse('2026-11-30T17:00:00Z') / 1000);
  const midnightSlots = createSlots(
    '2026-11-30',
    '22:00 - 24:00 WIB',
    Date.parse('2026-11-29T00:00:00Z')
  );
  assert.equal(midnightSlots.length, 3);
  assert.equal(midnightSlots.at(-1).ends_at, Date.parse('2026-11-30T17:00:00Z') / 1000);
});

test('rejects dates and slots outside MySQL TIMESTAMP range', () => {
  assert.throws(() => getJakartaDayBounds('2038-01-19'), /MySQL TIMESTAMP/);
  assert.equal(
    isValidSlot(
      MAX_MYSQL_TIMESTAMP_SECONDS + 1,
      '2038-01-19',
      '09:00 - 20:00 WIB'
    ),
    false
  );
});
