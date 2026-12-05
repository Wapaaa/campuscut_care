const test = require('node:test');
const assert = require('node:assert/strict');
const {
  HAIR_STYLES,
  MEMBERSHIP_PACKAGES,
  canCancelPaidMembershipBooking,
  canRedeemMembership,
  calculateBundledMembershipCharge,
  calculateMembershipCharge,
  getBundledMembershipLifecycleAction,
  getMembershipPackage,
  isMembershipEligibleService,
  mapMembershipRow
} = require('../membership');

test('membership API mapping preserves activation audit name and UTC timestamp', () => {
  const mapped = mapMembershipRow({
    membership_id: 14,
    customer_id: 27,
    customer_name: 'Customer',
    customer_phone: '628123456789',
    package_code: 'REGULAR_1',
    package_name: 'Paket Reguler',
    package_price: 35000,
    quota_total: 1,
    quota_remaining: 1,
    status: 'ACTIVE',
    requested_at: '2026-12-01T10:00:00Z',
    activated_at: '2026-12-02T10:30:00Z',
    expires_at: '2027-01-01T10:30:00Z',
    activated_by_name: 'Yadi',
    is_bundled: 1
  });

  assert.equal(mapped.activated_by_name, 'Yadi');
  assert.equal(mapped.activated_at, '2026-12-02T10:30:00Z');
  assert.equal(mapped.is_bundled, true);
});

test('membership API mapping tolerates activation metadata missing on legacy rows', () => {
  const mapped = mapMembershipRow({
    membership_id: 14,
    customer_id: 27,
    package_price: 35000,
    quota_total: 1,
    quota_remaining: 1,
    status: 'ACTIVE'
  });

  assert.equal(mapped.activated_by_name, null);
  assert.equal(mapped.activated_at, null);
  assert.equal(mapped.is_bundled, false);
});

test('membership package catalog matches the agreed price and quotas', () => {
  assert.deepEqual(getMembershipPackage('REGULAR_1'), {
    code: 'REGULAR_1',
    name: 'Paket Reguler',
    price: 35000,
    quota: 1
  });
  assert.deepEqual(getMembershipPackage('NEAT_2'), {
    code: 'NEAT_2',
    name: 'Paket Rapi Terus',
    price: 65000,
    quota: 2
  });
  assert.equal(getMembershipPackage('UNKNOWN'), null);
  assert.equal(Object.keys(MEMBERSHIP_PACKAGES).length, 2);
});

test('only active, unexpired membership with remaining quota can be redeemed', () => {
  const now = Date.parse('2026-12-05T07:00:00Z');
  const eligible = {
    status: 'ACTIVE',
    package_code: 'REGULAR_1',
    quota_remaining: 1,
    expires_at: '2026-12-06T07:00:00Z'
  };
  assert.equal(canRedeemMembership(eligible, now), true);
  assert.equal(canRedeemMembership({ ...eligible, status: 'PENDING' }, now), false);
  assert.equal(
    canRedeemMembership({ ...eligible, expires_at: '2026-12-05T06:59:59Z' }, now),
    false
  );
  assert.equal(canRedeemMembership({ ...eligible, quota_remaining: 0 }, now), false);
  assert.equal(canRedeemMembership({ ...eligible, package_code: 'INVALID' }, now), false);
});

test('membership quota is limited to haircut service selections', () => {
  assert.equal(isMembershipEligibleService('Cukur & Styling Mahasiswa'), true);
  assert.equal(isMembershipEligibleService('Fade / Undercut + Cuci Rambut'), true);
  assert.equal(isMembershipEligibleService('Cukur + Perapihan Jenggot'), true);
  assert.equal(isMembershipEligibleService('Haircare & Hair Tonic Treatment'), false);
  assert.equal(isMembershipEligibleService('Unlisted service'), false);
});

test('a redeemed quota covers the base fare and Rapi Terus waives home delivery up to 2 km', () => {
  assert.deepEqual(
    calculateMembershipCharge({
      serviceMode: 'HOME_SERVICE',
      distanceKm: 2,
      basePrice: 35000,
      deliveryFee: 4000,
      packageCode: 'NEAT_2',
      useQuota: true
    }),
    {
      basePrice: 35000,
      membershipDiscount: 35000,
      deliveryFee: 0,
      totalPrice: 0,
      quotaUsed: true,
      paymentStatus: 'PAID'
    }
  );
});

test('Rapi Terus delivery benefit stops above 2 km and does not apply to Reguler', () => {
  const beyondLimit = calculateMembershipCharge({
    serviceMode: 'HOME_SERVICE',
    distanceKm: 2.004,
    basePrice: 35000,
    deliveryFee: 5000,
    packageCode: 'NEAT_2',
    useQuota: true
  });
  assert.equal(beyondLimit.deliveryFee, 5000);
  assert.equal(beyondLimit.totalPrice, 5000);
  assert.equal(beyondLimit.paymentStatus, 'PENDING');

  const regular = calculateMembershipCharge({
    serviceMode: 'HOME_SERVICE',
    distanceKm: 1,
    basePrice: 35000,
    deliveryFee: 2000,
    packageCode: 'REGULAR_1',
    useQuota: true
  });
  assert.equal(regular.deliveryFee, 2000);
  assert.equal(regular.totalPrice, 2000);
  assert.equal(regular.paymentStatus, 'PENDING');
});

test('bundled membership charges the package plus remaining delivery, never the first haircut fare', () => {
  const neatWithinTwoKm = calculateBundledMembershipCharge({
    serviceMode: 'HOME_SERVICE',
    distanceKm: 2,
    basePrice: 35000,
    deliveryFee: 4000,
    packageCode: 'NEAT_2'
  });
  assert.deepEqual(neatWithinTwoKm, {
    basePrice: 35000,
    membershipDiscount: 35000,
    membershipPurchaseAmount: 65000,
    deliveryFee: 0,
    totalPrice: 65000,
    quotaUsed: true,
    paymentStatus: 'PENDING'
  });

  const regularHomeService = calculateBundledMembershipCharge({
    serviceMode: 'HOME_SERVICE',
    distanceKm: 1,
    basePrice: 35000,
    deliveryFee: 4000,
    packageCode: 'REGULAR_1'
  });
  assert.equal(regularHomeService.totalPrice, 39000);
  assert.equal(regularHomeService.deliveryFee, 4000);

  const booth = calculateBundledMembershipCharge({
    serviceMode: 'BOOTH',
    distanceKm: 0,
    basePrice: 35000,
    deliveryFee: 0,
    packageCode: 'REGULAR_1'
  });
  assert.equal(booth.totalPrice, 35000);
  assert.equal(booth.paymentStatus, 'PENDING');
});

test('bundled Rapi Terus charges normal delivery above two kilometers', () => {
  const charge = calculateBundledMembershipCharge({
    serviceMode: 'HOME_SERVICE',
    distanceKm: 2.001,
    basePrice: 35000,
    deliveryFee: 5000,
    packageCode: 'NEAT_2'
  });

  assert.equal(charge.membershipPurchaseAmount, 65000);
  assert.equal(charge.totalPrice, 70000);
  assert.equal(charge.paymentStatus, 'PENDING');
});

test('BOOTH membership bookings are paid by quota while a zero total without quota stays pending', () => {
  const boothCharge = calculateMembershipCharge({
    serviceMode: 'BOOTH',
    distanceKm: 0,
    basePrice: 35000,
    deliveryFee: 0,
    packageCode: 'REGULAR_1',
    useQuota: true
  });
  assert.equal(boothCharge.totalPrice, 0);
  assert.equal(boothCharge.paymentStatus, 'PAID');

  const noQuotaCharge = calculateMembershipCharge({
    serviceMode: 'BOOTH',
    distanceKm: 0,
    basePrice: 0,
    deliveryFee: 0
  });
  assert.equal(noQuotaCharge.totalPrice, 0);
  assert.equal(noQuotaCharge.paymentStatus, 'PENDING');
});

test('only zero-total PAID membership bookings qualify for cancellation', () => {
  const zeroTotalMembershipBooking = {
    currentStatus: 'PAID',
    nextStatus: 'CANCELLED',
    membershipId: 7,
    totalAmount: '0.00'
  };
  assert.equal(canCancelPaidMembershipBooking(zeroTotalMembershipBooking), true);
  assert.equal(
    canCancelPaidMembershipBooking({ ...zeroTotalMembershipBooking, membershipId: null }),
    false
  );
  assert.equal(
    canCancelPaidMembershipBooking({ ...zeroTotalMembershipBooking, totalAmount: 2000 }),
    false
  );
  assert.equal(
    canCancelPaidMembershipBooking({ ...zeroTotalMembershipBooking, nextStatus: 'PAID' }),
    false
  );
  assert.equal(
    canCancelPaidMembershipBooking({
      ...zeroTotalMembershipBooking,
      totalAmount: 35000
    }),
    false
  );
});

test('bundled memberships activate on confirmed payment and expire on unpaid cancellation', () => {
  const pendingBundle = {
    currentStatus: 'PENDING',
    membershipPurchaseAmount: 65000
  };
  assert.equal(
    getBundledMembershipLifecycleAction({ ...pendingBundle, nextStatus: 'PAID' }),
    'ACTIVATE'
  );
  assert.equal(
    getBundledMembershipLifecycleAction({ ...pendingBundle, nextStatus: 'CANCELLED' }),
    'EXPIRE'
  );
  assert.equal(
    getBundledMembershipLifecycleAction({
      ...pendingBundle,
      currentStatus: 'PAID',
      nextStatus: 'CANCELLED'
    }),
    null
  );
  assert.equal(
    getBundledMembershipLifecycleAction({
      currentStatus: 'PENDING',
      nextStatus: 'CANCELLED',
      membershipPurchaseAmount: 0
    }),
    null
  );
});

test('non-member booking retains full base fare and BOOTH has no delivery charge', () => {
  const boothCharge = calculateMembershipCharge({
    serviceMode: 'BOOTH',
    distanceKm: 0,
    basePrice: 35000,
    deliveryFee: 0
  });
  assert.equal(boothCharge.totalPrice, 35000);
  assert.equal(boothCharge.membershipDiscount, 0);
  assert.equal(boothCharge.paymentStatus, 'PENDING');

  const homeCharge = calculateMembershipCharge({
    serviceMode: 'HOME_SERVICE',
    distanceKm: 1,
    basePrice: 35000,
    deliveryFee: 2000
  });
  assert.equal(homeCharge.totalPrice, 37000);
});

test('unknown hairstyle values are not in the backend allowlist', () => {
  assert.deepEqual(Object.keys(HAIR_STYLES), [
    'TWO_BLOCK',
    'FRENCH_CROP',
    'TAPER_FADE',
    'MULLET',
    'BUZZ_CUT',
    'CUSTOM'
  ]);
});

test('membership charge rejects malformed price inputs and package codes', () => {
  assert.throws(
    () =>
      calculateMembershipCharge({
        serviceMode: 'HOME_SERVICE',
        distanceKm: 1,
        basePrice: 35000,
        deliveryFee: 2000,
        packageCode: 'UNTRUSTED',
        useQuota: true
      }),
    /Paket membership tidak valid/
  );
  assert.throws(
    () =>
      calculateMembershipCharge({
        serviceMode: 'BOOTH',
        basePrice: -1,
        deliveryFee: 0
      }),
    /Tarif dasar tidak valid/
  );
});
