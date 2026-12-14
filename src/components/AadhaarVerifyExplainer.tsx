import { useState } from 'react';
import { HelpCircle, MessageCircle, Mail, Phone, ShieldCheck, MapPin, Building2 } from 'lucide-react';
import {
  AADHAAR_VERIFICATION_EXPLAINER,
  AADHAAR_VERIFICATION_EXPLAINER_HI,
  SUPPORT_CONFIG,
  getWhatsAppSupportUrl,
} from '../config/support';

interface AadhaarVerifyExplainerProps {
  isHi?: boolean;
  dark?: boolean;
  compact?: boolean;
  className?: string;
}

/**
 * Compact "How we verify" trigger + inline expandable explanation for Aadhaar-verified badges.
 */
export function AadhaarVerifyExplainer({
  isHi = false,
  dark = false,
  compact = false,
  className = '',
}: AadhaarVerifyExplainerProps) {
  const [open, setOpen] = useState(false);
  const explainerText = isHi
    ? AADHAAR_VERIFICATION_EXPLAINER_HI
    : AADHAAR_VERIFICATION_EXPLAINER;

  return (
    <span className={`relative inline-flex flex-col items-start ${className}`}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        title={explainerText}
        aria-expanded={open}
        className={`inline-flex items-center gap-1 md:gap-1.5 rounded-full font-semibold transition-all cursor-pointer whitespace-nowrap ${
          compact
            ? 'min-h-[26px] md:min-h-[44px] px-2.5 md:px-3.5 py-0.5 md:py-2 text-[10px] md:text-xs'
            : 'min-h-[44px] px-3.5 py-2 text-xs'
        } ${
          dark
            ? 'text-white/95 hover:text-white bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/25'
            : 'text-brand-800 hover:text-brand-950 bg-brand-50 hover:bg-brand-100 border border-brand-200'
        }`}
      >
        <HelpCircle className="h-3 w-3 md:h-3.5 md:w-3.5 shrink-0" />
        <span>{isHi ? 'हम कैसे सत्यापित करते हैं' : 'How we verify'}</span>
      </button>

      {open && (
        <span
          onClick={(e) => e.stopPropagation()}
          className={`sm:absolute sm:left-0 z-40 block w-72 sm:w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-teal-200 bg-white p-3 text-[11px] font-medium text-slate-700 shadow-elevated leading-relaxed text-left animate-scale-in ${
            dark ? 'mt-2 sm:mt-0 sm:bottom-full sm:mb-2' : 'mt-2 sm:top-full'
          }`}
        >
          <span className="font-bold text-teal-800 flex items-center gap-1.5 mb-1">
            <ShieldCheck className="h-4 w-4 text-teal-600 shrink-0" />
            <span>{isHi ? 'सहमति-आधारित KYC जांच' : 'Consent-Based KYC Checks'}</span>
          </span>
          {explainerText}
        </span>
      )}
    </span>
  );
}

interface SupportContactCardProps {
  compact?: boolean;
  title?: string;
  subtitle?: string;
  whatsappMessage?: string;
}

/**
 * Visible Deoria customer & partner help block with WhatsApp, phone, and email placeholders.
 */
export function SupportContactCard({
  compact = false,
  title = 'Deoria Customer & Partner Help Desk',
  subtitle = 'Need help with a booking, 48-hour re-work coordination, or helper onboarding in Deoria?',
  whatsappMessage,
}: SupportContactCardProps) {
  return (
    <div
      className={`rounded-2xl border border-slate-200 bg-slate-50/90 ${
        compact ? 'p-3.5 sm:p-4' : 'p-4 sm:p-5'
      } text-left`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-display text-xs sm:text-sm font-extrabold text-slate-900">{title}</p>
          <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">{subtitle}</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-700">
            <span className="inline-flex items-center gap-1 font-medium text-slate-700">
              <Building2 className="h-3 w-3 text-slate-500 shrink-0" />
              <span>Operated by {SUPPORT_CONFIG.legalEntity} • Deoria</span>
            </span>
            <span className="inline-flex items-center gap-1 text-slate-600">
              <MapPin className="h-3 w-3 text-slate-500 shrink-0" />
              <span>{SUPPORT_CONFIG.registeredAddress}</span>
            </span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-700">
            <a
              href={`tel:${SUPPORT_CONFIG.phoneDisplay.replace(/[^+\d]/g, '')}`}
              className="inline-flex items-center gap-1 font-semibold hover:text-brand-700"
            >
              <Phone className="h-3 w-3 text-brand-700 shrink-0" />
              <span>{SUPPORT_CONFIG.phoneDisplay}</span>
            </a>
            <a
              href={`mailto:${SUPPORT_CONFIG.email}`}
              className="inline-flex items-center gap-1 font-semibold hover:text-brand-700"
            >
              <Mail className="h-3 w-3 text-brand-700 shrink-0" />
              <span>{SUPPORT_CONFIG.email}</span>
            </a>
            <span className="text-slate-600">• {SUPPORT_CONFIG.hours}</span>
          </div>
        </div>

        <a
          href={getWhatsAppSupportUrl(whatsappMessage)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 text-xs font-extrabold shadow-sm transition-colors shrink-0 whitespace-nowrap"
        >
          <MessageCircle className="h-4 w-4 shrink-0" />
          <span>WhatsApp Deoria Support</span>
        </a>
      </div>
    </div>
  );
}
