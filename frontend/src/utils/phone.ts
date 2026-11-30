export function normalizeIndonesianPhone(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || !/^\+?[0-9\s()-]+$/.test(trimmed)) return null;

  let digits = trimmed.replace(/\D/g, '');
  if (digits.startsWith('0')) {
    digits = `62${digits.slice(1)}`;
  } else if (digits.startsWith('8')) {
    digits = `62${digits}`;
  }

  return /^628\d{7,11}$/.test(digits) ? digits : null;
}
