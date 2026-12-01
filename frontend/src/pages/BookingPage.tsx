import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Copy,
  Crosshair,
  Home,
  Loader2,
  MapPin,
  Maximize2,
  MessageCircle,
  Minimize2,
  Navigation,
  Scissors,
  Store
} from 'lucide-react';
import { GeoMap } from '../components/GeoMap';
import { createBooking, fetchBookingAvailability } from '../services/api';
import type {
  Booth,
  BookingSlot,
  CustomerSession,
  LatLng,
  Order,
  ServiceMode,
  ServiceZone
} from '../types';
import {
  calculateServicePricing,
  DEFAULT_KOS_PIN,
  formatRupiah
} from '../utils/geo';
import {
  BUSINESS_WHATSAPP_NUMBER,
  createOrderWhatsAppLink,
  formatOrderSummary,
  formatWibDateTime
} from '../utils/orderSummary';

interface BookingPageProps {
  booths: Booth[];
  zones: ServiceZone[];
  initialBoothId?: number;
  customerProfile: CustomerSession;
  onBookingCreated: (order: Order) => void;
}

const SERVICE_TYPES = [
  'Cukur & Styling Mahasiswa',
  'Fade / Undercut + Cuci Rambut',
  'Haircare & Hair Tonic Treatment',
  'Cukur + Perapihan Jenggot'
];

const QUICK_KOS_PRESETS: { label: string; coords: LatLng }[] = [
  { label: 'Gerbang Utama UBB', coords: { lat: -2.0865, lng: 106.1042 } },
  { label: 'Asrama Mahasiswa UBB', coords: { lat: -2.0912, lng: 106.1088 } },
  { label: 'Simpang Gabek', coords: { lat: -2.1042, lng: 106.1045 } },
  { label: 'Selindung', coords: { lat: -2.0844899, lng: 106.1110236 } },
  { label: 'Pusat Kota Pangkalpinang', coords: { lat: -2.1268, lng: 106.1112 } }
];

function getTodayWibDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

export function BookingPage({
  booths,
  zones,
  initialBoothId,
  customerProfile,
  onBookingCreated
}: BookingPageProps) {
  const [serviceMode, setServiceMode] = useState<ServiceMode>('HOME_SERVICE');
  const [customerName, setCustomerName] = useState(customerProfile.full_name);
  const [customerPhone, setCustomerPhone] = useState(customerProfile.phone_number);
  const [serviceType, setServiceType] = useState(SERVICE_TYPES[0]);
  const [scheduleDate, setScheduleDate] = useState(getTodayWibDate);
  const [slots, setSlots] = useState<BookingSlot[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [selectedStylistId, setSelectedStylistId] = useState<number | null>(null);
  const [availabilityLoading, setAvailabilityLoading] = useState(true);
  const [availabilityError, setAvailabilityError] = useState<string | null>(null);
  const [availabilityReloadCount, setAvailabilityReloadCount] = useState(0);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [selectedBoothId, setSelectedBoothId] = useState<number>(
    initialBoothId || booths[0]?.id || 1
  );
  const [customerPin, setCustomerPin] = useState<LatLng>(DEFAULT_KOS_PIN);
  const [mapExpanded, setMapExpanded] = useState(false);
  const [addressDetail, setAddressDetail] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successOrder, setSuccessOrder] = useState<Order | null>(null);

  const selectedSlotDetails = slots.find((slot) => slot.scheduled_at === selectedSlot);
  const selectedStylist = selectedSlotDetails?.capsters.find(
    (stylist) => stylist.stylist_id === selectedStylistId
  );
  const pricingEstimate = useMemo(
    () =>
      calculateServicePricing(
        serviceMode,
        customerPin,
        booths,
        zones,
        selectedBoothId,
        serviceMode === 'HOME_SERVICE' ? selectedStylist?.booth_id : undefined
      ),
    [serviceMode, customerPin, booths, zones, selectedBoothId, selectedStylist?.booth_id]
  );
  const pricing =
    serviceMode === 'HOME_SERVICE' && selectedStylist
      ? {
          ...pricingEstimate,
          distanceKm: selectedStylist.distance_km,
          deliveryFee: selectedStylist.delivery_fee,
          totalPrice: pricingEstimate.basePrice + selectedStylist.delivery_fee
        }
      : pricingEstimate;

  const isOutOfZone = serviceMode === 'HOME_SERVICE' && !pricing.insideZone;
  const businessWhatsAppLink = successOrder
    ? createOrderWhatsAppLink(BUSINESS_WHATSAPP_NUMBER, successOrder)
    : null;
  const stylistWhatsAppLink =
    successOrder?.stylist_phone
      ? createOrderWhatsAppLink(successOrder.stylist_phone, successOrder)
      : null;

  useEffect(() => {
    let active = true;
    setSlots([]);
    setSelectedSlot(null);
    setSelectedStylistId(null);
    setAvailabilityError(null);
    if (serviceMode === 'HOME_SERVICE' && (isOutOfZone || booths.length === 0)) {
      setAvailabilityLoading(false);
      return () => {
        active = false;
      };
    }

    setAvailabilityLoading(true);
    const request =
      serviceMode === 'BOOTH'
        ? {
            service_mode: serviceMode,
            date: scheduleDate,
            booth_id: selectedBoothId
          }
        : {
            service_mode: serviceMode,
            date: scheduleDate,
            latitude: customerPin.lat,
            longitude: customerPin.lng
          };

    void fetchBookingAvailability(request)
      .then((result) => {
        if (active) setSlots(result.slots);
      })
      .catch((error: unknown) => {
        if (active) {
          setAvailabilityError(
            error instanceof Error ? error.message : 'Gagal memuat slot layanan.'
          );
        }
      })
      .finally(() => {
        if (active) setAvailabilityLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    serviceMode,
    scheduleDate,
    selectedBoothId,
    customerPin.lat,
    customerPin.lng,
    isOutOfZone,
    booths.length,
    availabilityReloadCount
  ]);

  const handleUseMyLocation = () => {
    setErrorMessage(null);
    if (!navigator.geolocation) {
      setErrorMessage('Browser tidak mendukung geolokasi otomatis. Silakan klik peta.');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCustomerPin({
          lat: Number(position.coords.latitude.toFixed(6)),
          lng: Number(position.coords.longitude.toFixed(6))
        });
      },
      () => {
        setErrorMessage(
          'Izin lokasi ditolak atau GPS belum aktif. Silakan klik atau geser pin di peta.'
        );
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleCopySummary = async (order: Order) => {
    try {
      await navigator.clipboard.writeText(formatOrderSummary(order));
      setCopyFeedback('Ringkasan pesanan berhasil disalin.');
    } catch {
      setCopyFeedback('Gagal menyalin ringkasan. Periksa izin clipboard browser.');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessOrder(null);
    setCopyFeedback(null);

    if (customerName.trim().length < 2) {
      setErrorMessage('Mohon masukkan nama pelanggan minimal 2 karakter.');
      return;
    }

    if (!/^[0-9+\-\s]{8,20}$/.test(customerPhone.trim())) {
      setErrorMessage('Mohon masukkan nomor WhatsApp aktif yang valid.');
      return;
    }

    if (serviceMode === 'HOME_SERVICE') {
      if (isOutOfZone) {
        setErrorMessage(
          'Pin lokasi kos berada di luar zona layanan aktif UBB Balunijuk & Pangkalpinang.'
        );
        return;
      }
      if (addressDetail.trim().length < 4) {
        setErrorMessage('Mohon isi alamat atau patokan kos (minimal 4 karakter).');
        return;
      }
    }

    const activeSlot = slots.find((slot) => slot.scheduled_at === selectedSlot);
    if (!activeSlot?.available) {
      setErrorMessage('Pilih slot WIB yang masih tersedia sebelum mengirim pesanan.');
      return;
    }
    if (!selectedStylist || !activeSlot.capsters.some((stylist) => stylist.stylist_id === selectedStylistId)) {
      setErrorMessage('Pilih Capster yang masih tersedia pada slot tersebut.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await createBooking({
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim(),
        service_mode: serviceMode,
        service_type: serviceType,
        stylist_id: selectedStylist.stylist_id,
        scheduled_at: activeSlot.scheduled_at,
        booth_id: serviceMode === 'BOOTH' ? selectedBoothId : undefined,
        latitude: serviceMode === 'HOME_SERVICE' ? customerPin.lat : undefined,
        longitude: serviceMode === 'HOME_SERVICE' ? customerPin.lng : undefined,
        address_detail: addressDetail.trim() || undefined,
        notes: notes.trim() || undefined
      });

      setSuccessOrder(result.order);
      onBookingCreated(result.order);
      setAddressDetail('');
      setNotes('');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal mengirim pesanan. Pastikan server backend aktif.';
      setErrorMessage(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-white">Pesan Layanan</h1>
        <p className="mt-1 text-sm text-slate-400">
          Atur mode layanan, pilih jadwal dan Capster, lalu lihat ongkir Home-Service berdasarkan
          booth tugas Capster tersebut.
        </p>
      </div>

      {successOrder && (
        <div className="flex flex-col gap-4 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
            <div>
              <p className="text-sm font-bold text-emerald-200">
                Pesanan {successOrder.order_code} berhasil dibuat!
              </p>
              <p className="text-xs text-emerald-300/90">
                Jadwal: {formatWibDateTime(successOrder.scheduled_at)} • Booth:{' '}
                {successOrder.booth_name} • Capster: {successOrder.stylist_name || 'Belum ditetapkan'} •
                {' '}Total: {formatRupiah(successOrder.total_price)} ({successOrder.status})
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {businessWhatsAppLink && (
              <a
                href={businessWhatsAppLink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                Konfirmasi WhatsApp
              </a>
            )}
            {stylistWhatsAppLink && (
              <a
                href={stylistWhatsAppLink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/30 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/10"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                Hubungi Capster
              </a>
            )}
            <button
              type="button"
              onClick={() => void handleCopySummary(successOrder)}
              className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/30 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/10"
            >
              <Copy className="h-3.5 w-3.5" />
              Salin Ringkasan
            </button>
            <button
              type="button"
              onClick={() => setSuccessOrder(null)}
              className="rounded-lg border border-emerald-500/30 px-3 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-500/20"
            >
              Tutup
            </button>
            {copyFeedback && (
              <span role="status" className="text-xs text-emerald-200">
                {copyFeedback}
              </span>
            )}
          </div>
        </div>
      )}

      <div className="grid min-w-0 gap-6 lg:grid-cols-12">
        {/* Form Pesanan */}
        <form
          onSubmit={handleSubmit}
          className="min-w-0 space-y-5 rounded-2xl border border-slate-800 bg-slate-900/75 p-5 shadow-xl lg:col-span-5"
        >
          {/* Mode Layanan Switcher */}
          <div>
            <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Mode Layanan
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setServiceMode('HOME_SERVICE');
                  setErrorMessage(null);
                }}
                className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-3 text-xs font-bold transition sm:text-sm ${
                  serviceMode === 'HOME_SERVICE'
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300 shadow-inner'
                    : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                }`}
              >
                <Home className="h-4 w-4 shrink-0" />
                <span>Home-Service (Ke Kos)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setServiceMode('BOOTH');
                  setErrorMessage(null);
                }}
                className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-3 text-xs font-bold transition sm:text-sm ${
                  serviceMode === 'BOOTH'
                    ? 'border-sky-500 bg-sky-500/15 text-sky-300 shadow-inner'
                    : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                }`}
              >
                <Store className="h-4 w-4 shrink-0" />
                <span>Datang ke Pop-Up Booth</span>
              </button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="customer_name"
                className="mb-1.5 block text-xs font-medium text-slate-300"
              >
                Nama Pelanggan
              </label>
              <input
                id="customer_name"
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Contoh: Ahmad Wafa"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label
                htmlFor="customer_phone"
                className="mb-1.5 block text-xs font-medium text-slate-300"
              >
                No. WhatsApp
              </label>
              <input
                id="customer_phone"
                type="tel"
                required
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="0812xxxxxxxx"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="service_type"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Pilihan Paket Layanan (Tarif Dasar Rp 35.000)
            </label>
            <div className="relative">
              <Scissors className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
              <select
                id="service_type"
                value={serviceType}
                onChange={(e) => setServiceType(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3.5 text-sm text-white focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              >
                {SERVICE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
              <CalendarDays className="h-4 w-4 text-emerald-400" />
              Jadwal Layanan (WIB)
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="schedule_date"
                  className="mb-1.5 block text-xs font-medium text-slate-300"
                >
                  Tanggal
                </label>
                <input
                  id="schedule_date"
                  type="date"
                  required
                  min={getTodayWibDate()}
                  value={scheduleDate}
                  onChange={(event) => {
                    setScheduleDate(event.target.value);
                    setSelectedSlot(null);
                  }}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="schedule_slot"
                  className="mb-1.5 block text-xs font-medium text-slate-300"
                >
                  Waktu mulai
                </label>
                <select
                  id="schedule_slot"
                  required
                  value={selectedSlot || ''}
                  disabled={availabilityLoading || slots.length === 0 || Boolean(availabilityError)}
                  onChange={(event) => {
                    const nextSlot = event.target.value ? Number(event.target.value) : null;
                    const nextSlotDetails = slots.find((slot) => slot.scheduled_at === nextSlot);
                    setSelectedSlot(nextSlot);
                    setSelectedStylistId(
                      serviceMode === 'BOOTH'
                        ? nextSlotDetails?.capsters[0]?.stylist_id ?? null
                        : null
                    );
                  }}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none disabled:opacity-60"
                >
                  <option value="">
                    {availabilityLoading ? 'Memuat slot...' : 'Pilih slot tersedia'}
                  </option>
                  {slots.map((slot) => (
                    <option
                      key={slot.scheduled_at}
                      value={slot.scheduled_at}
                      disabled={!slot.available}
                    >
                      {slot.label} —{' '}
                      {slot.available
                        ? `${slot.available_capsters} Capster tersedia`
                        : 'Penuh'}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {availabilityLoading && (
              <p role="status" className="text-xs text-slate-400">
                Memeriksa slot Capster dan jam operasional booth...
              </p>
            )}
            {availabilityError && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-rose-200">
                <p role="alert">{availabilityError}</p>
                <button
                  type="button"
                  onClick={() => setAvailabilityReloadCount((count) => count + 1)}
                  className="rounded-lg border border-rose-500/40 px-2.5 py-1.5 font-semibold hover:bg-rose-500/10"
                >
                  Muat ulang slot
                </button>
              </div>
            )}
            {!availabilityLoading &&
              !availabilityError &&
              slots.length > 0 &&
              !slots.some((slot) => slot.available) && (
                <p className="text-xs text-amber-200">
                  Semua slot pada tanggal ini sudah penuh untuk seluruh Capster.
                </p>
              )}
            {!availabilityLoading && !availabilityError && slots.length === 0 && (
              <p className="text-xs text-amber-200">
                Tidak ada slot yang sesuai jam operasional. Pilih tanggal lain.
              </p>
            )}
            <p className="text-[11px] text-slate-500">
              Setiap booking memakai slot layanan 60 menit. Ketersediaan diperiksa ulang saat
              konfirmasi.
            </p>
          </section>

          {serviceMode === 'HOME_SERVICE' ? (
            <div>
              <label
                htmlFor="stylist_id"
                className="mb-1.5 block text-xs font-medium text-slate-300"
              >
                Pilih Capster yang Tersedia
              </label>
              <select
                id="stylist_id"
                required
                value={selectedStylistId || ''}
                disabled={!selectedSlotDetails?.capsters.length}
                onChange={(event) =>
                  setSelectedStylistId(
                    event.target.value ? Number(event.target.value) : null
                  )
                }
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 disabled:opacity-60"
              >
                <option value="">
                  {selectedSlotDetails?.capsters.length
                    ? 'Pilih Capster'
                    : 'Pilih slot untuk melihat Capster'}
                </option>
                {selectedSlotDetails?.capsters.map((stylist) => (
                  <option key={stylist.stylist_id} value={stylist.stylist_id}>
                    {stylist.stylist_name} — {stylist.booth_name} •{' '}
                    {stylist.distance_km.toFixed(2)} km • {formatRupiah(stylist.delivery_fee)}
                  </option>
                ))}
              </select>
              {selectedStylist && (
                <p className="mt-1.5 text-xs text-emerald-300">
                  Ongkir dihitung dari booth Capster yang dipilih.
                </p>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-sky-500/25 bg-sky-500/5 px-3.5 py-3 text-xs text-sky-200">
              {selectedStylist
                ? `Capster booth: ${selectedStylist.stylist_name}`
                : 'Pilih slot untuk melihat Capster tetap yang bertugas di booth ini.'}
            </div>
          )}

          {serviceMode === 'BOOTH' ? (
            <div>
              <label
                htmlFor="booth_id"
                className="mb-1.5 block text-xs font-medium text-slate-300"
              >
                Pilih Lokasi Pop-Up Booth
              </label>
              <select
                id="booth_id"
                value={selectedBoothId}
                onChange={(e) => setSelectedBoothId(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
              >
                {booths.map((booth) => (
                  <option key={booth.id} value={booth.id}>
                    {booth.name} ({booth.open_hours})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                  <MapPin className="h-3.5 w-3.5" />
                  Koordinat Pin Kos
                </span>
                <button
                  type="button"
                  onClick={handleUseMyLocation}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-emerald-500/40 hover:text-emerald-300"
                >
                  <Crosshair className="h-3 w-3" />
                  Lokasi Saya
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {QUICK_KOS_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setCustomerPin(preset.coords)}
                    className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-[11px] text-slate-300 transition hover:border-emerald-500/50 hover:bg-emerald-500/10 hover:text-emerald-200 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] leading-relaxed text-slate-500">
                Titik pintasan adalah perkiraan. Geser pin atau klik peta untuk menyesuaikan lokasi
                tepat sebelum memesan.
              </p>

              <div className="grid grid-cols-2 gap-2 font-mono text-xs">
                <div className="rounded-lg border border-slate-800 bg-slate-900/90 px-2.5 py-1.5 text-slate-300">
                  Lat: {customerPin.lat.toFixed(5)}
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-900/90 px-2.5 py-1.5 text-slate-300">
                  Lng: {customerPin.lng.toFixed(5)}
                </div>
              </div>

              <div
                role="status"
                aria-live="polite"
                className={`rounded-xl border px-3 py-2.5 text-xs ${
                  isOutOfZone
                    ? 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                    : 'border-emerald-500/25 bg-emerald-500/5 text-emerald-200'
                }`}
              >
                <p className="font-semibold">
                  {isOutOfZone
                    ? 'Pin berada di luar zona layanan aktif.'
                    : `Pin berada di zona ${pricing.insideZone?.zone_name || 'layanan aktif'}.`}
                </p>
                {pricing.nearestBooth && (
                  <p className="mt-1 text-slate-300">
                    Jarak garis lurus ke {selectedStylist?.booth_name || pricing.nearestBooth.name}:{' '}
                    <span className="font-mono font-semibold">
                      {pricing.distanceKm.toFixed(2)} km
                    </span>
                    {' · '}estimasi ongkir {formatRupiah(pricing.deliveryFee)}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="address_detail"
                  className="mb-1 block text-xs font-medium text-slate-300"
                >
                  Alamat / Patokan Kos
                </label>
                <input
                  id="address_detail"
                  type="text"
                  required
                  value={addressDetail}
                  onChange={(e) => setAddressDetail(e.target.value)}
                  placeholder="Contoh: Kos Putri/Putra Hijau Gang Merpati No. 4, Balunijuk"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>
            </div>
          )}

          <div>
            <label htmlFor="notes" className="mb-1.5 block text-xs font-medium text-slate-300">
              Catatan Model Rambut (Opsional)
            </label>
            <textarea
              id="notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Mid fade tipis samping"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>

          <section
            aria-label="Rincian biaya pemesanan"
            className="overflow-hidden rounded-2xl border border-emerald-500/25 bg-slate-950/95 shadow-lg shadow-emerald-950/20"
          >
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/80 px-4 py-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-white">
                  Rincian Biaya
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">Estimasi sebelum konfirmasi</p>
              </div>
              {pricing.nearestBooth && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
                  <Navigation className="h-3 w-3" />
                  {pricing.nearestBooth.area_tag}
                </span>
              )}
            </div>

            <div className="space-y-3 px-4 py-4 text-sm">
              <div className="flex items-start justify-between gap-4 text-slate-300">
                <span>
                  Tarif dasar layanan
                  <span className="mt-0.5 block text-[11px] text-slate-500">
                    {serviceType}
                  </span>
                </span>
                <span className="shrink-0 font-medium text-white">
                  {formatRupiah(pricing.basePrice)}
                </span>
              </div>
              <div className="flex items-start justify-between gap-4 text-slate-300">
                <span>
                  Ongkir jarak Haversine
                  <span className="mt-0.5 block text-[11px] text-slate-500">
                    {serviceMode === 'HOME_SERVICE'
                      ? `${pricing.distanceKm.toFixed(2)} km · Rp2.000/km, minimum Rp2.000`
                      : 'Kunjungan langsung ke booth'}
                  </span>
                </span>
                <span className="shrink-0 font-medium text-white">
                  {serviceMode === 'HOME_SERVICE'
                    ? formatRupiah(pricing.deliveryFee)
                    : 'Gratis'}
                </span>
              </div>
            </div>

            <div className="border-t border-dashed border-slate-700 px-4 py-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-bold text-slate-200">Total Biaya</span>
                <span className="text-xl font-extrabold tracking-tight text-emerald-300">
                  {formatRupiah(pricing.totalPrice)}
                </span>
              </div>
              <p className="mt-1 text-right text-[10px] text-slate-500">
                Tarif final divalidasi kembali oleh server.
              </p>
            </div>
          </section>

          {isOutOfZone && (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>
                Titik kos berada di luar poligon zona layanan UBB Balunijuk &amp; Pangkalpinang.
                Geser pin ke dalam area garis hijau pada peta.
              </span>
            </div>
          )}

          {errorMessage && (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{errorMessage}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || isOutOfZone}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Memvalidasi Zona &amp; Mengirim Pesanan...
              </>
            ) : (
              <>Konfirmasi Pesanan ({formatRupiah(pricing.totalPrice)})</>
            )}
          </button>
        </form>

        {/* Peta Interaktif Leaflet */}
        <div className="min-w-0 space-y-3 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/70 px-4 py-3">
            <div>
              <h2 className="text-sm font-bold text-white">
                {serviceMode === 'HOME_SERVICE'
                  ? 'Klik Peta atau Geser Pin Lokasi Kos Anda'
                  : 'Klik Marker Booth di Peta untuk Memilih'}
              </h2>
              <p className="text-xs text-slate-400">
                {serviceMode === 'HOME_SERVICE'
                  ? selectedStylist
                    ? `Garis putus-putus menunjukkan jarak ke booth ${selectedStylist.booth_name}.`
                    : 'Pilih jadwal dan Capster untuk melihat booth asal serta ongkir yang sesuai.'
                  : 'Mode Datang ke Pop-Up Booth bebas biaya ongkir.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {serviceMode === 'HOME_SERVICE' && (
                <span
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    pricing.insideZone
                      ? 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                      : 'border border-rose-500/30 bg-rose-500/15 text-rose-300'
                  }`}
                >
                  {pricing.insideZone ? pricing.insideZone.zone_name : 'Di Luar Zona'}
                </span>
              )}
              <button
                type="button"
                aria-pressed={mapExpanded}
                onClick={() => setMapExpanded((expanded) => !expanded)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/40 hover:text-emerald-300 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 md:hidden"
              >
                {mapExpanded ? (
                  <>
                    <Minimize2 className="h-3.5 w-3.5" />
                    Ringkas
                  </>
                ) : (
                  <>
                    <Maximize2 className="h-3.5 w-3.5" />
                    Perbesar
                  </>
                )}
              </button>
            </div>
          </div>

          <GeoMap
            booths={booths}
            zones={zones}
            serviceMode={serviceMode}
            customerPin={customerPin}
            nearestBooth={pricing.nearestBooth}
            selectedBoothId={selectedBoothId}
            distanceKm={pricing.distanceKm}
            interactive={true}
            onPinChange={(coords) => {
              setCustomerPin(coords);
              setErrorMessage(null);
            }}
            onBoothSelect={(id) => setSelectedBoothId(id)}
            heightClass={
              mapExpanded
                ? 'h-[70vh] min-h-[320px] max-h-[800px] sm:h-[70vh] md:h-[520px] lg:h-[620px]'
                : 'h-[280px] sm:h-[520px] lg:h-[620px]'
            }
          />
        </div>
      </div>
    </div>
  );
}
