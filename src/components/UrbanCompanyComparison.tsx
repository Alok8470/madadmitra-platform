import React from 'react';
import {
  Check,
  ShieldCheck,
  ArrowRight,
  Briefcase,
  CircleDollarSign,
  Tag,
  Wallet,
  Minus,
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
      iconTone: 'bg-[#0B2545]/10 text-[#0B2545] border-[#0B2545]/15',
      title: isHi ? 'पारदर्शी मूल्य निर्धारण' : 'Pricing Transparency',
      madadmitra: isHi
        ? 'काम से पहले तय अग्रिम रेट-कार्ड — कोई छिपा शुल्क नहीं।'
        : 'Fixed upfront rate-card with clear scope',
      versus: isHi
        ? 'बिना तय या बदलते स्थानीय दाम'
        : 'Unquoted or variable local rates',
    },
    {
      id: 'earnings',
      icon: CircleDollarSign,
      iconTone: 'bg-[#E59A2B]/15 text-[#9E530C] border-[#E59A2B]/30',
      title: isHi ? 'मददगार की कमाई' : 'Helper Earnings',
      madadmitra: isHi
        ? 'सेवा शुल्क का 100% हिस्सा सीधे मददगार को जाता है'
        : 'Full service charge goes directly to your helper',
      versus: isHi
        ? 'अन्य जगहों पर भारी प्लेटफॉर्म कटौती'
        : 'High platform cuts elsewhere',
    },
    {
      id: 'payment-trust',
      icon: Wallet,
      iconTone: 'bg-[#2C6E7F]/12 text-[#1D566B] border-[#2C6E7F]/25',
      title: isHi ? 'भुगतान व भरोसा' : 'Payment & Trust',
      madadmitra: isHi
        ? 'ऑनलाइन छोटा बुकिंग शुल्क; काम के बाद सेवा शुल्क सीधे मददगार को'
        : 'Confirm with a small online fee; pay service rate after work',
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
            <span>{isHi ? 'सरल और पारदर्शी मॉडल' : 'Simple & Transparent'}</span>
          </span>
          <h2 className="font-display text-xl sm:text-3xl font-black text-brand-700 tracking-tight leading-tight">
            {isHi ? 'मदद मित्र कैसे अलग काम करता है' : 'How MadadMitra Works Differently'}
          </h2>
          <p className="mt-1.5 text-xs sm:text-sm text-slate-600">
            {isHi
              ? 'ग्राहक के लिए स्पष्ट दरें और मददगार के लिए पूरा सम्मान व सीधी कमाई।'
              : 'Clear upfront rate cards for households and fair direct pay for local helpers.'}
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
                  <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border ${row.iconTone}`}>
                    <Icon className="h-[18px] w-[18px]" />
                  </div>
                  <h3 className="font-display font-extrabold text-[#0B2545] text-sm break-words">
                    {row.title}
                  </h3>
                </div>

                {/* MadadMitra Value */}
                <div className="md:col-span-5 rounded-xl bg-[#2C6E7F]/[0.06] border border-[#2C6E7F]/25 px-3.5 py-2.5 flex items-start gap-2.5">
                  <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#2C6E7F] text-white mt-0.5 shadow-2xs">
                    <Check className="h-3 w-3 stroke-[3]" />
                  </span>
                  <div className="min-w-0">
                    <span className="block text-[10px] font-black uppercase tracking-wider text-[#2C6E7F]">
                      MadadMitra
                    </span>
                    <p className="text-xs sm:text-sm font-bold text-[#0B2545] leading-snug break-words">
                      {row.madadmitra}
                    </p>
                  </div>
                </div>

                {/* vs Typical Alternative */}
                <div className="md:col-span-4 rounded-xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 flex items-start gap-2.5">
                  <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-slate-200/90 text-slate-600 mt-0.5">
                    <Minus className="h-3 w-3 stroke-[2.5]" />
                  </span>
                  <div className="min-w-0">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-600">
                      {isHi ? 'बनाम अन्य विकल्प' : 'vs. Usual Alternatives'}
                    </span>
                    <p className="text-xs text-slate-700 font-medium leading-snug mt-0.5 break-words">
                      {row.versus}
                    </p>
                  </div>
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
              <span>{isHi ? 'पार्टनर बनें' : 'Join as a Partner'}</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};

export default UrbanCompanyComparison;
