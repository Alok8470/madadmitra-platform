import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  CreditCard,
  ShieldCheck,
  Sparkles,
  Zap,
  Lock,
  MessageCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLanguage } from '../context/LanguageContext';
import { IS_PAYMENT_GATEWAY_LIVE } from '../services/pricingService';
import {
  getTokenLedgerSummary,
  SIGNUP_FREE_LEADS,
} from '../services/tokenLedgerService';
import { getWhatsAppSupportUrl, SUPPORT_CONFIG } from '../config/support';

export default function PartnerPassPage() {
  const { currentUser, workers, setView } = useApp();
  const { language } = useLanguage();
  const isHi = language === 'hi';

  const isHelperUser =
    currentUser?.role === 'worker' || (currentUser?.role as string) === 'helper';
  const safeWorkers = Array.isArray(workers) ? workers : [];
  const matchingWorker = isHelperUser
    ? safeWorkers.find(
        (w) =>
          (currentUser?.id && w?.user_id === currentUser.id) ||
          (currentUser?.fullName && w?.name && w.name.toLowerCase() === currentUser.fullName.toLowerCase())
      )
    : undefined;
  const helperKey = matchingWorker?.id || currentUser?.id || '';

  const [creditsBalance, setCreditsBalance] = useState<number>(0);
  const [selectedNoticePlan, setSelectedNoticePlan] = useState<'weekly' | 'monthly' | null>(null);

  useEffect(() => {
    if (!isHelperUser || !helperKey) return;
    let active = true;
    getTokenLedgerSummary(helperKey, currentUser?.id)
      .then((summary) => {
        if (active) setCreditsBalance(Number(summary?.balance ?? 0));
      })
      .catch(() => {
        if (active) setCreditsBalance(0);
      });
    return () => {
      active = false;
    };
  }, [isHelperUser, helperKey, currentUser?.id]);

  // Helper-only guard: never expose Partner Pass / Credits controls to customers
  if (!isHelperUser) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-14 text-center space-y-5">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand-50 text-brand-700 border border-brand-200">
          <Lock className="h-7 w-7" />
        </div>
        <div className="space-y-2">
          <h1 className="font-display text-2xl font-black text-slate-900">
            Service Partner Area Only
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
            Partner Pass plans and Job Acceptance Credits are exclusively for registered MadadMitra helpers in Deoria.
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => setView('home')}
            className="btn-primary px-5 py-2.5 text-xs font-bold cursor-pointer"
          >
            Back to Home
          </button>
          {currentUser && (
            <button
              type="button"
              onClick={() => setView('profile')}
              className="btn-secondary px-5 py-2.5 text-xs font-bold cursor-pointer"
            >
              Go to My Profile
            </button>
          )}
        </div>
      </div>
    );
  }

  const passes = [
    {
      id: 'weekly' as const,
      badge: isHi ? 'सप्ताहिक पास' : 'Weekly Partner Pass',
      title: '7-Day Deoria Starter Pass',
      price: 149,
      validity: '7 Days',
      creditsLabel: '15 Acceptance Credits',
      highlight: false,
      perks: [
        '15 customer job acceptance credits (1 Credit = 1 Accepted Job)',
        '0% commission — keep 100% of customer cash & UPI payouts',
        'Automatic 1-credit refund if a customer cancels an accepted job',
      ],
    },
    {
      id: 'monthly' as const,
      badge: isHi ? 'सबसे लोकप्रिय • मासिक पास' : 'Most Popular • Monthly Pass',
      title: 'Monthly Partner Pass',
      price: 499,
      validity: '30 Days',
      creditsLabel: '60 Acceptance Credits',
      highlight: true,
      perks: [
        '60 customer job acceptance credits across 30 days',
        'Priority Deoria locality visibility for Aadhaar-verified helpers',
        '0% commission — 100% direct Cash & UPI settlement from households',
        'Automatic 1-credit refund if a customer cancels an accepted job',
      ],
    },
  ];

  return (
    <div className="mx-auto max-w-4xl px-3 sm:px-6 py-6 sm:py-10 space-y-6 animate-fade-in w-full max-w-full overflow-x-hidden">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setView('profile')}
          className="btn-ghost text-xs inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{isHi ? 'प्रोफ़ाइल पर वापस जाएं' : 'Back to My Profile'}</span>
        </button>

        <button
          type="button"
          onClick={() => setView('worker')}
          className="text-xs font-bold text-brand-700 hover:underline cursor-pointer"
        >
          {isHi ? 'लाइव काम और OTP डैशबोर्ड →' : 'Go to Helper Jobs & OTPs →'}
        </button>
      </div>

      {/* Hero Summary: Current Remaining Credits & 0% Commission */}
      <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-brand-950 to-slate-900 text-white p-6 sm:p-8 shadow-xl relative overflow-hidden">
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-3 py-0.5 text-[11px] font-bold text-emerald-200">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>0% Commission • Helper-Only Partner Pass</span>
            </span>
            <h1 className="font-display text-2xl sm:text-3xl font-black text-white">
              Partner Pass &amp; Acceptance Credits
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Every verified helper receives <strong>{SIGNUP_FREE_LEADS} Free Acceptance Credits</strong> on signup to
              accept initial Deoria customer requests with <strong>0% commission</strong>.{' '}
              <strong className="text-amber-300">1 Credit = 1 Accepted Customer Job.</strong>
            </p>
          </div>

          <div className="rounded-2xl bg-white/10 border border-white/15 px-5 py-4 text-center sm:text-right shrink-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 block">
              Remaining Credits
            </span>
            <p className="font-display text-4xl font-black text-amber-400 mt-0.5">{creditsBalance}</p>
            <span className="text-[11px] text-slate-300">
              {creditsBalance > 0 ? 'Ready to accept jobs' : 'Free signup quota used'}
            </span>
          </div>
        </div>
      </div>

      {/* Gateway Activation Notice */}
      {!IS_PAYMENT_GATEWAY_LIVE && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 flex items-start gap-3">
          <Sparkles className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-extrabold">Online Payment Gateway Activation in Progress</p>
            <p className="text-amber-900 leading-relaxed">
              Verified Cashfree online pass checkout is being activated. Helpers can continue accepting jobs using their{' '}
              <strong>{SIGNUP_FREE_LEADS} Free Acceptance Credits</strong> granted on signup, or contact{' '}
              <strong>{SUPPORT_CONFIG.legalEntity}</strong> via WhatsApp ({SUPPORT_CONFIG.phoneDisplay}) for partner pass assistance.
            </p>
          </div>
        </div>
      )}

      {/* Weekly & Monthly Partner Passes */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {passes.map((pass) => (
          <div
            key={pass.id}
            className={`card p-6 flex flex-col justify-between space-y-5 border-2 ${
              pass.highlight ? 'border-emerald-500 shadow-lg bg-white' : 'border-slate-200 bg-white'
            }`}
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`badge text-[10px] font-black uppercase ${
                    pass.highlight ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {pass.badge}
                </span>
                <span className="text-xs font-bold text-slate-500">{pass.validity}</span>
              </div>

              <div>
                <h2 className="font-display text-xl font-black text-slate-900">{pass.title}</h2>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="font-display text-3xl font-black text-slate-950">₹{pass.price}</span>
                  <span className="text-xs font-semibold text-slate-500">/ {pass.validity}</span>
                </div>
                <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-extrabold text-brand-700">
                  <Zap className="h-3.5 w-3.5 text-amber-500" />
                  <span>{pass.creditsLabel}</span>
                </p>
              </div>

              <ul className="space-y-2 pt-2 border-t border-slate-100 text-xs text-slate-700">
                {pass.perks.map((perk) => (
                  <li key={perk} className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{perk}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-2 pt-2">
              <button
                type="button"
                disabled={!IS_PAYMENT_GATEWAY_LIVE}
                onClick={() => setSelectedNoticePlan(pass.id)}
                className={`btn w-full py-3 px-4 rounded-xl text-xs font-black flex items-center justify-center gap-2 ${
                  IS_PAYMENT_GATEWAY_LIVE
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer'
                    : 'bg-slate-200 text-slate-600 cursor-not-allowed'
                }`}
              >
                <CreditCard className="h-4 w-4 shrink-0" />
                <span>
                  {IS_PAYMENT_GATEWAY_LIVE
                    ? `Activate ${pass.title} (₹${pass.price})`
                    : 'Online Payment Gateway Activation in Progress'}
                </span>
              </button>

              <a
                href={getWhatsAppSupportUrl(
                  `Namaste MadadMitra Deoria Support, I am a service partner interested in activating the ${pass.title} (₹${pass.price}).`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary w-full py-2.5 px-4 text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                <span>Request Pass Help on WhatsApp</span>
              </a>

              {selectedNoticePlan === pass.id && !IS_PAYMENT_GATEWAY_LIVE && (
                <p className="text-[11px] text-amber-800 font-semibold text-center">
                  Credits cannot be added until Cashfree live verification is active.
                </p>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Clear Credit Rules Footer Box */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 flex items-start gap-3">
        <BadgeCheck className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong>Credit Ledger Policy:</strong> Your balance is tracked securely via{' '}
          <code className="font-mono text-[11px]">token_ledger</code>. Viewing alerts or declining jobs costs 0 credits;{' '}
          <strong>1 credit is deducted only when you accept a job</strong>, and refunded automatically if a customer cancels.
        </p>
      </div>
    </div>
  );
}
