export type ServiceMode = 'HOME_SERVICE' | 'BOOTH';
export type OrderStatus = 'PENDING' | 'PAID' | 'CANCELLED';
export type ActivePage = 'home' | 'booking' | 'orders';
export type UserRole = 'CUSTOMER' | 'STYLIST';
export type MembershipPackageCode = 'REGULAR_1' | 'NEAT_2';
export type MembershipStatus = 'PENDING' | 'ACTIVE' | 'EXPIRED';
export type HairStyleCode =
  | 'TWO_BLOCK'
  | 'FRENCH_CROP'
  | 'TAPER_FADE'
  | 'MULLET'
  | 'BUZZ_CUT'
  | 'CUSTOM';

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
  membership_discount: number;
  membership_purchase_amount: number;
  membership_id: number | null;
  membership_quota_remaining: number | null;
  membership_quota_total: number | null;
  membership_used: boolean;
  membership_quota_restored: boolean;
  membership_package_name: string | null;
  membership_status: MembershipStatus | null;
  hair_style_code: HairStyleCode;
  hair_style: string;
  hair_profile_style: string | null;
  hair_profile_notes: string | null;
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
  distance_km_precise: number;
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
  hair_style_code?: HairStyleCode;
  use_membership_quota?: boolean;
  membership_id?: number;
  membership_bundle_package_code?: MembershipPackageCode;
  stylist_id: number;
  scheduled_at: number;
  booth_id?: number;
  latitude?: number;
  longitude?: number;
  address_detail?: string;
  notes?: string;
}

export interface CustomerMembership {
  membership_id: number;
  customer_id: number;
  customer_name: string;
  customer_phone: string;
  package_code: MembershipPackageCode;
  package_name: string;
  package_price: number;
  quota_total: number;
  quota_remaining: number;
  status: MembershipStatus;
  requested_at: string;
  activated_at: string | null;
  expires_at: string | null;
  activated_by_name: string | null;
  is_bundled: boolean;
}

export interface HairProfile {
  preferred_style: string | null;
  preference_notes: string;
  updated_at: string;
  updated_by_name: string | null;
}

export interface MembershipApplicationPayload {
  customer_name: string;
  customer_phone: string;
  package_code: MembershipPackageCode;
}

export interface PriceCalculation {
  nearestBooth: Booth | null;
  distanceKm: number;
  basePrice: number;
  deliveryFee: number;
  totalPrice: number;
  insideZone: ServiceZone | null;
}
