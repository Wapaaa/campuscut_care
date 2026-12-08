import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  BadgeCheck,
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
  RefreshCw,
  Scissors,
  Sparkles,
  Store,
  X
} from 'lucide-react';
import { GeoMap } from '../components/GeoMap';
import {
  createBooking,
  createMembershipApplication,
  fetchBookingAvailability,
  fetchCustomerHairProfile,
  fetchCustomerMembership
} from '../services/api';
import type {
  Booth,
  BookingSlot,
  CustomerMembership,
  CustomerSession,
  HairProfile,
  HairStyleCode,
  LatLng,
  MembershipPackageCode,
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
import { normalizeIndonesianPhone } from '../utils/phone';

interface BookingPageProps {
  booths: Booth[];
  zones: ServiceZone[];
  initialBoothId?: number;
  customerProfile: CustomerSession;
  onBookingCreated: (order: Order) => void;
  onGoToOrders: () => void;
  onStartNewBooking: () => void;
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

const LOOKBOOK_STYLES: {
  code: HairStyleCode;
  name: string;
  description: string;
  faceRecommendation: string;
}[] = [
  {
    code: 'TWO_BLOCK',
    name: 'Two Block',
    description: 'Samping lebih pendek dengan volume dan layer di bagian atas.',
    faceRecommendation: 'Cocok untuk wajah oval atau persegi.'
  },
  {
    code: 'FRENCH_CROP',
    name: 'French Crop',
    description: 'Potongan pendek bertekstur dengan poni depan yang rapi.',
    faceRecommendation: 'Membantu menyeimbangkan wajah panjang atau oval.'
  },
  {
    code: 'TAPER_FADE',
    name: 'Taper Fade',
    description: 'Gradasi halus di sisi dan tengkuk, bagian atas fleksibel.',
    faceRecommendation: 'Fleksibel untuk hampir semua bentuk wajah.'
  },
  {
    code: 'MULLET',
    name: 'Mullet',
    description: 'Sisi ringkas dengan bagian belakang lebih panjang.',
    faceRecommendation: 'Cocok untuk wajah oval dan gaya yang ekspresif.'
  },
  {
    code: 'BUZZ_CUT',
    name: 'Buzz Cut',
    description: 'Potongan sangat pendek, praktis dan mudah dirawat.',
    faceRecommendation: 'Menonjolkan bentuk wajah oval atau persegi.'
  },
  {
    code: 'CUSTOM',
    name: 'Custom / Konsultasi',
    description: 'Diskusikan referensi dan penyesuaian langsung dengan Capster.',
    faceRecommendation: 'Capster membantu menyesuaikan dengan bentuk wajah.'
  }
];

const CAMPUSCUT_PASS_PACKAGES: {
  code: MembershipPackageCode;
  name: string;
  price: number;
  quota: number;
  benefit: string;
}[] = [
  {
    code: 'REGULAR_1',
    name: 'Paket Reguler',
    price: 35000,
    quota: 1,
    benefit: '1x tarif dasar cukur ditanggung kuota member.'
  },
  {
    code: 'NEAT_2',
    name: 'Paket Rapi Terus',
    price: 65000,
    quota: 2,
    benefit: '2x tarif dasar ditanggung; gratis ongkir Home-Service hingga 2 km.'
  }
];

function getTodayWibDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

function formatMembershipExpiry(expiresAt: string | null): string {
  if (!expiresAt || !Number.isFinite(Date.parse(expiresAt))) return 'Belum diaktifkan';
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    dateStyle: 'medium'
  }).format(new Date(expiresAt));
}

export function BookingPage({
  booths,
  zones,
  initialBoothId,
  customerProfile,
  onBookingCreated,
  onGoToOrders,
  onStartNewBooking
}: BookingPageProps) {
  const [serviceMode, setServiceMode] = useState<ServiceMode>('HOME_SERVICE');
  const [customerName, setCustomerName] = useState(customerProfile.full_name);
  const [customerPhone, setCustomerPhone] = useState(customerProfile.phone_number);
  const [serviceType, setServiceType] = useState(SERVICE_TYPES[0]);
  const [hairStyleCode, setHairStyleCode] = useState<HairStyleCode>('CUSTOM');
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
  const [customerMembership, setCustomerMembership] = useState<CustomerMembership | null>(null);
  const [hairProfile, setHairProfile] = useState<HairProfile | null>(null);
  const [memberLoading, setMemberLoading] = useState(true);
  const [membershipStatusVerified, setMembershipStatusVerified] = useState(false);
  const [membershipRefreshCount, setMembershipRefreshCount] = useState(0);
  const [membershipSubmitting, setMembershipSubmitting] = useState(false);
  const [membershipFeedback, setMembershipFeedback] = useState<string | null>(null);
  const [membershipError, setMembershipError] = useState<string | null>(null);
  const [membershipWhatsAppUrl, setMembershipWhatsAppUrl] = useState<string | null>(null);
  const [useMembershipQuota, setUseMembershipQuota] = useState(false);
  const [membershipBundlePackageCode, setMembershipBundlePackageCode] =
    useState<MembershipPackageCode | null>(null);
  const [addressDetail, setAddressDetail] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successOrder, setSuccessOrder] = useState<Order | null>(null);

  useEffect(() => {
    if (!successOrder) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSuccessOrder(null);
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [successOrder]);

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
  const activeMembership =
    customerMembership?.status === 'ACTIVE' &&
    customerMembership.expires_at &&
    Date.parse(customerMembership.expires_at) > Date.now()
      ? customerMembership
      : null;
  const membershipCanBeUsed =
    Boolean(
      activeMembership &&
        activeMembership.quota_remaining > 0 &&
        serviceType !== 'Haircare & Hair Tonic Treatment'
    );
  const selectedBundlePackage =
    CAMPUSCUT_PASS_PACKAGES.find(
      (membershipPackage) => membershipPackage.code === membershipBundlePackageCode
    ) || null;
  const canBundleMembership =
    membershipStatusVerified &&
    (!customerMembership || customerMembership.status === 'EXPIRED');
  const hasMembershipBundle = Boolean(selectedBundlePackage && canBundleMembership);
  const membershipDistanceKm = selectedStylist?.distance_km_precise ?? pricing.distanceKm;
  const membershipDiscount =
    (useMembershipQuota && membershipCanBeUsed) || hasMembershipBundle
      ? pricing.basePrice
      : 0;
  const membershipDeliveryWaiver =
    ((useMembershipQuota && activeMembership?.package_code === 'NEAT_2') ||
      (hasMembershipBundle && selectedBundlePackage?.code === 'NEAT_2')) &&
    serviceMode === 'HOME_SERVICE' &&
    membershipDistanceKm <= 2;
  const estimatedDeliveryFee =
    serviceMode === 'HOME_SERVICE'
      ? membershipDeliveryWaiver
        ? 0
        : pricing.deliveryFee
      : 0;
  const estimatedTotal =
    pricing.basePrice -
    membershipDiscount +
    estimatedDeliveryFee +
    (hasMembershipBundle ? selectedBundlePackage?.price || 0 : 0);
  const pendingMembershipWhatsappUrl =
    customerMembership?.status === 'PENDING'
      ? `https://wa.me/${BUSINESS_WHATSAPP_NUMBER}?${new URLSearchParams({
          text: [
            customerMembership.is_bundled
              ? 'KONFIRMASI PEMBAYARAN BOOKING + CAMPUSCUT PASS'
              : 'KONFIRMASI PEMBAYARAN CAMPUSCUT PASS',
            `ID pengajuan: ${customerMembership.membership_id}`,
            `Nama: ${customerMembership.customer_name}`,
            `No. HP: ${customerMembership.customer_phone}`,
            `Paket: ${customerMembership.package_name}`,
            `Harga: ${formatRupiah(customerMembership.package_price)}`,
            `Kuota: ${customerMembership.quota_total}x layanan`,
            ...(customerMembership.is_bundled
              ? ['Kuota pertama telah dicadangkan untuk booking terkait.']
              : []),
            'Status: PENDING'
          ].join('\n')
        })}`
      : null;
  const businessWhatsAppLink = successOrder
    ? createOrderWhatsAppLink(BUSINESS_WHATSAPP_NUMBER, successOrder)
    : null;
  const stylistWhatsAppLink =
    successOrder?.stylist_phone
      ? createOrderWhatsAppLink(successOrder.stylist_phone, successOrder)
      : null;
  const successLocationAddress = successOrder
    ? successOrder.service_mode === 'HOME_SERVICE'
      ? successOrder.address_detail || 'Alamat belum tersedia'
      : booths.find((booth) => booth.id === successOrder.booth_id)?.address ||
        successOrder.booth_name
    : '';
  const successLocationCoordinates = successOrder
    ? successOrder.service_mode === 'HOME_SERVICE'
      ? successOrder.customer_latitude !== null && successOrder.customer_longitude !== null
        ? `${successOrder.customer_latitude.toFixed(5)}, ${successOrder.customer_longitude.toFixed(5)}`
        : 'Tidak tersedia'
      : `${successOrder.booth_latitude.toFixed(5)}, ${successOrder.booth_longitude.toFixed(5)}`
    : '';
  const successPaymentLabel =
    successOrder?.status === 'PAID' &&
    successOrder.membership_used &&
    Number(successOrder.total_price) === 0
      ? 'PAID · Lunas via Kuota Member'
      : successOrder?.status;

  useEffect(() => {
    const phone = normalizeIndonesianPhone(customerPhone);
    setCustomerMembership(null);
    setHairProfile(null);
    setMembershipStatusVerified(false);
    setUseMembershipQuota(false);
    setMembershipWhatsAppUrl(null);
    setMembershipFeedback(null);
    if (!phone) {
      setMemberLoading(false);
      return;
    }

    let active = true;
    setMemberLoading(true);
    setMembershipError(null);
    const timeout = window.setTimeout(() => {
      void Promise.allSettled([
        fetchCustomerMembership(phone),
        fetchCustomerHairProfile(phone)
      ])
        .then(([membershipResult, profileResult]) => {
          if (!active) return;
          const errors: string[] = [];
          if (membershipResult.status === 'fulfilled') {
            setCustomerMembership(membershipResult.value);
            setMembershipStatusVerified(true);
          } else {
            errors.push(
              membershipResult.reason instanceof Error
                ? membershipResult.reason.message
                : 'Gagal memeriksa status membership.'
            );
          }
          if (profileResult.status === 'fulfilled') {
            setHairProfile(profileResult.value);
          } else {
            errors.push(
              profileResult.reason instanceof Error
                ? profileResult.reason.message
                : 'Gagal memuat catatan gaya terakhir.'
            );
          }
          setMembershipError(errors.length ? errors.join(' ') : null);
        })
        .finally(() => {
          if (active) setMemberLoading(false);
        });
    }, 350);

    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [customerPhone, membershipRefreshCount]);

  useEffect(() => {
    if (!membershipCanBeUsed) setUseMembershipQuota(false);
  }, [membershipCanBeUsed]);

  useEffect(() => {
    if (!canBundleMembership) setMembershipBundlePackageCode(null);
  }, [canBundleMembership]);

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

  const handleMembershipApplication = async (packageCode: MembershipPackageCode) => {
    const normalizedPhone = normalizeIndonesianPhone(customerPhone);
    if (!normalizedPhone || customerName.trim().length < 2) {
      setMembershipError('Periksa nama dan nomor WhatsApp sebelum mendaftar CampusCut Pass.');
      return;
    }

    setMembershipSubmitting(true);
    setMembershipBundlePackageCode(null);
    setMembershipError(null);
    setMembershipFeedback(null);
    setMembershipWhatsAppUrl(null);
    try {
      const result = await createMembershipApplication({
        customer_name: customerName.trim(),
        customer_phone: normalizedPhone,
        package_code: packageCode
      });
      setCustomerMembership(result.membership);
      setMembershipFeedback(result.message);
      const summary = [
        'PENDAFTARAN CAMPUSCUT PASS',
        `ID pengajuan: ${result.membership.membership_id}`,
        `Nama: ${result.membership.customer_name}`,
        `No. HP: ${result.membership.customer_phone}`,
        `Paket: ${result.membership.package_name}`,
        `Harga: ${formatRupiah(result.membership.package_price)}`,
        `Kuota: ${result.membership.quota_total}x layanan`,
        'Status: PENDING - menunggu verifikasi pembayaran'
      ].join('\n');
      setMembershipWhatsAppUrl(
        `https://wa.me/${BUSINESS_WHATSAPP_NUMBER}?${new URLSearchParams({ text: summary })}`
      );
    } catch (error) {
      setMembershipError(
        error instanceof Error ? error.message : 'Gagal mengajukan CampusCut Pass.'
      );
    } finally {
      setMembershipSubmitting(false);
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
    if (membershipBundlePackageCode && !canBundleMembership) {
      setErrorMessage(
        'Nomor ini memiliki pengajuan atau membership aktif. Perbarui status member atau gunakan kuota yang tersedia.'
      );
      return;
    }
    if (
      membershipBundlePackageCode &&
      serviceType === 'Haircare & Hair Tonic Treatment'
    ) {
      setErrorMessage('CampusCut Pass hanya dapat dibundel dengan layanan cukur.');
      return;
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
        hair_style_code: hairStyleCode,
        use_membership_quota: useMembershipQuota,
        membership_id: useMembershipQuota ? activeMembership?.membership_id : undefined,
        membership_bundle_package_code: hasMembershipBundle
          ? selectedBundlePackage?.code
          : undefined,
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
      if (result.membership) {
        setCustomerMembership(result.membership);
        setMembershipFeedback(
          'Pengajuan bundling tersimpan. Membership akan aktif otomatis setelah pembayaran booking dikonfirmasi Capster.'
        );
        setMembershipWhatsAppUrl(null);
      } else if (result.order.membership_used && customerMembership) {
        setCustomerMembership({
          ...customerMembership,
          quota_remaining: Math.max(0, customerMembership.quota_remaining - 1)
        });
      }
      if (result.order.hair_profile_notes) {
        setHairProfile({
          preferred_style: result.order.hair_profile_style,
          preference_notes: result.order.hair_profile_notes,
          updated_at: new Date().toISOString(),
          updated_by_name: result.order.stylist_name
        });
      }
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

      {successOrder &&
        createPortal(
          <div
            className="success-modal-backdrop fixed inset-0 z-[100] flex items-end justify-center bg-slate-950/85 p-0 backdrop-blur-sm sm:items-center sm:p-4"
            onClick={(event) => {
              if (event.target === event.currentTarget) setSuccessOrder(null);
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="booking-success-title"
              aria-describedby="booking-success-description"
              className="success-modal-card relative flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-emerald-400/25 bg-slate-900 shadow-2xl shadow-emerald-950/50 sm:max-h-[85dvh] sm:max-w-lg sm:rounded-2xl"
            >
              <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-emerald-500/10 to-transparent" />
              <button
                type="button"
                onClick={() => setSuccessOrder(null)}
                aria-label="Tutup konfirmasi pesanan"
                className="absolute right-3 top-3 z-10 rounded-full border border-slate-700 bg-slate-950/70 p-2 text-slate-400 transition hover:border-slate-500 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>

              <header className="relative shrink-0 px-5 pb-4 pt-5 text-center sm:px-6 sm:pt-6">
                <div className="flex flex-col items-center">
                  <span className="success-check-icon mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-emerald-400/30 bg-emerald-400/10 text-emerald-300 shadow-lg shadow-emerald-950/40 sm:h-14 sm:w-14">
                    <CheckCircle2 className="h-7 w-7" />
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-300">
                    <Sparkles className="h-3 w-3" />
                    Pesanan berhasil tersimpan
                  </span>
                  <h2
                    id="booking-success-title"
                    className="mt-2 text-lg font-extrabold tracking-tight text-white sm:text-xl"
                  >
                    Pesanan berhasil dibuat!
                  </h2>
                  <p id="booking-success-description" className="mt-1 text-xs text-slate-400 sm:text-sm">
                    Detail pesanan Anda sudah tersimpan. Simpan kode ini untuk referensi.
                  </p>
                  <p className="mt-3 rounded-xl border border-emerald-400/20 bg-slate-950/70 px-4 py-1.5 font-mono text-base font-bold tracking-wider text-emerald-300 sm:text-lg">
                    {successOrder.order_code}
                  </p>
                </div>
              </header>

              <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6">
                <dl className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                    <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Nama Pelanggan
                    </dt>
                    <dd className="mt-1 break-words text-sm font-semibold text-slate-100">
                      {successOrder.customer_name}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                    <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Mode Layanan
                    </dt>
                    <dd className="mt-1 text-sm font-semibold text-slate-100">
                      {successOrder.service_mode === 'HOME_SERVICE'
                        ? 'Home-Service (Ke Kos)'
                        : 'Pop-Up Booth'}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 sm:col-span-2">
                    <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      {successOrder.service_mode === 'HOME_SERVICE'
                        ? 'Alamat / Patokan'
                        : 'Lokasi Booth'}
                    </dt>
                    <dd className="mt-1 break-words text-sm font-semibold text-slate-100">
                      {successLocationAddress}
                    </dd>
                    <dd className="mt-1 font-mono text-xs text-slate-400">
                      {successLocationCoordinates}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                    <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Jadwal (WIB)
                    </dt>
                    <dd className="mt-1 text-sm font-semibold text-slate-100">
                      {formatWibDateTime(successOrder.scheduled_at)}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                    <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Capster
                    </dt>
                    <dd className="mt-1 break-words text-sm font-semibold text-slate-100">
                      {successOrder.stylist_name || 'Belum ditetapkan'}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-emerald-400/20 bg-emerald-400/[0.06] p-3 sm:col-span-2">
                    <dt className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300/70">
                      Total Biaya
                    </dt>
                    <dd className="mt-1 flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-xl font-extrabold text-emerald-300">
                        {formatRupiah(successOrder.total_price)}
                      </span>
                      <span className="text-xs text-slate-400">{successPaymentLabel}</span>
                    </dd>
                  </div>
                </dl>

                <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-slate-800 pt-3">
                  {businessWhatsAppLink && (
                    <a
                      href={businessWhatsAppLink}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-medium text-slate-400 underline decoration-slate-600 underline-offset-4 transition hover:text-emerald-300"
                    >
                      Konfirmasi pembayaran ke CampusCut
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleCopySummary(successOrder)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 underline decoration-slate-600 underline-offset-4 transition hover:text-emerald-300"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Salin ringkasan
                  </button>
                  {copyFeedback && (
                    <span role="status" className="w-full text-center text-xs text-emerald-300">
                      {copyFeedback}
                    </span>
                  )}
                  {!stylistWhatsAppLink && (
                    <span className="w-full text-center text-xs text-amber-300">
                      Nomor WhatsApp Capster belum tersedia pada detail pesanan.
                    </span>
                  )}
                </div>
              </div>

              <footer className="relative shrink-0 border-t border-slate-800 bg-slate-900 px-5 py-4 pb-6 sm:px-6 sm:pb-4">
                <div className="grid gap-2 sm:grid-cols-2">
                  {stylistWhatsAppLink ? (
                    <a
                      href={stylistWhatsAppLink}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-bold text-slate-950 transition hover:bg-emerald-400"
                    >
                      <MessageCircle className="h-4 w-4" />
                      Kirim ke WhatsApp
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled
                      title="Nomor WhatsApp Capster belum tersedia."
                      className="inline-flex min-h-11 cursor-not-allowed items-center justify-center gap-2 rounded-xl bg-emerald-500/40 px-4 py-3 text-sm font-bold text-slate-950/70"
                    >
                      <MessageCircle className="h-4 w-4" />
                      WhatsApp tidak tersedia
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onGoToOrders}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-sm font-bold text-slate-100 transition hover:border-slate-600 hover:bg-slate-700"
                  >
                    <CalendarDays className="h-4 w-4" />
                    Lihat Pesanan
                  </button>
                  <button
                    type="button"
                    onClick={onStartNewBooking}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm font-bold text-emerald-200 transition hover:bg-emerald-500/20 sm:col-span-2"
                  >
                    <Sparkles className="h-4 w-4" />
                    Tutup / Pesan Lagi
                  </button>
                </div>
              </footer>
            </section>
          </div>,
          document.body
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

          {serviceMode === 'HOME_SERVICE' && (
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
                    {' · '}estimasi ongkir {formatRupiah(estimatedDeliveryFee)}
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
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="customer_phone"
                  className="text-xs font-medium text-slate-300"
                >
                  No. WhatsApp
                </label>
                <button
                  type="button"
                  disabled={memberLoading}
                  onClick={() => {
                    setMemberLoading(true);
                    setMembershipStatusVerified(false);
                    setMembershipError(null);
                    setMembershipRefreshCount((count) => count + 1);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2 py-1 text-[10px] font-semibold text-slate-300 transition hover:border-emerald-500/40 hover:text-emerald-300 disabled:cursor-wait disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${memberLoading ? 'animate-spin' : ''}`} />
                  Cek Status
                </button>
              </div>
              <input
                id="customer_phone"
                type="tel"
                required
                value={customerPhone}
                onChange={(e) => {
                  setMembershipBundlePackageCode(null);
                  setMembershipStatusVerified(false);
                  setCustomerMembership(null);
                  setUseMembershipQuota(false);
                  setCustomerPhone(e.target.value);
                }}
                placeholder="0812xxxxxxxx"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>
          </div>

          <section className="space-y-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.04] p-4">
            <div className="flex items-start gap-3">
              <span className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2 text-emerald-300">
                <BadgeCheck className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-bold text-white">CampusCut Pass</h2>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-400">
                  Membership bulanan berlaku 30 hari sejak Capster mengaktifkan setelah
                  memverifikasi pembayaran.
                </p>
              </div>
            </div>

            {memberLoading ? (
              <p role="status" className="text-xs text-slate-400">
                Memeriksa status membership...
              </p>
            ) : activeMembership ? (
              <div className="rounded-xl border border-emerald-500/30 bg-slate-950/70 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300">
                    <BadgeCheck className="h-3.5 w-3.5" />
                    Member Aktif
                  </span>
                  <span className="text-xs font-semibold text-white">
                    Sisa Kuota: {activeMembership.quota_remaining}/{activeMembership.quota_total}
                  </span>
                </div>
                <p className="mt-2 text-xs text-slate-300">
                  {activeMembership.package_name} · aktif sampai{' '}
                  {formatMembershipExpiry(activeMembership.expires_at)}
                </p>
                <label className="mt-3 flex cursor-pointer items-start gap-2 rounded-lg border border-slate-800 bg-slate-900 p-3 text-xs text-slate-200">
                  <input
                    type="checkbox"
                    checked={useMembershipQuota}
                    disabled={!membershipCanBeUsed}
                    onChange={(event) => setUseMembershipQuota(event.target.checked)}
                    className="mt-0.5 accent-emerald-500"
                  />
                  <span>
                    Gunakan 1 kuota untuk menanggung tarif dasar
                    {activeMembership.package_code === 'NEAT_2' &&
                      serviceMode === 'HOME_SERVICE' &&
                      membershipDistanceKm <= 2 &&
                      ' dan ongkir Home-Service (jarak maksimal 2 km)'}
                    {!membershipCanBeUsed &&
                      (activeMembership.quota_remaining <= 0
                        ? ' — kuota sudah habis'
                        : ' — kuota hanya untuk layanan cukur')}
                  </span>
                </label>
              </div>
            ) : customerMembership?.status === 'PENDING' ? (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
                <p className="text-xs font-bold text-amber-200">
                  {customerMembership.is_bundled
                    ? `Bundling ${customerMembership.package_name} menunggu pembayaran booking.`
                    : `Pengajuan ${customerMembership.package_name} menunggu verifikasi pembayaran.`}
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  {customerMembership.is_bundled
                    ? 'Kuota pertama sudah dicadangkan untuk booking ini; Capster akan mengaktifkan membership saat pembayaran booking dikonfirmasi.'
                    : 'Kuota dan masa aktif dimulai setelah Capster mengonfirmasi pembayaran.'}
                </p>
                {pendingMembershipWhatsappUrl && (
                  <a
                    href={pendingMembershipWhatsappUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-3 inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Konfirmasi via WhatsApp
                  </a>
                )}
              </div>
            ) : customerMembership?.status === 'EXPIRED' ? (
              <p className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-400">
                Membership sebelumnya telah berakhir. Pilih paket untuk mengajukan kembali.
              </p>
            ) : null}

            {membershipError && (
              <p role="alert" className="text-xs text-rose-300">
                {membershipError}
              </p>
            )}
            {membershipFeedback && (
              <p role="status" className="text-xs text-emerald-300">
                {membershipFeedback}
              </p>
            )}
            {membershipWhatsAppUrl && customerMembership?.status === 'PENDING' && (
              <a
                href={membershipWhatsAppUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                Lanjutkan Konfirmasi WhatsApp
              </a>
            )}

            {!memberLoading &&
              membershipStatusVerified &&
              (!customerMembership || customerMembership.status === 'EXPIRED') && (
                <>
                <div className="grid gap-2 sm:grid-cols-2">
                  {CAMPUSCUT_PASS_PACKAGES.map((membershipPackage) => (
                    <div
                      key={membershipPackage.code}
                      className="flex flex-col rounded-xl border border-slate-800 bg-slate-950/70 p-3"
                    >
                      <p className="text-xs font-bold text-white">{membershipPackage.name}</p>
                      <p className="mt-1 text-lg font-extrabold text-emerald-300">
                        {formatRupiah(membershipPackage.price)}
                      </p>
                      <p className="mt-1 min-h-10 text-[11px] leading-relaxed text-slate-400">
                        {membershipPackage.benefit}
                      </p>
                      <button
                        type="button"
                        aria-pressed={membershipBundlePackageCode === membershipPackage.code}
                        disabled={
                          membershipSubmitting ||
                          serviceType === 'Haircare & Hair Tonic Treatment'
                        }
                        onClick={() => {
                          setMembershipBundlePackageCode((current) =>
                            current === membershipPackage.code ? null : membershipPackage.code
                          );
                          setUseMembershipQuota(false);
                          setMembershipError(null);
                        }}
                        className={`mt-3 rounded-lg border px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                          membershipBundlePackageCode === membershipPackage.code
                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                            : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20'
                        }`}
                      >
                        {membershipBundlePackageCode === membershipPackage.code
                          ? 'Dipilih untuk Pesanan Ini'
                          : 'Daftar + Pesan Sekarang'}
                      </button>
                      <button
                        type="button"
                        disabled={membershipSubmitting}
                        onClick={() => void handleMembershipApplication(membershipPackage.code)}
                        className="mt-2 rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-300 transition hover:border-slate-600 hover:bg-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {membershipSubmitting ? 'Mengajukan...' : 'Daftar Mandiri'}
                      </button>
                    </div>
                  ))}
                </div>
                {membershipBundlePackageCode &&
                  serviceType === 'Haircare & Hair Tonic Treatment' && (
                    <p className="text-xs text-amber-200">
                      Ubah pilihan layanan ke layanan cukur untuk memakai bundling CampusCut Pass.
                    </p>
                  )}
              </>
              )}
          </section>

          {hairProfile && (
            <section className="rounded-xl border border-sky-500/25 bg-sky-500/5 p-3.5">
              <div className="flex items-center gap-2 text-xs font-bold text-sky-200">
                <Sparkles className="h-4 w-4" />
                Catatan Gaya Terakhir
              </div>
              <p className="mt-2 text-sm font-semibold text-white">
                {hairProfile.preferred_style || 'Preferensi pelanggan'}
              </p>
              <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-300">
                {hairProfile.preference_notes}
              </p>
            </section>
          )}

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

          <fieldset>
            <legend className="mb-2 text-xs font-medium text-slate-300">
              Lookbook — Pilih Gaya Rambut
            </legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {LOOKBOOK_STYLES.map((style) => {
                const selected = hairStyleCode === style.code;
                return (
                  <button
                    key={style.code}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setHairStyleCode(style.code)}
                    className={`rounded-xl border p-3 text-left transition active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                      selected
                        ? 'border-emerald-500/60 bg-emerald-500/10'
                        : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                    }`}
                  >
                    <span className="flex items-center gap-2 text-xs font-bold text-white">
                      <Scissors className="h-3.5 w-3.5 text-emerald-300" />
                      {style.name}
                    </span>
                    <span className="mt-1 block text-[11px] leading-relaxed text-slate-400">
                      {style.description}
                    </span>
                    <span className="mt-1 block text-[10px] leading-relaxed text-slate-500">
                      {style.faceRecommendation}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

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

          {serviceMode === 'BOOTH' && (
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
              {membershipDiscount > 0 && (
                <div className="flex items-start justify-between gap-4 text-emerald-300">
                  <span>
                    Potongan Kuota Member
                    <span className="mt-0.5 block text-[11px] text-slate-500">
                      1 kuota {selectedBundlePackage?.name || activeMembership?.package_name} menanggung tarif cukur
                    </span>
                  </span>
                  <span className="shrink-0 font-medium">
                    −{formatRupiah(membershipDiscount)}
                  </span>
                </div>
              )}
              {hasMembershipBundle && selectedBundlePackage && (
                <div className="flex items-start justify-between gap-4 text-sky-200">
                  <span>
                    Pembelian CampusCut Pass
                    <span className="mt-0.5 block text-[11px] text-slate-500">
                      {selectedBundlePackage.name} · membership aktif setelah pembayaran booking
                    </span>
                  </span>
                  <span className="shrink-0 font-medium">
                    {formatRupiah(selectedBundlePackage.price)}
                  </span>
                </div>
              )}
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
                    ? formatRupiah(estimatedDeliveryFee)
                    : 'Gratis'}
                </span>
              </div>
            </div>

            <div className="border-t border-dashed border-slate-700 px-4 py-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-bold text-slate-200">Total Biaya</span>
                <span className="text-xl font-extrabold tracking-tight text-emerald-300">
                  {formatRupiah(estimatedTotal)}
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
            aria-busy={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? (
              <span role="status" aria-live="polite" className="inline-flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Memproses Pesanan...
              </span>
            ) : (
              hasMembershipBundle
                ? <>Daftar Pass &amp; Pesan ({formatRupiah(estimatedTotal)})</>
                : useMembershipQuota && estimatedTotal === 0
                  ? 'Konfirmasi Pesanan · Lunas via Kuota Member'
                  : <>Konfirmasi Pesanan ({formatRupiah(estimatedTotal)})</>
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
