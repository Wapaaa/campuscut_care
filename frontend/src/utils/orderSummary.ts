import type { Order } from '../types';
import { formatRupiah } from './geo';
import { normalizeIndonesianPhone } from './phone';

export const BUSINESS_WHATSAPP_NUMBER = '628978797305';

export function formatWibDateTime(scheduledAt: number | null): string {
  if (!Number.isSafeInteger(scheduledAt) || !scheduledAt || scheduledAt <= 0) {
    return 'Belum ditentukan';
  }
  const formatted = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    dateStyle: 'medium',
    timeStyle: 'short',
    hourCycle: 'h23'
  }).format(new Date(scheduledAt * 1000));
  return `${formatted} WIB`;
}

function formatCoordinates(latitude: number | null, longitude: number | null): string | null {
  if (
    typeof latitude !== 'number' ||
    typeof longitude !== 'number' ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude)
  ) {
    return null;
  }
  return `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
}

export function formatOrderSummary(order: Order): string {
  const mode = order.service_mode === 'HOME_SERVICE' ? 'Home-Service' : 'Pop-Up Booth';
  const lines = [
    'RINGKASAN PESANAN CAMPUSCUT & CARE',
    `Kode pesanan: ${order.order_code}`,
    `Customer: ${order.customer_name}`,
    `No. HP: ${order.customer_phone}`,
    `Mode layanan: ${mode}`,
    `Jenis layanan: ${order.service_type}`,
    `Gaya rambut: ${order.hair_style || 'Custom / Konsultasi di Tempat'}`,
    `Booth: ${order.booth_name}`,
    `Koordinat booth: ${formatCoordinates(order.booth_latitude, order.booth_longitude) || 'Tidak tersedia'}`
  ];

  if (order.service_mode === 'HOME_SERVICE') {
    const customerCoordinates = formatCoordinates(
      order.customer_latitude,
      order.customer_longitude
    );
    if (customerCoordinates) lines.push(`Koordinat Customer: ${customerCoordinates}`);
    if (order.address_detail) lines.push(`Alamat/patokan: ${order.address_detail}`);
    if (order.zone_name) lines.push(`Zona: ${order.zone_name}`);
    lines.push(`Jarak: ${Number(order.distance_km || 0).toFixed(2)} km`);
    lines.push(`Ongkir: ${formatRupiah(order.delivery_fee)}`);
  } else {
    lines.push('Ongkir: Gratis');
  }

  lines.push(
    `Tarif dasar: ${formatRupiah(order.base_price)}`,
    `Jadwal: ${formatWibDateTime(order.scheduled_at)}`,
    `Capster: ${order.stylist_name || 'Belum ditetapkan'}`
  );
  if (order.membership_used && order.membership_discount > 0) {
    lines.push(
      `CampusCut Pass: ${order.membership_package_name || 'Kuota member'}`,
      `Potongan Kuota Member: -${formatRupiah(order.membership_discount)}`
    );
    if (order.membership_purchase_amount > 0) {
      lines.push(
        `Pembelian CampusCut Pass: ${formatRupiah(order.membership_purchase_amount)}`,
        'Status membership: aktif setelah pembayaran booking dikonfirmasi'
      );
    }
    if (order.membership_quota_restored) {
      lines.push('Kuota membership dikembalikan karena pesanan dibatalkan.');
    }
  }
  if (order.hair_profile_notes) {
    lines.push(`Catatan gaya terakhir: ${order.hair_profile_notes}`);
  }
  if (order.stylist_phone) lines.push(`No. Capster: ${order.stylist_phone}`);
  lines.push(
    `Total biaya: ${formatRupiah(order.total_price)}`,
    `Status: ${
      order.status === 'PAID' && order.membership_used && Number(order.total_price) === 0
        ? 'PAID (Lunas via Kuota Member)'
        : order.status
    }`
  );
  return lines.join('\n');
}

export function createOrderWhatsAppLink(phone: string, order: Order): string | null {
  const normalizedPhone = normalizeIndonesianPhone(phone);
  if (!normalizedPhone) return null;
  const query = new URLSearchParams({ text: formatOrderSummary(order) });
  return `https://wa.me/${normalizedPhone}?${query.toString()}`;
}
