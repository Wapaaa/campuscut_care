import type {
  Booth,
  BookingAvailabilityRequest,
  BookingSlot,
  CreateBookingPayload,
  CustomerMembership,
  HairProfile,
  MembershipApplicationPayload,
  Order,
  OrderStatus,
  ServiceZone,
  StylistSession
} from '../types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');

export class ApiResponseError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = 'ApiResponseError';
  }
}

function buildUrl(path: string): string {
  const apiBase = API_BASE.endsWith('/api') ? API_BASE : `${API_BASE}/api`;
  const endpoint = path.startsWith('/api/') ? path.slice('/api'.length) : path;
  return `${apiBase}${endpoint}`;
}

async function parseJsonResponse<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      typeof payload?.message === 'string' && payload.message.trim().length > 0
        ? payload.message
        : `Permintaan gagal dengan status ${response.status}`;
    throw new ApiResponseError(message, response.status);
  }
  return payload as T;
}

export async function fetchApiHealth(): Promise<void> {
  const response = await fetch(buildUrl('/api/health'));
  await parseJsonResponse<{ status: string; database: string }>(response);
}

export async function fetchBoothsAndZones(): Promise<{
  booths: Booth[];
  zones: ServiceZone[];
}> {
  const response = await fetch(buildUrl('/api/booths'));
  return parseJsonResponse<{ booths: Booth[]; zones: ServiceZone[] }>(response);
}

export async function fetchBookingAvailability(
  request: BookingAvailabilityRequest
): Promise<{ date: string; time_zone: string; slot_duration_minutes: number; slots: BookingSlot[] }> {
  const query = new URLSearchParams({
    service_mode: request.service_mode,
    date: request.date
  });
  if (request.service_mode === 'BOOTH' && request.booth_id) {
    query.set('booth_id', String(request.booth_id));
  }
  if (request.service_mode === 'HOME_SERVICE') {
    if (typeof request.latitude === 'number') query.set('latitude', String(request.latitude));
    if (typeof request.longitude === 'number') query.set('longitude', String(request.longitude));
  }
  const response = await fetch(buildUrl(`/api/availability?${query.toString()}`));
  return parseJsonResponse<{
    date: string;
    time_zone: string;
    slot_duration_minutes: number;
    booth: { id: number; name: string };
    slots: BookingSlot[];
  }>(response);
}

export async function loginStylist(
  fullName: string,
  password: string
): Promise<StylistSession> {
  const response = await fetch(buildUrl('/api/auth/stylist'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ full_name: fullName, password })
  });
  const data = await parseJsonResponse<{
    session: {
      token: string;
      expires_at: string;
      user: { id: number; full_name: string; phone_number: string; role: 'STYLIST' };
    };
  }>(response);

  return {
    role: 'STYLIST',
    user_id: data.session.user.id,
    full_name: data.session.user.full_name,
    phone_number: data.session.user.phone_number,
    token: data.session.token,
    expires_at: data.session.expires_at
  };
}

export async function fetchStylistOrders(
  token: string,
  status?: OrderStatus | 'ALL'
): Promise<Order[]> {
  const query = status && status !== 'ALL' ? `?status=${encodeURIComponent(status)}` : '';
  const response = await fetch(buildUrl(`/api/orders${query}`), {
    headers: { Authorization: `Bearer ${token}` }
  });
  const data = await parseJsonResponse<{ orders: Order[] }>(response);
  return data.orders;
}

export async function fetchCustomerOrders(phoneNumber: string): Promise<Order[]> {
  const query = `?phone=${encodeURIComponent(phoneNumber)}`;
  const response = await fetch(buildUrl(`/api/customer/orders${query}`));
  const data = await parseJsonResponse<{ orders: Order[] }>(response);
  return data.orders;
}

export async function createBooking(payload: CreateBookingPayload): Promise<{
  message: string;
  order: Order;
  membership: CustomerMembership | null;
}> {
  const response = await fetch(buildUrl('/api/bookings'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });
  return parseJsonResponse<{
    message: string;
    order: Order;
    membership: CustomerMembership | null;
  }>(response);
}

export async function fetchCustomerMembership(
  phoneNumber: string
): Promise<CustomerMembership | null> {
  const query = `?phone=${encodeURIComponent(phoneNumber)}`;
  const response = await fetch(buildUrl(`/api/customer/membership${query}`));
  const data = await parseJsonResponse<{ membership: CustomerMembership | null }>(response);
  return data.membership;
}

export async function createMembershipApplication(
  payload: MembershipApplicationPayload
): Promise<{ message: string; membership: CustomerMembership }> {
  const response = await fetch(buildUrl('/api/memberships'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  return parseJsonResponse<{ message: string; membership: CustomerMembership }>(response);
}

export async function fetchStylistMemberships(token: string): Promise<CustomerMembership[]> {
  const response = await fetch(buildUrl('/api/stylist/memberships'), {
    headers: { Authorization: `Bearer ${token}` }
  });
  const data = await parseJsonResponse<{ memberships: CustomerMembership[] }>(response);
  return data.memberships;
}

export async function activateMembership(
  membershipId: number,
  token: string
): Promise<{ message: string; membership: CustomerMembership }> {
  const response = await fetch(buildUrl(`/api/memberships/${membershipId}/activate`), {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` }
  });
  return parseJsonResponse<{ message: string; membership: CustomerMembership }>(response);
}

export async function fetchCustomerHairProfile(phoneNumber: string): Promise<HairProfile | null> {
  const query = `?phone=${encodeURIComponent(phoneNumber)}`;
  const response = await fetch(buildUrl(`/api/customer/hair-profile${query}`));
  const data = await parseJsonResponse<{ profile: HairProfile | null }>(response);
  return data.profile;
}

export async function updateOrderHairProfile(
  orderId: number,
  preferredStyleCode: string,
  preferenceNotes: string,
  token: string
): Promise<{ message: string; order: Order }> {
  const response = await fetch(buildUrl(`/api/orders/${orderId}/hair-profile`), {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      preferred_style_code: preferredStyleCode,
      preference_notes: preferenceNotes
    })
  });
  return parseJsonResponse<{ message: string; order: Order }>(response);
}

export async function updateOrderStatus(
  orderId: number,
  status: Extract<OrderStatus, 'PAID' | 'CANCELLED'>,
  token: string
): Promise<{ message: string; order: Order }> {
  const response = await fetch(buildUrl(`/api/orders/${orderId}/status`), {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({ status })
  });
  return parseJsonResponse<{ message: string; order: Order }>(response);
}
