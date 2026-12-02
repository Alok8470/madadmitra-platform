import type { Booking } from '../types';

/**
 * Shared dynamic tiered Platform & Suraksha Fee helper for MadadMitra.
 *
 * Tiers:
 * - Monthly Cook / Maid Packages (isMonthlyPackage === true): ₹199 One-Time Verification & Placement Fee
 * - Standard Services up to ₹499: ₹29 Platform & Suraksha Fee
 * - Standard Services ₹500 to ₹1,499: ₹49 Platform & Suraksha Fee
 * - Standard Services ₹1,500+: ₹79 Platform & Suraksha Fee
 * - 30-Min Emergency Dispatch (+₹30): House Maid & Cleaning only
 */
export function getPlatformFee(
  amount: number,
  isEmergency = false,
  isMonthlyPackage = false
): number {
  const safeAmount = Number.isFinite(amount) && amount > 0 ? amount : 0;

  let baseTierFee: number;
  if (isMonthlyPackage) {
    baseTierFee = 199;
  } else if (safeAmount >= 1500) {
    baseTierFee = 79;
  } else if (safeAmount >= 500) {
    baseTierFee = 49;
  } else {
    baseTierFee = 29;
  }

  return baseTierFee + (isEmergency ? 30 : 0);
}

export const LAUNCH_PROMO_CODE = 'MADADDO';
const USED_PROMO_STORAGE_PREFIX = 'madadmitra_promo_used_MADADDO_';
const PENDING_PROMO_STORAGE_KEY = 'madadmitra_pending_promo';

export function setPendingPromoCode(code: string | null): void {
  try {
    if (!code) {
      sessionStorage.removeItem(PENDING_PROMO_STORAGE_KEY);
    } else {
      sessionStorage.setItem(PENDING_PROMO_STORAGE_KEY, code.trim().toUpperCase());
    }
  } catch {
    // ignore storage errors
  }
}

export function getPendingPromoCode(): string | null {
  try {
    return sessionStorage.getItem(PENDING_PROMO_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function hasUsedLaunchPromo(userId: string | undefined | null, bookings: Booking[] = []): boolean {
  if (!userId) return false;
  try {
    if (localStorage.getItem(`${USED_PROMO_STORAGE_PREFIX}${userId}`) === '1') {
      return true;
    }
  } catch {
    // ignore storage errors
  }

  return bookings.some(
    (b) =>
      b.customerId === userId &&
      b.status !== 'cancelled' &&
      (b.platform_fee === 0 ||
        b.fee === 0 ||
        Boolean(b.notes && b.notes.toUpperCase().includes(LAUNCH_PROMO_CODE)))
  );
}

export function markLaunchPromoUsed(userId: string | undefined | null): void {
  if (!userId) return;
  try {
    localStorage.setItem(`${USED_PROMO_STORAGE_PREFIX}${userId}`, '1');
    sessionStorage.removeItem(PENDING_PROMO_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export interface PromoEvaluationResult {
  valid: boolean;
  code: string | null;
  discountAmount: number;
  finalPlatformFee: number;
  message: string;
}

/**
 * Evaluates promo code MADADDO against the logged-in account's redemption history.
 * When eligible, waives the entire booking/Suraksha fee to ₹0.
 */
export function evaluatePromoCode(
  rawCode: string,
  basePlatformFee: number,
  userId: string | undefined | null,
  bookings: Booking[] = []
): PromoEvaluationResult {
  const normalized = rawCode.trim().toUpperCase();
  if (!normalized) {
    return {
      valid: false,
      code: null,
      discountAmount: 0,
      finalPlatformFee: basePlatformFee,
      message: 'Enter a promo code (e.g., MADADDO).',
    };
  }

  if (normalized !== LAUNCH_PROMO_CODE) {
    return {
      valid: false,
      code: null,
      discountAmount: 0,
      finalPlatformFee: basePlatformFee,
      message: `Promo code "${normalized}" is not valid. Try ${LAUNCH_PROMO_CODE} on your first Deoria booking.`,
    };
  }

  if (!userId) {
    return {
      valid: false,
      code: null,
      discountAmount: 0,
      finalPlatformFee: basePlatformFee,
      message: `Please sign in to apply ${LAUNCH_PROMO_CODE} for a ₹0 first-booking fee.`,
    };
  }

  if (hasUsedLaunchPromo(userId, bookings)) {
    return {
      valid: false,
      code: null,
      discountAmount: 0,
      finalPlatformFee: basePlatformFee,
      message: `${LAUNCH_PROMO_CODE} is a first-booking offer and has already been used on this account.`,
    };
  }

  return {
    valid: true,
    code: LAUNCH_PROMO_CODE,
    discountAmount: basePlatformFee,
    finalPlatformFee: 0,
    message: `Applied ${LAUNCH_PROMO_CODE}: ₹0 Booking Fee Today!`,
  };
}

export const PLATFORM_FEE_TAGLINE = 'Booking fee from ₹29 (₹29–₹199 tiered) • Services starting from ₹119';
export const PLATFORM_FEE_TAGLINE_HI = '₹29 से बुकिंग शुल्क (₹29–₹199 टियर) • ₹119 से सेवाएं शुरू';
