import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  getPlatformFee,
  evaluatePromoCode,
  LAUNCH_PROMO_CODE,
} from '../src/services/pricingService';
import {
  parseAreaAndCity,
  isDeoriaLocation,
} from '../src/services/availabilityService';
import {
  validateDeoriaLandmark,
  generateSecureOtp,
  maskPhoneNumber,
  maskEmailAddress,
  toTitleCase,
  isNewHelper,
} from '../src/utils/formatters';
import { getRouteSeoMeta } from '../src/config/seoRoutes';
import type { Booking } from '../src/types';

describe('Pricing & MADADDO promo evaluation', () => {
  it('computes tiered booking fees accurately', () => {
    assert.equal(getPlatformFee(119), 29);
    assert.equal(getPlatformFee(499), 29);
    assert.equal(getPlatformFee(500), 49);
    assert.equal(getPlatformFee(1499), 49);
    assert.equal(getPlatformFee(1500), 79);
    assert.equal(getPlatformFee(1000, false, true), 199);
    assert.equal(getPlatformFee(299, true, false), 59);
  });

  it('enforces single-use MADADDO rules across auth and prior bookings', () => {
    const anon = evaluatePromoCode('madaddo', 29, null, []);
    assert.equal(anon.valid, false);

    const wrong = evaluatePromoCode('FREE100', 29, 'user-1', []);
    assert.equal(wrong.valid, false);

    const validFirst = evaluatePromoCode(' MADADDO ', 49, 'user-new-1', []);
    assert.equal(validFirst.valid, true);
    assert.equal(validFirst.code, LAUNCH_PROMO_CODE);
    assert.equal(validFirst.finalPlatformFee, 0);
    assert.equal(validFirst.discountAmount, 49);

    const priorBooking: Booking = {
      id: 'b-1',
      customerId: 'user-repeat-1',
      workerId: 'w-1',
      workerName: 'Helper',
      service: 'cleaner',
      date: '2026-12-01',
      time: '10:00 AM',
      status: 'completed',
      paymentStatus: 'promo_waived',
      fee: 0,
      platform_fee: 0,
      amount: 149,
      totalAmount: 149,
    };

    const repeatAttempt = evaluatePromoCode('MADADDO', 29, 'user-repeat-1', [priorBooking]);
    assert.equal(repeatAttempt.valid, false);
  });
});

describe('Multi-city location & availability parsing', () => {
  it('detects Deoria localities vs external searched cities cleanly', () => {
    assert.equal(isDeoriaLocation('Deoria (All Areas)'), true);
    assert.equal(isDeoriaLocation('Raghav Nagar'), true);
    assert.equal(isDeoriaLocation('Gorakhpur'), false);

    const deoriaColony = parseAreaAndCity('Bhatwaliya');
    assert.deepEqual(deoriaColony, {
      city: 'Deoria',
      area: 'Bhatwaliya',
      isComingSoon: false,
      isDeoriaScope: true,
    });

    const externalCity = parseAreaAndCity('Lucknow');
    assert.deepEqual(externalCity, {
      city: 'Lucknow',
      area: 'Lucknow',
      isComingSoon: false,
      isDeoriaScope: false,
    });

    const explicitPair = parseAreaAndCity('Gomti Nagar (Lucknow)');
    assert.deepEqual(explicitPair, {
      city: 'Lucknow',
      area: 'Gomti Nagar',
      isComingSoon: false,
      isDeoriaScope: false,
    });
  });
});

describe('Formatters, landmark validation & OTP security', () => {
  it('validates landmarks across Deoria and non-Deoria cities', () => {
    assert.ok(validateDeoriaLandmark('123', 'Raghav Nagar', 'Deoria'));
    assert.ok(validateDeoriaLandmark('Raghav Nagar', 'Raghav Nagar', 'Deoria'));
    assert.ok(validateDeoriaLandmark('Lucknow', 'Gomti Nagar', 'Lucknow'));
    assert.equal(validateDeoriaLandmark('House 14, Near SBI Gate', 'Gomti Nagar', 'Lucknow'), null);
  });

  it('generates valid 4-digit numeric OTPs', () => {
    for (let i = 0; i < 100; i += 1) {
      const otp = generateSecureOtp();
      assert.match(otp, /^[1-9]\d{3}$/);
    }
  });

  it('masks PII and formats names accurately', () => {
    assert.equal(maskPhoneNumber('9876543210'), '••••••3210');
    assert.equal(maskEmailAddress('alok@madadmitra.work'), 'al***@madadmitra.work');
    assert.equal(toTitleCase('raghav nagar cc road'), 'Raghav Nagar CC Road');
    assert.equal(isNewHelper({ jobs: 0 }), true);
    assert.equal(isNewHelper({ jobs: 5, reviewsCount: 4 }), false);
  });
});

describe('SEO route metadata', () => {
  it('marks indexable public routes and noindex internal routes properly', () => {
    const home = getRouteSeoMeta('home');
    assert.equal(home.robots, 'index, follow');
    assert.equal(home.canonicalPath, '/');

    const cleaner = getRouteSeoMeta('category', 'cleaner');
    assert.equal(cleaner.robots, 'index, follow');
    assert.equal(cleaner.canonicalPath, '/category?service=cleaner');

    const admin = getRouteSeoMeta('admin');
    assert.equal(admin.robots, 'noindex, follow');

    const bookings = getRouteSeoMeta('bookings');
    assert.equal(bookings.robots, 'noindex, follow');
  });
});
