import React from 'react';
import { ShieldCheck, CheckCircle2, Wallet, BadgeCheck, X } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

interface Props {
  open: boolean;
  onClose: () => void;
}

export const MadadSurakshaModal: React.FC<Props> = ({ open, onClose }) => {
  const { language } = useLanguage();
  const isHi = language === 'hi';

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
      <div className="relative w-full max-w-lg rounded-3xl bg-white border-2 border-slate-200 shadow-elevated p-4 sm:p-8 text-slate-900 max-h-[90dvh] overflow-y-auto">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 h-10 w-10 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 transition-colors active:scale-90"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Header */}
        <div className="text-center pb-4 border-b border-slate-150">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-emerald-100 text-emerald-700 shadow-soft mb-3">
            <ShieldCheck className="h-9 w-9" />
          </div>
          <span className="badge bg-emerald-100 text-emerald-800 font-black tracking-widest text-[10px] uppercase px-3 py-1">
            MADAD SURAKSHA COMMITMENTS
          </span>
          <h2 className="font-display text-2xl font-black text-slate-950 mt-2">
            {isHi ? 'मदद सुरक्षा व पारदर्शी सेवा नीति' : 'Madad Suraksha Service Promise'}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {isHi
              ? 'देवरिया के घरों के लिए स्पष्ट, ईमानदार और व्यावहारिक सुरक्षा वादे'
              : 'Clear, honest commitments built for Deoria households'}
          </p>
        </div>

        {/* 3 Operational Pillars */}
        <div className="mt-5 space-y-3.5">
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 flex items-start gap-3.5">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-600 text-white font-bold">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-950 text-sm">
                {isHi ? '48-घंटे की री-वर्क गारंटी' : '48-Hour Re-work Guarantee'}
              </h3>
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                {isHi
                  ? 'यदि काम पूरा होने के 48 घंटों के भीतर वही समस्या दोबारा आती है, तो My Bookings से री-वर्क सहायता का अनुरोध करें।'
                  : 'If an issue from the completed job recurs within 48 hours, raise a re-work request in My Bookings for coordination.'}
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 flex items-start gap-3.5">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-600 text-white font-bold">
              <BadgeCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-950 text-sm">
                {isHi ? 'हर मददगार आधार-सत्यापित है' : 'Every helper is Aadhaar-verified'}
              </h3>
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                {isHi
                  ? 'प्लेटफॉर्म पर जुड़ने से पहले प्रत्येक कारीगर व मददगार का आधार केवाईसी और स्थानीय पता जांचा जाता है।'
                  : 'Helpers complete Aadhaar KYC verification and local Deoria locality checks before onboarding.'}
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 flex items-start gap-3.5">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-500 text-slate-950 font-bold">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-950 text-sm">
                {isHi ? 'काम के बाद सेवा शुल्क भुगतान' : 'Pay service charge after work'}
              </h3>
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                {isHi
                  ? 'बुकिंग के समय केवल छोटा सुरक्षा शुल्क (₹29 से) दें; सेवा शुल्क काम पूरा होने पर नकद या सीधे मददगार के UPI पर दें।'
                  : 'Pay only the booking fee online (from ₹29); pay the service charge directly to the helper via Cash or helper UPI after work.'}
              </p>
            </div>
          </div>
        </div>

        {/* Fair Pay Note */}
        <div className="mt-5 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950">
          <p className="font-bold flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-emerald-700" />
            {isHi ? '0% कमीशन का वादा:' : '0% Helper Commission Model:'}
          </p>
          <p className="mt-1 text-[11px] text-emerald-800 leading-relaxed">
            {isHi
              ? 'मदद मित्र पर सेवा शुल्क का 100% सीधे मददगार के पास जाता है, जिससे स्थानीय कारीगरों को सम्मानजनक और पूरी कमाई मिलती है।'
              : 'Your helper keeps 100% of the service charge with zero commission cuts, supporting fair local livelihoods in Deoria.'}
          </p>
        </div>

        <button
          onClick={onClose}
          className="btn-primary w-full mt-6 py-3.5 text-sm font-bold shadow-soft"
        >
          {isHi ? 'समझ गया, बंद करें' : 'Got It'}
        </button>
      </div>
    </div>
  );
};

export default MadadSurakshaModal;
