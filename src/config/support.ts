/**
 * Centralized Deoria Customer & Partner Support contact details and lawful verification copy.
 */
export const SUPPORT_WHATSAPP_NUMBER = '919800000000'; // Replace with live Deoria support WhatsApp number
export const SUPPORT_PHONE_DISPLAY = '+91 98000 00000 (Deoria Support Placeholder)';
export const SUPPORT_EMAIL = 'support@madadmitra.in';
export const SUPPORT_HOURS = '8:00 AM – 8:00 PM IST (Deoria Desk)';

export function getWhatsAppSupportUrl(customMessage?: string): string {
  const text =
    customMessage ||
    'Namaste MadadMitra Deoria Support, I need assistance with a booking or partner account.';
  return `https://wa.me/${SUPPORT_WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
}

export const AADHAAR_VERIFICATION_SHORT =
  'Consent-based verification via masked/offline Aadhaar document checks & Deoria onboarding checks.';

export const AADHAAR_VERIFICATION_EXPLAINER =
  'How we verify: Helpers complete consent-based verification using masked/offline Aadhaar KYC documents and Deoria locality onboarding checks before appearing on MadadMitra.';

export const AADHAAR_VERIFICATION_EXPLAINER_HI =
  'सत्यापन प्रक्रिया: मददगार सहमति के आधार पर मास्क्ड/ऑफ़लाइन आधार दस्तावेज़ जांच और देवरिया ऑनबोर्डिंग जांच पूरी करते हैं।';
