const TIME_ZONE = 'Asia/Jakarta';
const WIB_OFFSET_MINUTES = 7 * 60;
const SLOT_STEP_MINUTES = 30;
const SLOT_DURATION_SECONDS = 60 * 60;
const MAX_MYSQL_TIMESTAMP_SECONDS = 2_147_483_647;

const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
});

function parseDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return parsed.toISOString().slice(0, 10) === date ? parsed : null;
}

function parseBoothHours(openHours) {
  const match =
    typeof openHours === 'string' &&
    openHours.match(/^\s*(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\s*WIB\s*$/i);
  if (!match) throw new Error('Format jam booth harus HH:mm - HH:mm WIB.');

  const openHour = Number(match[1]);
  const openMinute = Number(match[2]);
  const closeHour = Number(match[3]);
  const closeMinute = Number(match[4]);
  if (
    openHour < 0 ||
    openHour > 23 ||
    closeHour < 0 ||
    closeHour > 24 ||
    openMinute < 0 ||
    openMinute > 59 ||
    closeMinute < 0 ||
    closeMinute > 59 ||
    (closeHour === 24 && closeMinute !== 0)
  ) {
    throw new Error('Jam booth mengandung waktu yang tidak valid.');
  }

  const open = openHour * 60 + openMinute;
  const close = closeHour * 60 + closeMinute;
  if (close <= open) throw new Error('Jam tutup booth harus setelah jam buka.');
  return { open, close };
}

function getJakartaDateParts(epochMs) {
  const parts = Object.fromEntries(
    dateFormatter.formatToParts(new Date(epochMs)).map((part) => [part.type, part.value])
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
    minute: Number(parts.minute)
  };
}

function wibDateTimeToEpochSeconds(date, minutes) {
  const parsedDate = parseDate(date);
  if (!parsedDate || !Number.isInteger(minutes) || minutes < 0 || minutes > 1440) {
    return null;
  }

  const dayStartUtc = Date.UTC(
    parsedDate.getUTCFullYear(),
    parsedDate.getUTCMonth(),
    parsedDate.getUTCDate()
  );
  return Math.floor((dayStartUtc + (minutes - WIB_OFFSET_MINUTES) * 60_000) / 1000);
}

function formatWibSlot(epochSeconds) {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).format(new Date(epochSeconds * 1000));
}

function createSlots(date, openHours, nowMs = Date.now()) {
  const parsedDate = parseDate(date);
  if (!parsedDate) throw new Error('Tanggal harus berformat YYYY-MM-DD.');

  const { open, close } = parseBoothHours(openHours);
  const todayInJakarta = getJakartaDateParts(nowMs).date;
  if (date < todayInJakarta) return [];

  const slots = [];
  for (
    let startMinute = open;
    startMinute + SLOT_STEP_MINUTES <= close;
    startMinute += SLOT_STEP_MINUTES
  ) {
    if (startMinute + SLOT_DURATION_SECONDS / 60 > close) continue;
    const scheduledAt = wibDateTimeToEpochSeconds(date, startMinute);
    if (scheduledAt * 1000 <= nowMs) continue;

    slots.push({
      scheduled_at: scheduledAt,
      ends_at: scheduledAt + SLOT_DURATION_SECONDS,
      label: `${formatWibSlot(scheduledAt)} WIB`
    });
  }
  return slots;
}

function isValidSlot(scheduledAt, date, openHours, nowMs = Date.now()) {
  if (
    !Number.isSafeInteger(scheduledAt) ||
    scheduledAt <= 0 ||
    scheduledAt > MAX_MYSQL_TIMESTAMP_SECONDS
  ) {
    return false;
  }
  const scheduledDate = getJakartaDateParts(scheduledAt * 1000).date;
  if (scheduledDate !== date) return false;
  return createSlots(date, openHours, nowMs).some(
    (slot) => slot.scheduled_at === scheduledAt
  );
}

function hasBookingOverlap(scheduledAt, existingBookings) {
  const requestedEnd = scheduledAt + SLOT_DURATION_SECONDS;
  return existingBookings.some((booking) => {
    if (!['PENDING', 'PAID'].includes(booking.status)) return false;
    const existingStart = Number(booking.scheduled_at);
    return (
      Number.isSafeInteger(existingStart) &&
      existingStart < requestedEnd &&
      existingStart + SLOT_DURATION_SECONDS > scheduledAt
    );
  });
}

function getAvailableStylistIds(scheduledAt, stylistIds, bookings) {
  return stylistIds.filter((stylistId) =>
    !hasBookingOverlap(
      scheduledAt,
      bookings.filter((booking) => booking.stylist_id === stylistId)
    )
  );
}

function getJakartaDayBounds(date) {
  if (!parseDate(date)) throw new Error('Tanggal harus berformat YYYY-MM-DD.');
  const start = wibDateTimeToEpochSeconds(date, 0);
  const end = wibDateTimeToEpochSeconds(date, 1440);
  if (end > MAX_MYSQL_TIMESTAMP_SECONDS) {
    throw new Error('Tanggal melewati batas waktu yang didukung MySQL TIMESTAMP.');
  }
  return {
    start,
    end
  };
}

module.exports = {
  MAX_MYSQL_TIMESTAMP_SECONDS,
  SLOT_DURATION_SECONDS,
  createSlots,
  getJakartaDateParts,
  getJakartaDayBounds,
  getAvailableStylistIds,
  hasBookingOverlap,
  isValidSlot,
  parseBoothHours,
  wibDateTimeToEpochSeconds
};
