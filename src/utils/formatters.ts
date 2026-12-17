/**
 * Local-calendar date, time-slot, and Title Case formatting helpers for MadadMitra (IST-safe).
 */

export const CHECKOUT_TIME_SLOTS = [
  '08:00 AM',
  '10:00 AM',
  '12:00 PM',
  '02:00 PM',
  '04:00 PM',
  '06:00 PM',
] as const;

/**
 * Validates that a landmark/address is meaningful (>= 6 chars) and does not merely repeat the area or city name.
 */
export function validateDeoriaLandmark(
  rawLandmark: string,
  selectedArea: string,
  selectedCity = 'Deoria'
): string | null {
  const clean = rawLandmark.trim();
  if (!clean || clean.length < 6) {
    return 'Please enter your House No., Gali & nearby landmark (at least 6 characters).';
  }
  const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const normLandmark = normalize(clean);
  const normArea = normalize(selectedArea);
  const normCity = normalize(selectedCity);
  if (
    (normArea &&
      (normLandmark === normArea ||
        (normCity && (normLandmark === `${normArea}${normCity}` || normLandmark === `${normCity}${normArea}`)))) ||
    (normCity && normLandmark === normCity)
  ) {
    return `Please include a specific house no., gali, or nearby landmark rather than repeating "${selectedArea}".`;
  }
  return null;
}

/**
 * Generates a 4-digit OTP ("1000"-"9999") using Web Crypto CSPRNG when available.
 */
export function generateSecureOtp(): string {
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (cryptoObj?.getRandomValues) {
    // Rejection sample to avoid modulo bias on 9000 possible values
    const maxValid = Math.floor(0x100000000 / 9000) * 9000;
    const buf = new Uint32Array(1);
    let rand = 0;
    do {
      cryptoObj.getRandomValues(buf);
      rand = buf[0];
    } while (rand >= maxValid);
    return String(1000 + (rand % 9000));
  }
  return String(Math.floor(1000 + Math.random() * 9000));
}

/**
 * Formats a Date in local YYYY-MM-DD (never UTC toISOString, which lags IST between 12:00 AM and 5:30 AM).
 */
export function getLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Parses a slot label like "02:00 PM" into minutes since midnight.
 */
export function parseTimeSlotMinutes(slotLabel: string): number {
  const match = slotLabel.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return -1;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = match[3].toUpperCase();
  if (meridiem === 'PM' && hours !== 12) hours += 12;
  if (meridiem === 'AM' && hours === 12) hours = 0;
  return hours * 60 + minutes;
}

/**
 * Returns true if the given slot has already passed (or is within 15 mins) on today's local date.
 */
export function isTimeSlotPassed(
  slotLabel: string,
  selectedDate: string,
  now: Date = new Date()
): boolean {
  const todayStr = getLocalDateString(now);
  if (!selectedDate || selectedDate > todayStr) return false;
  if (selectedDate < todayStr) return true;

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const slotMinutes = parseTimeSlotMinutes(slotLabel);
  if (slotMinutes < 0) return false;
  return slotMinutes <= nowMinutes + 15;
}

/**
 * Returns the first available time slot for a selected date, or null if all today's slots have passed.
 */
export function getFirstAvailableTimeSlot(
  selectedDate: string,
  now: Date = new Date()
): string | null {
  return CHECKOUT_TIME_SLOTS.find((slot) => !isTimeSlotPassed(slot, selectedDate, now)) || null;
}

const UPPERCASE_WORDS = new Set(['cc', 'up', 'id', 'otp', 'kyc', 'upi', 'mrp']);

/**
 * Formats person or Deoria locality names cleanly in Title Case ("sapna chauhan" -> "Sapna Chauhan").
 */
export function toTitleCase(value?: string | null, fallback = ''): string {
  if (!value || !value.trim()) return fallback;
  return value
    .trim()
    .split(/\s+/)
    .map((word) => {
      const lower = word.toLowerCase();
      const stripped = lower.replace(/[^a-z0-9]/g, '');
      if (UPPERCASE_WORDS.has(stripped)) {
        return lower.replace(stripped, stripped.toUpperCase());
      }
      return lower.replace(/[a-z]/, (ch) => ch.toUpperCase());
    })
    .join(' ');
}

/**
 * Formats and case-insensitively deduplicates helper/customer area arrays
 * (prevents "Deoria (All Areas), Deoria (All Areas)" repetition).
 */
export function normalizeUniqueAreas(
  areas?: Array<string | null | undefined> | null,
  fallback = 'Deoria'
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  if (Array.isArray(areas)) {
    for (const raw of areas) {
      const formatted = toTitleCase(raw);
      if (!formatted) continue;
      const key = formatted.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        result.push(formatted);
      }
    }
  }

  if (result.length === 0 && fallback) {
    result.push(toTitleCase(fallback, fallback));
  }
  return result;
}

/**
 * Masks phone numbers for Admin PII protection ("XXXXXX3210"), revealing only last 4 digits.
 */
export function maskPhoneNumber(phone?: string | null): string {
  if (!phone || !phone.trim()) return '—';
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return '••••';
  return `••••••${digits.slice(-4)}`;
}

/**
 * Masks email addresses for Admin PII protection ("ia***@gmail.com").
 */
export function maskEmailAddress(email?: string | null): string {
  if (!email || !email.trim()) return '';
  const clean = email.trim();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return '•••';
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}

/**
 * Helper to detect explicit or default test identifiers (never hides records from Admin).
 */
export function resolveIsTestFlag(
  explicitFlag: boolean | null | undefined,
  fields: { name?: string | null; email?: string | null }
): boolean {
  if (typeof explicitFlag === 'boolean') return explicitFlag;
  const combined = `${fields.name || ''} ${fields.email || ''}`.toLowerCase();
  return combined.includes('iasalok');
}

/**
 * Determines whether a helper should display the honest "New Helper" pill instead of rating/jobs count.
 */
export function isNewHelper(helper: { jobs?: number; reviewsCount?: number | null }): boolean {
  const completedJobs = Number(helper.jobs) || 0;
  if (completedJobs === 0) return true;
  if (helper.reviewsCount !== undefined && helper.reviewsCount !== null) {
    const revCount = Number(helper.reviewsCount);
    if (Number.isFinite(revCount) && revCount < 3) return true;
  }
  return false;
}
