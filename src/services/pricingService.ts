import { supabase, isSupabaseConfigured } from '../lib/supabase';
import type { Booking } from '../types';

/**
 * Toggle when live online payment gateway webhook verification (Razorpay/Cashfree/PhonePe) is active.
 * Until wired, non-zero online booking fees (platform_fee > 0) remain safely gated.
 */
export const IS_PAYMENT_GATEWAY_LIVE = false;

/**
 * Shared dynamic tiered Platform & Suraksha Fee helper for MadadMitra.
 *
 * Tiers:
 * - Monthly Cook / Maid Packages (isMonthlyPackage === true): ₹199 One-Time Verification & Placement Fee
 * - Standard Services up to ₹499: ₹29 Platform & Suraksha Fee
 * - Standard Services ₹500 to ₹1,499: ₹49 Platform & Suraksha Fee
 * - Standard Services ₹1,500+: ₹79 Platform & Suraksha Fee
 * - Priority Dispatch (+₹30): House Maid & Cleaning only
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
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
      (b.paymentStatus === 'promo_waived' ||
        b.paymentStatus === 'zero_fee_promo' ||
        b.platform_fee === 0 ||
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

/**
 * Checks public.promo_redemptions (and existing bookings) in Supabase to enforce one MADADDO per account.
 */
export async function checkPromoRedemptionInDb(
  userId: string | undefined | null,
  promoCode: string = LAUNCH_PROMO_CODE,
  localBookings: Booking[] = []
): Promise<{ redeemed: boolean }> {
  const code = promoCode.trim().toUpperCase();
  if (!userId) return { redeemed: false };

  if (code === LAUNCH_PROMO_CODE && hasUsedLaunchPromo(userId, localBookings)) {
    return { redeemed: true };
  }

  if (isSupabaseConfigured && supabase && UUID_REGEX.test(userId)) {
    try {
      const { data: promoRow, error: promoErr } = await supabase
        .from('promo_redemptions')
        .select('id')
        .eq('user_id', userId)
        .eq('promo_code', code)
        .maybeSingle();

      if (!promoErr && promoRow) {
        if (code === LAUNCH_PROMO_CODE) markLaunchPromoUsed(userId);
        return { redeemed: true };
      }

      // Secondary belt-and-suspenders check against existing promo-waived bookings
      const { data: bookingRow, error: bookingErr } = await supabase
        .from('bookings')
        .select('id')
        .eq('customer_id', userId)
        .neq('status', 'cancelled')
        .in('payment_status', ['promo_waived', 'zero_fee_promo'])
        .limit(1)
        .maybeSingle();

      if (!bookingErr && bookingRow) {
        if (code === LAUNCH_PROMO_CODE) markLaunchPromoUsed(userId);
        return { redeemed: true };
      }
    } catch (err) {
      console.warn('Promo redemption check note:', err);
    }
  }

  return { redeemed: false };
}

/**
 * Persists a one-per-account promo redemption in public.promo_redemptions.
 * Enforces unique_user_promo so race submissions fail cleanly with alreadyRedeemed = true.
 */
export async function recordPromoRedemptionInDb(params: {
  userId: string;
  promoCode: string;
  bookingId: string;
}): Promise<{ success: boolean; alreadyRedeemed?: boolean; error?: string }> {
  const code = params.promoCode.trim().toUpperCase();
  if (!params.userId) {
    return { success: false, error: 'Please sign in to apply this promo code.' };
  }

  if (isSupabaseConfigured && supabase && UUID_REGEX.test(params.userId)) {
    try {
      const { error } = await supabase.from('promo_redemptions').insert({
        user_id: params.userId,
        promo_code: code,
        booking_id: params.bookingId,
      });

      if (error) {
        const msg = `${error.message || ''} ${error.details || ''}`.toLowerCase();
        if (
          error.code === '23505' ||
          msg.includes('unique_user_promo') ||
          msg.includes('duplicate key')
        ) {
          markLaunchPromoUsed(params.userId);
          return {
            success: false,
            alreadyRedeemed: true,
            error: `${code} has already been used on this account.`,
          };
        }
        if (error.code !== '42P01' && !msg.includes('promo_redemptions')) {
          console.warn('Supabase promo_redemptions insert error:', error.message);
          return {
            success: false,
            error: error.message || 'Could not record promo code redemption.',
          };
        }
      }
    } catch (err) {
      console.warn('Promo redemption DB insert exception:', err);
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Promo redemption verification failed.',
      };
    }
  }

  markLaunchPromoUsed(params.userId);
  return { success: true };
}

export interface PromoEvaluationResult {
  valid: boolean;
  code: string | null;
  discountAmount: number;
  finalPlatformFee: number;
  message: string;
}

/**
 * Evaluates promo code MADADDO against the logged-in account's local redemption state.
 * Pair with checkPromoRedemptionInDb() for authoritative Supabase enforcement.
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
      message: `${LAUNCH_PROMO_CODE} has already been used on this account.`,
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
