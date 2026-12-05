const MEMBERSHIP_PACKAGES = Object.freeze({
  REGULAR_1: Object.freeze({
    code: 'REGULAR_1',
    name: 'Paket Reguler',
    price: 35000,
    quota: 1
  }),
  NEAT_2: Object.freeze({
    code: 'NEAT_2',
    name: 'Paket Rapi Terus',
    price: 65000,
    quota: 2
  })
});

const HAIR_STYLES = Object.freeze({
  TWO_BLOCK: 'Two Block',
  FRENCH_CROP: 'French Crop',
  TAPER_FADE: 'Taper Fade',
  MULLET: 'Mullet',
  BUZZ_CUT: 'Buzz Cut',
  CUSTOM: 'Custom / Konsultasi di Tempat'
});

const MEMBERSHIP_ELIGIBLE_SERVICE_TYPES = new Set([
  'Cukur & Styling Mahasiswa',
  'Fade / Undercut + Cuci Rambut',
  'Cukur + Perapihan Jenggot'
]);

function getMembershipPackage(packageCode) {
  return MEMBERSHIP_PACKAGES[packageCode] || null;
}

function mapMembershipRow(row) {
  return {
    membership_id: Number(row.membership_id),
    customer_id: Number(row.customer_id),
    customer_name: row.customer_name,
    customer_phone: row.customer_phone,
    package_code: row.package_code,
    package_name: row.package_name,
    package_price: Number(row.package_price),
    quota_total: Number(row.quota_total),
    quota_remaining: Number(row.quota_remaining),
    status: row.status,
    requested_at: row.requested_at,
    activated_at: row.activated_at || null,
    expires_at: row.expires_at || null,
    activated_by_name: row.activated_by_name || null,
    is_bundled: Number(row.is_bundled) === 1
  };
}

function isMembershipEligibleService(serviceType) {
  return MEMBERSHIP_ELIGIBLE_SERVICE_TYPES.has(serviceType);
}

function canRedeemMembership(membership, now = Date.now()) {
  if (
    !membership ||
    membership.status !== 'ACTIVE' ||
    !getMembershipPackage(membership.package_code) ||
    !Number.isInteger(Number(membership.quota_remaining)) ||
    Number(membership.quota_remaining) <= 0
  ) {
    return false;
  }

  const expiresAt =
    membership.expires_at instanceof Date
      ? membership.expires_at.getTime()
      : Date.parse(String(membership.expires_at || ''));
  return Number.isFinite(expiresAt) && expiresAt > now;
}

function calculateMembershipCharge({
  serviceMode,
  distanceKm,
  basePrice,
  deliveryFee,
  packageCode = null,
  useQuota = false
}) {
  if (!Number.isFinite(basePrice) || basePrice < 0) {
    throw new TypeError('Tarif dasar tidak valid.');
  }
  if (!Number.isFinite(deliveryFee) || deliveryFee < 0) {
    throw new TypeError('Ongkir tidak valid.');
  }
  if (!['BOOTH', 'HOME_SERVICE'].includes(serviceMode)) {
    throw new TypeError('Mode layanan tidak valid.');
  }

  const membershipPackage = useQuota ? getMembershipPackage(packageCode) : null;
  if (useQuota && !membershipPackage) {
    throw new TypeError('Paket membership tidak valid.');
  }

  const membershipDiscount = useQuota ? basePrice : 0;
  const waivedDelivery =
    useQuota &&
    serviceMode === 'HOME_SERVICE' &&
    packageCode === 'NEAT_2' &&
    Number.isFinite(distanceKm) &&
    distanceKm <= 2;
  const finalDeliveryFee = serviceMode === 'HOME_SERVICE'
    ? waivedDelivery
      ? 0
      : deliveryFee
    : 0;
  const totalPrice = basePrice - membershipDiscount + finalDeliveryFee;

  return {
    basePrice,
    membershipDiscount,
    deliveryFee: finalDeliveryFee,
    totalPrice,
    quotaUsed: useQuota,
    paymentStatus: useQuota && totalPrice === 0 ? 'PAID' : 'PENDING'
  };
}

function calculateBundledMembershipCharge({
  serviceMode,
  distanceKm,
  basePrice,
  deliveryFee,
  packageCode
}) {
  if (!Number.isFinite(basePrice) || basePrice < 0) {
    throw new TypeError('Tarif dasar tidak valid.');
  }
  if (!Number.isFinite(deliveryFee) || deliveryFee < 0) {
    throw new TypeError('Ongkir tidak valid.');
  }
  if (!['BOOTH', 'HOME_SERVICE'].includes(serviceMode)) {
    throw new TypeError('Mode layanan tidak valid.');
  }

  const membershipPackage = getMembershipPackage(packageCode);
  if (!membershipPackage) {
    throw new TypeError('Paket membership tidak valid.');
  }

  const waivedDelivery =
    serviceMode === 'HOME_SERVICE' &&
    packageCode === 'NEAT_2' &&
    Number.isFinite(distanceKm) &&
    distanceKm <= 2;
  const finalDeliveryFee =
    serviceMode === 'HOME_SERVICE' && !waivedDelivery ? deliveryFee : 0;

  return {
    basePrice,
    membershipDiscount: basePrice,
    membershipPurchaseAmount: membershipPackage.price,
    deliveryFee: finalDeliveryFee,
    totalPrice: membershipPackage.price + finalDeliveryFee,
    quotaUsed: true,
    paymentStatus: 'PENDING'
  };
}

function canCancelPaidMembershipBooking({
  currentStatus,
  nextStatus,
  membershipId,
  totalAmount
}) {
  return (
    currentStatus === 'PAID' &&
    nextStatus === 'CANCELLED' &&
    Number.isInteger(Number(membershipId)) &&
    Number(membershipId) > 0 &&
    Number(totalAmount) === 0
  );
}

function getBundledMembershipLifecycleAction({
  currentStatus,
  nextStatus,
  membershipPurchaseAmount
}) {
  const purchaseAmount = Number(membershipPurchaseAmount);
  if (!Number.isFinite(purchaseAmount) || purchaseAmount <= 0) return null;
  if (currentStatus !== 'PENDING') return null;
  if (nextStatus === 'PAID') return 'ACTIVATE';
  if (nextStatus === 'CANCELLED') return 'EXPIRE';
  return null;
}

module.exports = {
  HAIR_STYLES,
  MEMBERSHIP_ELIGIBLE_SERVICE_TYPES,
  MEMBERSHIP_PACKAGES,
  canCancelPaidMembershipBooking,
  canRedeemMembership,
  calculateBundledMembershipCharge,
  calculateMembershipCharge,
  getBundledMembershipLifecycleAction,
  getMembershipPackage,
  isMembershipEligibleService,
  mapMembershipRow
};
