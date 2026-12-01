export type ServiceMode = 'HOME_SERVICE' | 'BOOTH';
export type OrderStatus = 'PENDING' | 'PAID' | 'CANCELLED';
export type ActivePage = 'home' | 'booking' | 'orders';
export type UserRole = 'CUSTOMER' | 'STYLIST';

export interface CustomerSession {
  role: 'CUSTOMER';
  full_name: string;
  phone_number: string;
}

export interface StylistSession {
  role: 'STYLIST';
  user_id: number;
  full_name: string;
  phone_number: string;
  token: string;
  expires_at: string;
}

export type AppSession = CustomerSession | StylistSession;

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Booth {
  id: number;
  name: string;
  area_tag: string;
  address: string;
  open_hours: string;
  latitude: number;
  longitude: number;
  is_active: boolean;
}

export interface ServiceZone {
  id: number;
  zone_name: string;
  area_label: string;
  coordinates: [number, number][];
  is_active: boolean;
}

export interface Order {
  id: number;
  order_code: string;
  customer_name: string;
  customer_phone: string;
  service_mode: ServiceMode;
  service_type: string;
  booth_id: number;
  booth_name: string;
  booth_area_tag: string;
  booth_latitude: number;
  booth_longitude: number;
  zone_id: number | null;
  zone_name: string | null;
  customer_latitude: number | null;
  customer_longitude: number | null;
  address_detail: string | null;
  notes: string | null;
  distance_km: number;
  base_price: number;
  delivery_fee: number;
  total_price: number;
  status: OrderStatus;
  scheduled_at: number | null;
  stylist_name: string | null;
  stylist_phone: string | null;
  created_at: string;
  updated_at: string;
}

export interface BookingSlot {
  scheduled_at: number;
  ends_at: number;
  label: string;
  available: boolean;
  available_capsters: number;
  capsters: AvailableStylist[];
}

export interface AvailableStylist {
  stylist_id: number;
  stylist_name: string;
  booth_id: number;
  booth_name: string;
  distance_km: number;
  delivery_fee: number;
}

export interface BookingAvailabilityRequest {
  service_mode: ServiceMode;
  date: string;
  booth_id?: number;
  latitude?: number;
  longitude?: number;
}

export interface CreateBookingPayload {
  customer_name: string;
  customer_phone: string;
  service_mode: ServiceMode;
  service_type: string;
  stylist_id: number;
  scheduled_at: number;
  booth_id?: number;
  latitude?: number;
  longitude?: number;
  address_detail?: string;
  notes?: string;
}

export interface PriceCalculation {
  nearestBooth: Booth | null;
  distanceKm: number;
  basePrice: number;
  deliveryFee: number;
  totalPrice: number;
  insideZone: ServiceZone | null;
}
