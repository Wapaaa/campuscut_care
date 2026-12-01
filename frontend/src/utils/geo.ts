import type { Booth, LatLng, PriceCalculation, ServiceMode, ServiceZone } from '../types';

export const BASE_SERVICE_PRICE = 35000;
export const DELIVERY_RATE_PER_KM = 2000;
export const MIN_DELIVERY_FEE = 2000;

export const DEFAULT_BOOTHS: Booth[] = [
  {
    id: 1,
    name: 'Booth Utama Kampus UBB Balunijuk',
    area_tag: 'UBB Balunijuk',
    address: 'Area Student Center & Parkir Utama Kampus Terpadu UBB, Balunijuk',
    open_hours: '09.00 - 20.00 WIB',
    latitude: -2.0865,
    longitude: 106.1042,
    is_active: true
  },
  {
    id: 2,
    name: 'Booth Alun-Alun Taman Merdeka Pangkalpinang',
    area_tag: 'Pangkalpinang',
    address: 'Kawasan Alun-Alun Taman Merdeka, Kec. Taman Sari, Kota Pangkalpinang',
    open_hours: '10.00 - 21.30 WIB',
    latitude: -2.1291,
    longitude: 106.1139,
    is_active: true
  }
];

export const DEFAULT_ZONES: ServiceZone[] = [
  {
    id: 1,
    zone_name: 'Zona Kampus UBB & Balunijuk',
    area_label: 'Balunijuk - Merawang',
    coordinates: [
      [-2.112, 106.055],
      [-2.112, 106.165],
      [-2.045, 106.165],
      [-2.045, 106.055],
      [-2.112, 106.055]
    ],
    is_active: true
  },
  {
    id: 2,
    zone_name: 'Zona Kota Pangkalpinang',
    area_label: 'Taman Merdeka - Pangkalpinang',
    coordinates: [
      [-2.175, 106.055],
      [-2.175, 106.17],
      [-2.105, 106.17],
      [-2.105, 106.055],
      [-2.175, 106.055]
    ],
    is_active: true
  }
];

export const DEFAULT_KOS_PIN: LatLng = {
  lat: -2.0912,
  lng: 106.1088
};

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Menghitung jarak antara dua titik koordinat menggunakan rumus Haversine (dalam km).
 */
export function calculateHaversineKm(a: LatLng, b: LatLng): number {
  const earthRadiusKm = 6371;
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);

  const h =
    sinLat * sinLat +
    Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Math.round(earthRadiusKm * c * 100) / 100;
}

/**
 * Mengecek apakah titik koordinat berada di dalam salah satu poligon zona layanan (ray-casting).
 */
export function isPointInPolygon(point: LatLng, polygon: [number, number][]): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [latI, lngI] = polygon[i];
    const [latJ, lngJ] = polygon[j];

    const intersects =
      lngI > point.lng !== lngJ > point.lng &&
      point.lat < ((latJ - latI) * (point.lng - lngI)) / (lngJ - lngI) + latI;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function findContainingZone(point: LatLng, zones: ServiceZone[]): ServiceZone | null {
  return (
    zones.find((zone) => zone.is_active && isPointInPolygon(point, zone.coordinates)) || null
  );
}

export function calculateServicePricing(
  mode: ServiceMode,
  customerPin: LatLng,
  booths: Booth[],
  zones: ServiceZone[],
  selectedBoothId: number,
  homeServiceBoothId?: number
): PriceCalculation {
  const activeBooths = booths.filter((b) => b.is_active);
  if (activeBooths.length === 0) {
    return {
      nearestBooth: null,
      distanceKm: 0,
      basePrice: BASE_SERVICE_PRICE,
      deliveryFee: 0,
      totalPrice: BASE_SERVICE_PRICE,
      insideZone: null
    };
  }

  if (mode === 'BOOTH') {
    const booth =
      activeBooths.find((b) => b.id === selectedBoothId) || activeBooths[0];
    return {
      nearestBooth: booth,
      distanceKm: 0,
      basePrice: BASE_SERVICE_PRICE,
      deliveryFee: 0,
      totalPrice: BASE_SERVICE_PRICE,
      insideZone: null
    };
  }

  const assignedBooth = activeBooths.find((booth) => booth.id === homeServiceBoothId);
  let nearestBooth = assignedBooth || activeBooths[0];
  let minDistance = calculateHaversineKm(customerPin, {
    lat: nearestBooth.latitude,
    lng: nearestBooth.longitude
  });

  if (!assignedBooth) {
    for (let i = 1; i < activeBooths.length; i += 1) {
      const booth = activeBooths[i];
      const dist = calculateHaversineKm(customerPin, {
        lat: booth.latitude,
        lng: booth.longitude
      });
      if (dist < minDistance) {
        minDistance = dist;
        nearestBooth = booth;
      }
    }
  }

  const deliveryFee = Math.max(
    MIN_DELIVERY_FEE,
    Math.round(minDistance * DELIVERY_RATE_PER_KM)
  );
  const insideZone = findContainingZone(customerPin, zones);

  return {
    nearestBooth,
    distanceKm: minDistance,
    basePrice: BASE_SERVICE_PRICE,
    deliveryFee,
    totalPrice: BASE_SERVICE_PRICE + deliveryFee,
    insideZone
  };
}

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(amount);
}
