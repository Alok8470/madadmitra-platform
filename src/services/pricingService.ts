/**
 * Shared dynamic tiered Platform & Suraksha Fee helper for MadadMitra.
 *
 * Tiers:
 * - Monthly Cook / Maid Packages (isMonthlyPackage === true): ₹199 One-Time Verification & Placement Fee
 * - Standard Services up to ₹499: ₹29 Platform & Suraksha Fee
 * - Standard Services ₹500 to ₹1,499: ₹49 Platform & Suraksha Fee
 * - Standard Services ₹1,500+: ₹79 Platform & Suraksha Fee
 * - 30-Min Emergency Booking (isEmergency === true): +₹30 Priority Emergency Dispatch Fee on top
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

export const PLATFORM_FEE_TAGLINE = 'Booking fee from ₹29 (₹29–₹199 tiered) • Services starting from ₹119';
export const PLATFORM_FEE_TAGLINE_HI = '₹29 से बुकिंग शुल्क (₹29–₹199 टियर) • ₹119 से सेवाएं शुरू';
