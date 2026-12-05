import React from 'react';
import {
  Check,
  ShieldCheck,
  ArrowRight,
  Briefcase,
  CircleDollarSign,
  Tag,
  Wallet,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLanguage } from '../context/LanguageContext';

export const UrbanCompanyComparison: React.FC = () => {
  const { setView, openAuthModal } = useApp();
  const { language } = useLanguage();
  const isHi = language === 'hi';

  const valueRows = [
    {
      id: 'transparency',
      icon: Tag,
      title: isHi ? 'पारदर्शी मूल्य निर्धारण' : 'Pricing Transparency',
      madadmitra: isHi
        ? '₹119 से तय अग्रिम रेट कार्ड — काम से पहले स्पष्ट दर।'
        : 'Fixed upfront rate card (from ₹119)',
      versus: isHi
        ? 'बिना तय या बदलते स्थानीय दाम'
        : 'Unquoted or variable local rates',
    },
    {
      id: 'earnings',
      icon: CircleDollarSign,
      title: isHi ? 'मददगार की कमाई' : 'Helper Earnings',
      madadmitra: isHi
        ? 'आपका मददगार सेवा शुल्क का 100% रखता है (0% कमीशन)'
        : 'Your helper keeps 100% of the service charge (0% commission)',
      versus: isHi
        ? 'अन्य जगहों पर भारी प्लेटफॉर्म कटौती'
        : 'High platform cuts elsewhere',
    },
    {
      id: 'payment-trust',
      icon: Wallet,
      title: isHi ? 'भुगतान व भरोसा' : 'Payment & Trust',
      madadmitra: isHi
        ? 'बुकिंग शुल्क ₹29 से; काम के बाद सेवा शुल्क सीधे मददगार को दें'
        : 'Booking fee from ₹29; pay service charge directly after work',
      versus: isHi
        ? 'काम से पहले पूरी राशि का अग्रिम भुगतान'
        : 'Paying full amount upfront',
    },
  ];

  const handleBookService = () => {
    const el = document.getElementById('services');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    } else {
      setView('home');
    }
  };

  return (
    <section className="mx-auto max-w-6xl px-3 sm:px-6 py-6 sm:py-8 w-full max-w-full overflow-hidden">
      <div className="rounded-3xl border border-slate-200/90 bg-white p-4 sm:p-8 shadow-sm relative overflow-hidden w-full max-w-full">
        {/* Header */}
        <div className="text-center max-w-2xl mx-auto">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-brand-700 border border-brand-200/80 mb-2">
            <ShieldCheck className="h-3.5 w-3.5 text-brand-600" />
            <span>{isHi ? 'देवरिया के लिए सरल मॉडल' : 'Simple & Transparent'}</span>
          </span>
          <h2 className="font-display text-xl sm:text-3xl font-black text-slate-950 tracking-tight leading-tight">
            {isHi ? 'मदद मित्र कैसे अलग काम करता है' : 'How MadadMitra Works Differently'}
          </h2>
          <p className="mt-1.5 text-xs sm:text-sm text-slate-600">
            {isHi
              ? 'ग्राहक के लिए स्पष्ट दरें और मददगार के लिए पूरा सम्मान व 0% कमीशन।'
              : 'Clear upfront rate cards for Deoria households and 0% commission for local helpers.'}
          </p>
        </div>

        {/* Compact 3-Row Value Comparison Card */}
        <div className="mt-6 rounded-2xl border border-slate-200 overflow-hidden divide-y divide-slate-200 bg-white">
          {valueRows.map((row) => {
            const Icon = row.icon;
            return (
              <div
                key={row.id}
                className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-4 items-start md:items-center hover:bg-slate-50/60 transition-colors"
              >
                {/* Row Title */}
                <div className="md:col-span-3 flex items-center gap-2.5">
                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 border border-brand-100">
                    <Icon className="h-4 w-4" />
                  </div>
                  <h3 className="font-display font-extrabold text-slate-900 text-sm break-words">
                    {row.title}
                  </h3>
                </div>

                {/* MadadMitra Value */}
                <div className="md:col-span-5 rounded-xl bg-emerald-50/80 border border-emerald-200 px-3.5 py-2.5 flex items-start gap-2">
                  <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-emerald-600 text-white mt-0.5">
                    <Check className="h-3 w-3 stroke-[3]" />
                  </span>
                  <div className="min-w-0">
                    <span className="block text-[10px] font-black uppercase tracking-wider text-emerald-700">
                      MadadMitra
                    </span>
                    <p className="text-xs sm:text-sm font-bold text-slate-900 leading-snug break-words">
                      {row.madadmitra}
                    </p>
                  </div>
                </div>

                {/* vs Typical Alternative */}
                <div className="md:col-span-4 rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-600">
                    {isHi ? 'बनाम अन्य विकल्प' : 'vs. Usual Alternatives'}
                  </span>
                  <p className="text-xs text-slate-700 font-medium leading-snug mt-0.5 break-words">
                    {row.versus}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom CTA Strip */}
        <div className="mt-5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-4 border-t border-slate-100">
          <p className="text-xs text-slate-600">
            {isHi
              ? 'हर मददगार आधार-सत्यापित है और सेवा के 48 घंटे के भीतर री-वर्क सहायता उपलब्ध है।'
              : 'Every helper is Aadhaar-verified, with 48-Hour Re-work Guarantee and pay after work.'}
          </p>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleBookService}
              className="btn-primary py-2.5 px-4 text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <span>{isHi ? 'सेवा बुक करें' : 'Browse Services'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => openAuthModal('worker', 'signup')}
              className="btn bg-slate-100 hover:bg-slate-200 text-slate-800 py-2.5 px-4 text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Briefcase className="h-3.5 w-3.5 text-brand-600" />
              <span>{isHi ? 'पार्टनर बनें (0% कमीशन)' : 'Join as a Partner (0% cut)'}</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};

export default UrbanCompanyComparison;
