/**
 * Centralized Deoria Customer & Partner Support contact configuration and lawful verification copy.
 * Update SUPPORT_CONFIG values in one place to change phone, WhatsApp, or email sitewide.
 */
export const SUPPORT_CONFIG = {
  brandName: 'MadadMitra',
  city: 'Deoria, Uttar Pradesh',
  whatsappNumber: '919454000119',
  phoneDisplay: '+91 94540 00119',
  email: 'support@madadmitra.work',
  hours: '8:00 AM – 8:00 PM IST (Deoria Desk)',
} as const;

export const SUPPORT_WHATSAPP_NUMBER = SUPPORT_CONFIG.whatsappNumber;
export const SUPPORT_PHONE_DISPLAY = SUPPORT_CONFIG.phoneDisplay;
export const SUPPORT_EMAIL = SUPPORT_CONFIG.email;
export const SUPPORT_HOURS = SUPPORT_CONFIG.hours;

export function getWhatsAppSupportUrl(customMessage?: string): string {
  const text =
    customMessage ||
    'Namaste MadadMitra Deoria Support, I need assistance with a booking or partner account.';
  return `https://wa.me/${SUPPORT_CONFIG.whatsappNumber}?text=${encodeURIComponent(text)}`;
}

export const AADHAAR_VERIFICATION_SHORT =
  'Consent-based verification via masked/offline Aadhaar document checks & Deoria onboarding checks.';

export const AADHAAR_VERIFICATION_EXPLAINER =
  'How we verify: Helpers complete consent-based verification using masked/offline Aadhaar KYC documents and Deoria locality onboarding checks before appearing on MadadMitra.';

export const AADHAAR_VERIFICATION_EXPLAINER_HI =
  'सत्यापन प्रक्रिया: मददगार सहमति के आधार पर मास्क्ड/ऑफ़लाइन आधार दस्तावेज़ जांच और देवरिया ऑनबोर्डिंग जांच पूरी करते हैं।';
