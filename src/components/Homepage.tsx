import { useMemo, useState, useRef, useEffect, useCallback } from 'react';
import {
  Search,
  Star,
  BadgeCheck,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Zap,
  ChevronLeft,
  ChevronRight,
  ChefHat,
  Sparkles,
  Wrench,
  Users,
  UserPlus,
  Hammer,
  Paintbrush,
  MapPin,
  AlertCircle,
  ArrowRight,
  Tag,
  Bell,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLanguage } from '../context/LanguageContext';
import { SERVICES, SERVICE_LABELS, type ServiceId } from '../data/mockData';
import { checkAreaAvailability } from '../services/availabilityService';
import SOSBookingModal from './SOSBookingModal';
import UrbanCompanyComparison from './UrbanCompanyComparison';
import NotifyDemandModal from './NotifyDemandModal';
import type { AreaAvailabilityResult } from '../types';

// ─── Offer Banner Data ────────────────────────────────────────────────────────
const OFFER_BANNERS = [
  {
    id: 'b1',
    bg: 'from-violet-600 via-purple-600 to-indigo-700',
    icon: '🎉',
    label: 'LAUNCH OFFER',
    title: 'First Booking Free Platform Fee',
    subtitle: 'Use code MADAD0 — Limited period offer for Deoria households',
    cta: 'Book Now',
    accent: 'bg-white/20',
    textAccent: 'text-white',
    blob1: 'bg-white/10',
    blob2: 'bg-purple-400/20',
  },
  {
    id: 'b2',
    bg: 'from-emerald-600 via-teal-600 to-cyan-700',
    icon: '👨‍🍳',
    label: 'DAILY MEAL PLAN',
    title: 'Monthly Cook Package at ₹3,499',
    subtitle: '25 visits/month — fresh North Indian meals, zero commission to your cook',
    cta: 'View Plans',
    accent: 'bg-white/20',
    textAccent: 'text-white',
    blob1: 'bg-emerald-400/20',
    blob2: 'bg-white/10',
  },
  {
    id: 'b3',
    bg: 'from-amber-500 via-orange-500 to-rose-500',
    icon: '⚡',
    label: 'PRIORITY',
    title: 'Priority Urgent Helper Dispatch',
    subtitle: 'Electrician · Plumber · Maid — Fast local response across Deoria during service hours',
    cta: 'Request Now',
    accent: 'bg-white/20',
    textAccent: 'text-white',
    blob1: 'bg-amber-400/20',
    blob2: 'bg-white/10',
  },
  {
    id: 'b4',
    bg: 'from-brand-700 via-brand-600 to-sky-700',
    icon: '🛡️',
    label: 'FAIR PAY PROMISE',
    title: 'Your helper keeps 100% of the service charge',
    subtitle: 'Your booking fee starts at ₹29 while the full service charge goes directly to your helper — 0% commission.',
    cta: 'Explore Services',
    accent: 'bg-white/20',
    textAccent: 'text-white',
    blob1: 'bg-brand-400/20',
    blob2: 'bg-sky-400/10',
  },
];

// ─── Service Category Data (icon-first grid cards) ────────────────────────────
const CATEGORY_GRID = [
  { id: 'cook',        icon: ChefHat,     label: 'Cook / Chef',       price: '₹250',  bg: 'bg-orange-50',    iconBg: 'from-orange-400 to-amber-500',   glow: 'rgba(249,115,22,0.30)' },
  { id: 'cleaner',     icon: Sparkles,    label: 'Maid & Cleaning',   price: '₹200',  bg: 'bg-sky-50',       iconBg: 'from-sky-400 to-blue-500',       glow: 'rgba(14,165,233,0.30)' },
  { id: 'electrician', icon: Zap,         label: 'Electrician',       price: '₹150',  bg: 'bg-yellow-50',    iconBg: 'from-amber-400 to-yellow-500',   glow: 'rgba(245,158,11,0.30)' },
  { id: 'plumber',     icon: Wrench,      label: 'Plumber',           price: '₹180',  bg: 'bg-blue-50',      iconBg: 'from-blue-500 to-indigo-600',    glow: 'rgba(59,130,246,0.30)' },
  { id: 'carpenter',   icon: Hammer,      label: 'Carpenter',         price: '₹180',  bg: 'bg-amber-50',     iconBg: 'from-amber-700 to-yellow-800',   glow: 'rgba(180,83,9,0.25)' },
  { id: 'painter',     icon: Paintbrush,  label: 'Painter',           price: '₹200',  bg: 'bg-rose-50',      iconBg: 'from-rose-400 to-red-500',       glow: 'rgba(239,68,68,0.25)' },
  { id: 'all-rounder', icon: Users,       label: 'All-Rounder',       price: '₹400',  bg: 'bg-emerald-50',   iconBg: 'from-emerald-500 to-teal-600',   glow: 'rgba(16,185,129,0.30)' },
  { id: 'tag-team',    icon: UserPlus,    label: 'Tag-Team Combo',    price: '₹650',  bg: 'bg-violet-50',    iconBg: 'from-violet-500 to-purple-600',  glow: 'rgba(139,92,246,0.30)' },
];

export default function Homepage() {
  const { workers, bookings, city, setView, catalogMode, openAuthModal, setSelectedCategory, selectedCategory } = useApp();
  const { t: _t, language } = useLanguage();
  const isHi = language === 'hi';
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ServiceId | 'all'>('all');
  const [showSosModal, setShowSosModal] = useState(false);
  const [bannerIdx, setBannerIdx] = useState(0);
  const carouselRef = useRef<HTMLDivElement>(null);
  const autoRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Area-based availability check state
  const [areaAvailability, setAreaAvailability] = useState<AreaAvailabilityResult>({
    isAvailable: true,
    helperCount: 0,
    availableCategories: [],
    isComingSoonArea: false,
    checkedArea: 'Deoria',
    checkedCity: 'Deoria',
  });
  const [notifyModalOpen, setNotifyModalOpen] = useState(false);
  const [notifyTargetService, setNotifyTargetService] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    checkAreaAvailability(city, undefined, workers).then((res) => {
      if (active) {
        setAreaAvailability(res);
      }
    });
    return () => {
      active = false;
    };
  }, [city, workers]);

  // ── Filtered workers ──────────────────────────────────────────────────────
  const filteredWorkers = useMemo(() => {
    return workers.filter((w) => {
      if (catalogMode === 'verified_only' && !w.isRealPartner && !w.id.startsWith('w_live_')) return false;
      if (!w.online) return false;
      const sel = city.toLowerCase();
      const wCity = (w.city || 'deoria').toLowerCase();
      const wArea = (w.area || '').toLowerCase();
      let matchCity = true;
      const isAllAreas =
        sel.includes('all areas') ||
        sel.includes('all deoria') ||
        sel === 'deoria' ||
        sel.includes('deoria');
      if (isAllAreas) {
        matchCity = wCity.includes('deoria') || wArea.length > 0;
      } else if (!sel.includes('coming soon')) {
        matchCity = wArea.includes(sel) || sel.includes(wArea) || wCity.includes(sel);
      } else {
        matchCity = wCity.includes(sel.replace(' (coming soon)', '').trim());
      }
      const matchService = filter === 'all' || w.service === filter;
      const matchQuery =
        !query ||
        w.name.toLowerCase().includes(query.toLowerCase()) ||
        w.area.toLowerCase().includes(query.toLowerCase()) ||
        SERVICE_LABELS[w.service].toLowerCase().includes(query.toLowerCase());
      return matchCity && matchService && matchQuery;
    });
  }, [workers, city, filter, query, catalogMode]);

  const handleSearch = () =>
    document.getElementById('results')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  // ── Carousel auto-advance ─────────────────────────────────────────────────
  // Uses container.scrollTo() instead of child.scrollIntoView() so the page's
  // vertical scroll position is NEVER affected when slides change.
  const scrollTo = useCallback((idx: number) => {
    const next = (idx + OFFER_BANNERS.length) % OFFER_BANNERS.length;
    setBannerIdx(next);
    if (carouselRef.current) {
      const slideWidth = carouselRef.current.offsetWidth;
      carouselRef.current.scrollTo({ left: slideWidth * next, behavior: 'smooth' });
    }
  }, []);

  useEffect(() => {
    autoRef.current = setInterval(() => {
      setBannerIdx((prev) => {
        const next = (prev + 1) % OFFER_BANNERS.length;
        if (carouselRef.current) {
          const slideWidth = carouselRef.current.offsetWidth;
          carouselRef.current.scrollTo({ left: slideWidth * next, behavior: 'smooth' });
        }
        return next;
      });
    }, 4000);
    return () => { if (autoRef.current) clearInterval(autoRef.current); };
  }, []); // ← empty deps: interval set once, uses setBannerIdx functional form — no stale closure

  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // ── Handle Banner CTA actions ─────────────────────────────────────────────
  const handleBannerAction = (bannerId: string) => {
    switch (bannerId) {
      case 'b1': {
        // Slide 1: Launch offer — copy promo code MADAD0 & scroll to services
        try {
          if (navigator.clipboard && window.isSecureContext) {
            navigator.clipboard.writeText('MADAD0');
          }
        } catch {
          // fallback
        }
        setToastMsg(isHi ? '🎉 प्रोमो कोड MADAD0 लागू हो गया!' : '🎉 Promo code MADAD0 applied!');
        setTimeout(() => setToastMsg(null), 3500);
        const servicesEl = document.getElementById('services') || document.getElementById('results');
        if (servicesEl) {
          servicesEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        break;
      }
      case 'b2': {
        // Slide 2: Daily Meal Plan — navigate to Cook / Meal Plans
        if (setSelectedCategory) setSelectedCategory('cook');
        setFilter('cook');
        setView('category');
        break;
      }
      case 'b3': {
        // Slide 3: 30-min urgent dispatch — open emergency modal
        setShowSosModal(true);
        break;
      }
      case 'b4': {
        // Slide 4: Customer-framed 0% helper commission promise -> explore services
        const servicesEl = document.getElementById('services') || document.getElementById('results');
        if (servicesEl) {
          servicesEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        break;
      }
      default: {
        const servicesEl = document.getElementById('services') || document.getElementById('results');
        if (servicesEl) {
          servicesEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        break;
      }
    }
  };

  const cleanLocation = city.replace(/\(coming soon\)/i, '').trim();
  const liveCount = filteredWorkers.length;
  const totalReviews = useMemo(() => {
    const workerReviews = workers.reduce((sum, w) => sum + (Number((w as any).reviewsCount) || 0), 0);
    const completedBookings = bookings.filter((b) => b.status === 'completed').length;
    return workerReviews + completedBookings;
  }, [workers, bookings]);

  const showAggregateRating = totalReviews >= 10;
  const computedAvgRating = useMemo(() => {
    if (!showAggregateRating) return null;
    const rated = workers.filter((w) => typeof w.rating === 'number' && w.rating > 0);
    if (rated.length === 0) return null;
    const avg = rated.reduce((sum, w) => sum + w.rating, 0) / rated.length;
    return avg.toFixed(2);
  }, [workers, showAggregateRating]);

  const trustStats = useMemo(() => {
    const items = [
      {
        icon: ShieldCheck,
        value: isHi ? 'आधार' : 'Aadhaar',
        label: isHi ? 'हर मददगार सत्यापित' : 'Verified helpers',
        color: 'text-emerald-700',
        bg: 'bg-emerald-50 border border-emerald-200/70',
      },
      ...(showAggregateRating && computedAvgRating
        ? [
            {
              icon: Star,
              value: `${computedAvgRating}★`,
              label: isHi ? 'औसत रेटिंग' : 'Avg Rating',
              color: 'text-amber-700',
              bg: 'bg-amber-50 border border-amber-200/70',
            },
          ]
        : []),
      {
        icon: Clock,
        value: isHi ? 'तेज़ सेवा' : 'Fast',
        label: isHi ? 'स्थानीय सहायता' : 'Fast local response',
        color: 'text-sky-700',
        bg: 'bg-sky-50 border border-sky-200/70',
      },
      {
        icon: Tag,
        value: '₹29+',
        label: isHi ? 'बुकिंग शुल्क • 0% कटौती' : 'Booking fee • 0% cut',
        color: 'text-brand-700',
        bg: 'bg-brand-50 border border-brand-200/70',
      },
    ];
    return items;
  }, [isHi, showAggregateRating, computedAvgRating]);
  const availText = !areaAvailability.isAvailable
    ? (isHi
        ? `📍 ${cleanLocation} में जल्द आ रहे हैं • कारीगर ऑनबोर्डिंग जारी`
        : `📍 Coming Soon in ${cleanLocation} • Local Helpers Onboarding`)
    : liveCount > 0
    ? `${liveCount} Verified Helper${liveCount === 1 ? '' : 's'} Available Now in ${cleanLocation}`
    : `KYC Partner Onboarding Active — ${cleanLocation}`;

  // ── SUGGESTED SEARCH CHIPS ─────────────────────────────────────────────────
  const CHIPS = isHi
    ? [
        { text: 'नल टपक रहा है', filterKey: 'plumber' },
        { text: 'पंखा / लाइट फिटिंग', filterKey: 'electrician' },
        { text: 'घर की सफाई', filterKey: 'cleaner' },
        { text: 'दैनिक खाना', filterKey: 'cook' },
      ]
    : [
        { text: 'Leaking Tap', filterKey: 'plumber' },
        { text: 'Fan & Light Fitting', filterKey: 'electrician' },
        { text: 'House Cleaning', filterKey: 'cleaner' },
        { text: 'Daily Cooking', filterKey: 'cook' },
      ];

  return (
    <div className="w-full max-w-full overflow-x-hidden bg-slate-50 pb-6">

      {/* ════════════════════════ HERO ════════════════════════ */}
      <section className="relative w-full max-w-full bg-gradient-to-br from-brand-800 via-brand-700 to-indigo-900 text-white hero-clip overflow-hidden" style={{ contain: 'paint' }}>
        {/* Dot-grid texture */}
        <div
          className="absolute inset-0 opacity-[0.08] pointer-events-none"
          style={{
            backgroundImage: 'radial-gradient(circle, white 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        />
        {/* Ambient blobs — contained so they don't overflow */}
        <div className="absolute right-0 top-0 h-56 w-56 rounded-full bg-violet-500/20 blur-3xl pointer-events-none" />
        <div className="absolute -left-12 bottom-0 h-56 w-56 rounded-full bg-sky-400/15 blur-3xl pointer-events-none" />

        <div className="relative mx-auto max-w-6xl px-4 pt-6 pb-8 sm:pt-10 sm:pb-12 w-full min-w-0">
          {/* ── 2-col desktop layout ── */}
          <div className="grid grid-cols-1 lg:grid-cols-2 items-center gap-8 lg:gap-12">

            {/* ── LEFT COLUMN: text + search + CTA ── */}
            <div className="min-w-0">
              {/* Live Status Pill */}
              <div className="flex items-center gap-2 rounded-full bg-white/95 backdrop-blur-md border border-white px-3.5 py-1.5 text-[11px] sm:text-xs font-bold w-fit max-w-full min-w-0 mb-4 overflow-hidden shadow-md">
                <span className="flex h-2 w-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                <span className="truncate min-w-0 text-slate-900">{availText}</span>
              </div>

              {/* Hero Heading */}
              <h1 className="font-display text-[1.65rem] sm:text-4xl lg:text-5xl font-black leading-[1.12] tracking-tight text-white text-balance pr-2">
                {isHi ? 'घर के लिए भरोसेमंद\nमददगार खोजें' : 'Find Trusted Helpers\nfor Your Home'}
              </h1>
              <p className="mt-2.5 text-sm sm:text-base text-white/90 leading-relaxed max-w-sm sm:max-w-md font-normal pr-2">
                {isHi
                  ? 'आधार-सत्यापित रसोइया, सफाईकर्मी, इलेक्ट्रीशियन — बुकिंग शुल्क ₹29 से शुरू; सेवा शुल्क सीधे मददगार को दें।'
                  : 'Book Aadhaar-verified cooks, cleaners, electricians & more — booking fee from ₹29; pay service charge directly to the helper.'}
              </p>

              {/* Search Card */}
              <div className="mt-5 sm:mt-7 rounded-2xl bg-white p-2.5 shadow-2xl ring-1 ring-slate-200/60 w-full max-w-lg min-w-0">
                {/* Location Row */}
                <div className="flex items-center gap-2 px-1 mb-2">
                  <MapPin className="h-3.5 w-3.5 text-brand-500 shrink-0" />
                  <span className="text-[11px] font-semibold text-slate-500 truncate min-w-0">
                    {cleanLocation}
                  </span>
                  {areaAvailability.isAvailable ? (
                    <span className="ml-auto text-[10px] font-bold text-emerald-600 flex items-center gap-1 shrink-0">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 inline-block animate-pulse" />
                      {isHi ? 'लाइव सेवा' : 'Live Service'}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setNotifyTargetService(null);
                        setNotifyModalOpen(true);
                      }}
                      className="ml-auto text-[10px] font-bold text-amber-800 bg-amber-100 hover:bg-amber-200 px-2 py-0.5 rounded-md flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
                    >
                      <Sparkles className="h-3 w-3 text-amber-600" />
                      <span>{isHi ? 'जल्द आ रहा है • सूचित करें' : 'Coming Soon • Notify Me'}</span>
                    </button>
                  )}
                </div>

                {/* Search Input Row */}
                <div className="flex gap-2 min-w-0">
                  <div className="relative flex-1 min-w-0">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                      placeholder={isHi ? 'रसोइया, सफाईकर्मी, इलेक्ट्रीशियन...' : 'Search cook, maid, electrician...'}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-3 text-sm text-slate-900 placeholder:text-slate-400 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 transition min-w-0"
                    />
                  </div>
                  <button
                    onClick={handleSearch}
                    className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 active:scale-95 text-white px-4 py-3 text-sm font-bold shadow-md transition-all"
                  >
                    <Search className="h-4 w-4" />
                    <span className="hidden xs:inline">{isHi ? 'खोजें' : 'Search'}</span>
                  </button>
                </div>

                {/* Suggested Chips */}
                <div className="mt-2.5 flex flex-wrap gap-1.5 min-w-0">
                  <span className="text-[10px] font-bold text-slate-400 self-center shrink-0">
                    {isHi ? 'सुझाव:' : 'Try:'}
                  </span>
                  {CHIPS.map((chip) => (
                    <button
                      key={chip.text}
                      type="button"
                      onClick={() => { setFilter(chip.filterKey as ServiceId); setQuery(''); handleSearch(); }}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-brand-50 hover:text-brand-700 active:scale-95 text-slate-600 text-[11px] font-medium border border-slate-200 hover:border-brand-200 transition-all break-words"
                    >
                      {chip.text}
                    </button>
                  ))}
                </div>
              </div>

              {/* SOS CTA Strip */}
              <div className="mt-5 flex flex-wrap gap-3 items-center min-w-0">
                <button
                  type="button"
                  onClick={() => setShowSosModal(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-400 hover:bg-amber-300 active:scale-95 text-slate-950 font-black px-4 py-2.5 text-xs sm:text-sm shadow-lg transition-all min-h-[44px] max-w-full"
                >
                  <Zap className="h-4 w-4 fill-slate-950 animate-bounce shrink-0" />
                  <span className="leading-tight">{isHi ? '🚨 प्राथमिकता बुकिंग' : '🚨 Priority Emergency Booking'}</span>
                </button>

                {/* Trust micro-badges */}
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 text-slate-900 px-3 py-1.5 shadow-sm">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                    <span>{isHi ? 'आधार सत्यापित' : 'Aadhaar Verified'}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 text-slate-900 px-3 py-1.5 shadow-sm">
                    <Clock className="h-3.5 w-3.5 text-brand-600 shrink-0" />
                    <span>{isHi ? 'तेज़ स्थानीय सहायता' : 'Fast local response'}</span>
                  </span>
                  {showAggregateRating && computedAvgRating && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 text-slate-900 px-3 py-1.5 shadow-sm">
                      <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-400 shrink-0" />
                      <span>{computedAvgRating}★</span>
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* ── RIGHT COLUMN: hero illustration (desktop only) ── */}
            <div className="hidden lg:flex items-center justify-center relative select-none pointer-events-none">
              {/* Main illustration card */}
              <div className="relative w-full max-w-sm">
                {/* Background glow */}
                <div className="absolute inset-0 rounded-3xl bg-white/10 backdrop-blur-sm border border-white/20" />

                {/* Central icon hub */}
                <div className="relative z-10 p-8 flex flex-col items-center gap-5">
                  {/* Top row of service icons */}
                  <div className="flex gap-4">
                    {[
                      { icon: ChefHat,    label: isHi ? 'रसोइया' : 'Cook',        bg: 'from-orange-400 to-amber-500',  glow: '#f97316' },
                      { icon: Sparkles,   label: isHi ? 'सफाई' : 'Maid',          bg: 'from-sky-400 to-blue-500',      glow: '#0ea5e9' },
                      { icon: Zap,        label: isHi ? 'इलेक्ट्रीशियन' : 'Electrician', bg: 'from-amber-400 to-yellow-500', glow: '#f59e0b' },
                    ].map(({ icon: Icon, label, bg, glow }) => (
                      <div key={label} className="flex flex-col items-center gap-2">
                        <div
                          className={`h-16 w-16 rounded-2xl bg-gradient-to-br ${bg} flex items-center justify-center shadow-xl`}
                          style={{ boxShadow: `0 12px 32px -6px ${glow}66` }}
                        >
                          <Icon className="h-7 w-7 text-white" />
                        </div>
                        <span className="text-xs font-bold text-white">{label}</span>
                      </div>
                    ))}
                  </div>

                  {/* Center trust badge */}
                  <div className="flex items-center gap-3 rounded-2xl bg-white/95 backdrop-blur-md border border-white px-5 py-3.5 shadow-xl">
                    <div className="h-10 w-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center">
                      <ShieldCheck className="h-5 w-5 text-emerald-600" />
                    </div>
                    <div>
                      <p className="text-xs font-black text-slate-950 leading-tight">{isHi ? 'आधार सत्यापित' : 'Aadhaar Verified'}</p>
                      <p className="text-[11px] font-semibold text-slate-600 mt-0.5">{isHi ? 'आधार केवाईसी सत्यापित साथी' : 'Aadhaar KYC verified partners'}</p>
                    </div>
                  </div>

                  {/* Bottom row of service icons */}
                  <div className="flex gap-4">
                    {[
                      { icon: Wrench,     label: isHi ? 'प्लंबर' : 'Plumber',   bg: 'from-blue-500 to-indigo-600',  glow: '#3b82f6' },
                      { icon: Users,      label: isHi ? 'ऑल-राउंडर' : 'All-Rounder', bg: 'from-emerald-500 to-teal-600', glow: '#10b981' },
                      { icon: Hammer,     label: isHi ? 'बढ़ई' : 'Carpenter',  bg: 'from-amber-700 to-yellow-800', glow: '#b45309' },
                    ].map(({ icon: Icon, label, bg, glow }) => (
                      <div key={label} className="flex flex-col items-center gap-2">
                        <div
                          className={`h-16 w-16 rounded-2xl bg-gradient-to-br ${bg} flex items-center justify-center shadow-xl`}
                          style={{ boxShadow: `0 12px 32px -6px ${glow}66` }}
                        >
                          <Icon className="h-7 w-7 text-white" />
                        </div>
                        <span className="text-xs font-bold text-white">{label}</span>
                      </div>
                    ))}
                  </div>

                  {/* Conditional rating badge (only shown once totalReviews >= 10) */}
                  {showAggregateRating && computedAvgRating && (
                    <div className="flex items-center gap-2 rounded-full bg-white/95 border border-white px-4 py-2 shadow-md">
                      <Star className="h-4 w-4 text-amber-500 fill-amber-400" />
                      <span className="text-sm font-black text-slate-950">{computedAvgRating}</span>
                      <span className="text-[11px] font-semibold text-slate-600">{isHi ? 'औसत रेटिंग' : 'Avg Rating'}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Floating accent cards (High-contrast frosted cards) */}
              <div className="absolute -top-4 -right-4 rounded-2xl bg-white/95 backdrop-blur-md border border-white px-3.5 py-2.5 shadow-xl">
                <p className="text-xs font-black text-slate-950">Booking fee from ₹29</p>
                <p className="text-[11px] font-semibold text-emerald-700">Helper keeps 100% of pay</p>
              </div>
              <div className="absolute -bottom-4 -left-4 rounded-2xl bg-white/95 backdrop-blur-md border border-white px-3.5 py-2.5 shadow-xl">
                <p className="text-xs font-black text-slate-950">⚡ Fast local response</p>
                <p className="text-[11px] font-semibold text-slate-600">Serving Deoria colonies</p>
              </div>
            </div>

          </div>{/* end grid */}
        </div>
      </section>

      {/* ════════════════ OFFER BANNER CAROUSEL ════════════════ */}
      <section className="mx-auto max-w-6xl px-4 mt-5 w-full min-w-0 overflow-hidden">
        <div className="relative min-w-0">

          {/* ── Slides track ── overflow:hidden clips slides cleanly */}
          <div
            ref={carouselRef}
            className="flex overflow-x-hidden no-scrollbar rounded-2xl relative z-10"
            style={{ scrollSnapType: 'x mandatory', scrollBehavior: 'smooth' }}
          >
            {OFFER_BANNERS.map((b) => (
              <div
                key={b.id}
                style={{ scrollSnapAlign: 'start', minWidth: '100%', maxWidth: '100%' }}
                className={`relative flex-shrink-0 w-full rounded-2xl bg-gradient-to-r ${b.bg} overflow-hidden cursor-pointer select-none`}
                onClick={() => handleBannerAction(b.id)}
              >
                {/* Decorative blobs inside slide */}
                <div className={`absolute right-0 top-0 h-32 w-32 rounded-full ${b.blob1} blur-2xl pointer-events-none`} />
                <div className={`absolute -left-8 bottom-0 h-24 w-24 rounded-full ${b.blob2} blur-2xl pointer-events-none`} />

                {/* Inner content — px-10 gives room so arrows never overlap text */}
                <div className="relative z-10 flex items-center justify-between gap-4 px-10 py-5 sm:py-6 min-w-0">
                  <div className="min-w-0 flex-1">
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-2.5 py-1 text-[10px] font-black tracking-widest text-white uppercase mb-2">
                      <span>{b.icon}</span>
                      <span>{b.label}</span>
                    </div>
                    <h3 className="font-display font-black text-white text-sm sm:text-lg leading-tight">
                      {b.title}
                    </h3>
                    <p className="mt-1 text-[11px] sm:text-xs text-white/80 leading-relaxed max-w-xs">
                      {b.subtitle}
                    </p>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleBannerAction(b.id);
                      }}
                      className="mt-3 relative z-20 cursor-pointer pointer-events-auto inline-flex items-center gap-1.5 rounded-xl bg-white text-slate-900 font-bold text-xs px-4 py-2.5 shadow-md hover:bg-slate-100 hover:scale-105 active:scale-95 transition-all"
                    >
                      {b.cta} <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="text-4xl sm:text-5xl shrink-0 opacity-90 pr-1">{b.icon}</div>
                </div>
              </div>
            ))}
          </div>

          {/* ── Nav arrows container — pointer-events-none so it never blocks slide content, arrows have pointer-events-auto ── */}
          <div className="absolute inset-y-0 inset-x-1 flex items-center justify-between pointer-events-none z-30">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                scrollTo(bannerIdx - 1);
              }}
              className="pointer-events-auto h-8 w-8 rounded-full bg-white/90 backdrop-blur-sm shadow-lg flex items-center justify-center hover:bg-white active:scale-90 transition-all cursor-pointer"
              aria-label="Previous slide"
            >
              <ChevronLeft className="h-4 w-4 text-slate-700" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                scrollTo(bannerIdx + 1);
              }}
              className="pointer-events-auto h-8 w-8 rounded-full bg-white/90 backdrop-blur-sm shadow-lg flex items-center justify-center hover:bg-white active:scale-90 transition-all cursor-pointer"
              aria-label="Next slide"
            >
              <ChevronRight className="h-4 w-4 text-slate-700" />
            </button>
          </div>

          {/* Dot Indicators */}
          <div className="flex items-center justify-center gap-1.5 mt-3 relative z-20">
            {OFFER_BANNERS.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => scrollTo(i)}
                className={`rounded-full transition-all cursor-pointer ${i === bannerIdx ? 'w-5 h-1.5 bg-brand-600' : 'w-1.5 h-1.5 bg-slate-300'}`}
                aria-label={`Go to slide ${i + 1}`}
              />
            ))}
          </div>
        </div>
      </section>

      {/* ════════════════ TRUST STATS STRIP ════════════════ */}
      <section className="mx-auto max-w-6xl px-4 mt-5 w-full min-w-0">
        <div className={`grid ${trustStats.length >= 4 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'} gap-2 sm:gap-3`}>
          {trustStats.map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.label} className={`${s.bg} rounded-xl sm:rounded-2xl p-2.5 sm:p-3.5 flex flex-col items-center text-center shadow-2xs`}>
                <Icon className={`h-4 w-4 sm:h-5 sm:w-5 ${s.color} mb-1`} />
                <span className={`font-black text-xs sm:text-base ${s.color} leading-tight`}>{s.value}</span>
                <span className="text-[10px] sm:text-xs font-bold text-slate-700 mt-0.5 leading-snug">{s.label}</span>
              </div>
            );
          })}
        </div>
      </section>

      {/* ════════════════ SERVICE CATEGORIES GRID ════════════════ */}
      <section id="services" className="mx-auto max-w-6xl px-4 mt-7 w-full min-w-0">
        <div className="flex items-end justify-between mb-4">
          <div>
            <span className="text-[10px] font-black uppercase tracking-widest text-brand-600">
              {isHi ? 'सेवाएं' : 'Our Services'}
            </span>
            <h2 className="mt-0.5 font-display text-xl sm:text-2xl font-extrabold text-slate-900 leading-tight">
              {isHi ? 'घरेलू सेवाएं चुनें' : 'What do you need today?'}
            </h2>
          </div>
          <button
            onClick={() => { setFilter('all'); handleSearch(); }}
            className="text-xs font-bold text-brand-600 hover:text-brand-700 inline-flex items-center gap-0.5 shrink-0"
          >
            {isHi ? 'सभी देखें' : 'See all'} <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-4 sm:grid-cols-4 md:grid-cols-4 lg:grid-cols-8 gap-2.5 sm:gap-3.5 w-full">
          {CATEGORY_GRID.map((cat) => {
            const Icon = cat.icon;
            const isActive = filter === cat.id || selectedCategory === cat.id;
            const isCategoryLive =
              areaAvailability.isAvailable &&
              (areaAvailability.availableCategories.length === 0 ||
                areaAvailability.availableCategories.includes(cat.id));

            return (
              <button
                key={cat.id}
                onClick={() => {
                  if (isCategoryLive) {
                    setFilter(cat.id as ServiceId);
                    if (setSelectedCategory) setSelectedCategory(cat.id as ServiceId);
                    setView('category');
                  } else {
                    setNotifyTargetService(cat.id);
                    setNotifyModalOpen(true);
                  }
                }}
                className={`group flex flex-col items-center gap-2 p-3 sm:p-4 rounded-2xl border transition-all duration-200 active:scale-95 text-center w-full ${
                  isActive
                    ? 'border-brand-400 bg-brand-50 ring-2 ring-brand-200 shadow-md'
                    : isCategoryLive
                    ? 'border-slate-200/80 bg-white hover:border-brand-200 hover:shadow-md hover:-translate-y-0.5'
                    : 'border-amber-200 bg-amber-50/40 hover:border-amber-300 hover:shadow-sm'
                }`}
              >
                {/* Icon */}
                <div
                  className={`grid h-12 w-12 sm:h-14 sm:w-14 place-items-center rounded-2xl bg-gradient-to-br ${cat.iconBg} text-white transition-transform group-hover:scale-110 group-active:scale-95 shadow-md`}
                  style={{ boxShadow: `0 8px 20px -4px ${cat.glow}` }}
                >
                  <Icon className="h-5 w-5 sm:h-6 sm:w-6" />
                </div>

                {/* Label */}
                <div className="min-w-0 w-full">
                  <p className={`text-[10px] sm:text-xs font-extrabold leading-snug break-words ${isActive ? 'text-brand-700' : 'text-slate-800 group-hover:text-brand-700'} transition-colors`}>
                    {cat.label}
                  </p>
                  {isCategoryLive ? (
                    <p className="text-[9px] sm:text-[10px] font-bold text-slate-400 mt-0.5">
                      from {cat.price}
                    </p>
                  ) : (
                    <span className="text-[8px] sm:text-[9px] font-black text-amber-800 bg-amber-200/80 px-1.5 py-0.5 rounded-full inline-block mt-0.5">
                      Coming Soon
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* ════════════════ COMING SOON BANNER & DEMAND GATE ════════════════ */}
      {!areaAvailability.isAvailable && (
        <section className="mx-auto max-w-6xl px-4 mt-7 w-full min-w-0">
          <div className="rounded-3xl border-2 border-amber-300 bg-gradient-to-r from-amber-50 via-orange-50 to-amber-50 p-5 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-5 shadow-sm">
            <div className="flex items-start gap-4">
              <div className="grid h-12 w-12 sm:h-14 sm:w-14 shrink-0 place-items-center rounded-2xl bg-amber-500 text-white text-2xl shadow-soft">
                🚀
              </div>
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-200/80 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-950 mb-1">
                  <Sparkles className="h-3 w-3 text-amber-700" />
                  <span>Coming Soon in {cleanLocation}</span>
                </div>
                <h3 className="font-display font-black text-slate-950 text-base sm:text-xl">
                  {isHi
                    ? `${cleanLocation} में मददमित्र सेवा जल्द शुरू हो रही है!`
                    : `MadadMitra is Launching Soon in ${cleanLocation}!`}
                </h3>
                <p className="mt-1 text-xs sm:text-sm text-slate-700 leading-relaxed max-w-2xl">
                  {isHi
                    ? `वर्तमान में ${cleanLocation} में कोई सत्यापित कारीगर ऑनलाइन नहीं है। हम आपके इलाके में आधार-सत्यापित स्थानीय साथियों को जोड़ रहे हैं। नीचे 'Notify Me' दबाएं ताकि सेवा शुरू होते ही आपको सूचना मिल सके।`
                    : `No verified helpers are currently online in ${cleanLocation}. We are actively onboarding Aadhaar-verified local partners. Request your area below to speed up the launch!`}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setNotifyTargetService(null);
                  setNotifyModalOpen(true);
                }}
                className="btn-primary py-3 px-5 text-xs sm:text-sm font-black rounded-xl shadow-soft flex items-center gap-2 shrink-0 active:scale-95"
              >
                <Bell className="h-4 w-4" />
                <span>{isHi ? 'लॉन्च पर मुझे सूचित करें' : 'Notify Me When Live'}</span>
              </button>
              <button
                type="button"
                onClick={() => openAuthModal('worker', 'signup')}
                className="btn bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 py-3 px-4 text-xs font-bold rounded-xl shadow-xs shrink-0"
              >
                {isHi ? 'पार्टनर बनें' : 'Pre-Register as Partner'}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* ════════════════ GUARANTEE CARDS ════════════════ */}
      <section className="mx-auto max-w-6xl px-4 mt-8 w-full min-w-0">
        <div className="text-center mb-5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 border border-brand-200 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-brand-700 mb-2">
            <ShieldCheck className="h-3.5 w-3.5" /> {isHi ? 'मदद मित्र गारंटी' : 'The MadadMitra Guarantee'}
          </span>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900">
            {isHi ? 'हर बार सेवा में बेहतरीन' : 'Quality Guaranteed on Every Visit'}
          </h2>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { icon: BadgeCheck, color: 'text-brand-600', bg: 'bg-brand-50', title: isHi ? 'हर मददगार आधार-सत्यापित' : 'Aadhaar-Verified Helpers', desc: isHi ? 'हर मददगार आधार केवाईसी से सत्यापित है' : 'Every helper is Aadhaar-verified before onboarding' },
            { icon: Zap,        color: 'text-amber-600', bg: 'bg-amber-50',  title: isHi ? '₹29 से बुकिंग शुल्क' : 'Booking fee from ₹29', desc: isHi ? 'मददगार को सेवा शुल्क का 100% मिलता है' : 'Your helper keeps 100% of the service charge' },
            { icon: ShieldCheck,color: 'text-emerald-600',bg:'bg-emerald-50',title: isHi ? '48-घंटे री-वर्क गारंटी' : '48-Hour Re-work Guarantee',  desc: isHi ? '48 घंटे के भीतर समस्या पर री-वर्क सहायता' : 'Re-work coordination if an issue recurs within 48 hrs' },
            { icon: CheckCircle2,color: 'text-sky-600',  bg: 'bg-sky-50',    title: isHi ? 'काम के बाद भुगतान' : 'Pay After Work',   desc: isHi ? 'नकद या सीधे मददगार के UPI पर भुगतान' : 'Pay service charge via Cash or direct UPI to helper' },
          ].map((g) => {
            const Icon = g.icon;
            return (
              <div key={g.title} className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-xs hover:shadow-md transition-shadow">
                <div className={`${g.bg} h-10 w-10 rounded-xl grid place-items-center mb-3`}>
                  <Icon className={`h-5 w-5 ${g.color}`} />
                </div>
                <h3 className="font-bold text-slate-900 text-xs sm:text-sm leading-snug">{g.title}</h3>
                <p className="mt-1 text-[10px] sm:text-[11px] text-slate-500 leading-relaxed">{g.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* ════════════════ FULL SERVICE CATALOG (original card grid) ════════════════ */}
      <section id="results" className="mx-auto max-w-6xl px-4 mt-8 w-full min-w-0">
        <div className="flex items-end justify-between mb-4">
          <div>
            <span className="text-[10px] font-black uppercase tracking-widest text-brand-600">
              {isHi ? 'सभी सेवाएं' : 'All Services'}
            </span>
            <h2 className="mt-0.5 font-display text-xl sm:text-2xl font-extrabold text-slate-900">
              {isHi ? 'पूरी सेवा सूची' : 'Complete Service Catalog'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {isHi
                ? `${city} में सेवा उपलब्ध • ₹29 से सुरक्षा शुल्क`
                : `Live in ${city} • Starting at ₹29 Suraksha Fee • 0% Helper Commission`}
            </p>
          </div>
          {filter !== 'all' && (
            <button
              onClick={() => setFilter('all')}
              className="text-xs font-bold text-rose-500 hover:text-rose-600 inline-flex items-center gap-0.5 shrink-0"
            >
              Clear filter
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4 w-full">
          {SERVICES.map((s) => {
            const Icon = s.icon;
            const isActive = selectedCategory === s.id;
            const isServiceLive =
              areaAvailability.isAvailable &&
              (areaAvailability.availableCategories.length === 0 ||
                areaAvailability.availableCategories.includes(s.id));

            return (
              <button
                key={s.id}
                onClick={() => {
                  if (isServiceLive) {
                    if (setSelectedCategory) setSelectedCategory(s.id);
                    setView('category');
                  } else {
                    setNotifyTargetService(s.id);
                    setNotifyModalOpen(true);
                  }
                }}
                className={`group card-hover p-4 sm:p-5 text-left flex flex-col justify-between transition-all duration-200 active:scale-[0.97] w-full rounded-2xl border ${
                  isActive
                    ? 'border-brand-500 ring-2 ring-brand-200 bg-brand-50/30 shadow-soft'
                    : isServiceLive
                    ? 'border-slate-200/80 bg-white hover:border-brand-300'
                    : 'border-amber-200 bg-amber-50/30 hover:border-amber-300'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between">
                    <div className={`grid h-11 w-11 sm:h-13 sm:w-13 place-items-center rounded-2xl bg-gradient-to-br ${s.accent} text-white shadow-soft transition-transform group-hover:scale-105 group-hover:-rotate-2 p-2.5 shrink-0`}>
                      <Icon className="h-5 w-5 sm:h-6 sm:w-6" />
                    </div>
                    {isServiceLive ? (
                      <span className="badge bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9px] sm:text-[10px] px-2">
                        Live
                      </span>
                    ) : (
                      <span className="badge bg-amber-100 text-amber-800 border border-amber-300 text-[9px] sm:text-[10px] px-2 font-bold">
                        Coming Soon
                      </span>
                    )}
                  </div>
                  <h3 className="mt-3 font-display text-sm sm:text-base font-extrabold text-slate-900 group-hover:text-brand-700 transition-colors leading-snug">
                    {s.title}
                  </h3>
                  <p className="mt-1 text-[11px] sm:text-xs text-slate-500 line-clamp-2 leading-relaxed">
                    {s.description}
                  </p>
                </div>
                <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between">
                  <div>
                    <span className="text-[9px] sm:text-[10px] uppercase font-bold text-slate-400 block">From</span>
                    <span className="font-extrabold text-brand-700 text-xs sm:text-sm">₹{s.startingPrice}</span>
                  </div>
                  {isServiceLive ? (
                    <span className="text-[11px] sm:text-xs font-bold text-brand-600 group-hover:translate-x-1 transition-transform inline-flex items-center gap-0.5">
                      Book →
                    </span>
                  ) : (
                    <span className="text-[11px] sm:text-xs font-bold text-amber-700 group-hover:underline inline-flex items-center gap-1">
                      Notify Me 🔔
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* ════════════════ HOW MADADMITRA WORKS DIFFERENTLY ════════════════ */}
      <UrbanCompanyComparison />

      {/* ════════════════ DEORIA EARLY LAUNCH NEIGHBOURHOOD CARD ════════════════ */}
      <section className="mx-auto max-w-6xl px-4 mt-4 w-full min-w-0">
        <div className="rounded-3xl border border-brand-200/80 bg-gradient-to-br from-brand-50 via-white to-emerald-50/60 p-5 sm:p-8 shadow-sm">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-100 text-brand-800 font-extrabold text-[10px] uppercase tracking-wider px-3 py-1">
                <MapPin className="h-3 w-3 text-brand-600" />
                {isHi ? 'देवरिया अर्ली लॉन्च • अपनों के लिए' : 'Deoria Early Launch • Built for Our Neighbours'}
              </span>
              <h2 className="font-display text-xl sm:text-2xl font-black text-slate-900 mt-2.5 leading-snug">
                {isHi
                  ? 'राघव नगर, सिविल लाइंस और भटवलिया से देवरिया के घरों के लिए शुरू'
                  : 'Serving Early Households in Deoria — Starting with Our Own Neighbours'}
              </h2>
              <p className="mt-2 text-xs sm:text-sm text-slate-600 leading-relaxed">
                {isHi
                  ? 'हम देवरिया (राघव नगर, सिविल लाइंस, भटवलिया व आसपास की कॉलोनियों) में आधार-सत्यापित मददगारों को पारदर्शी दरों पर जोड़ रहे हैं। पहली सेवा बुक करें और बुकिंग के बाद अपनी वास्तविक समीक्षा साझा करें।'
                  : 'We are launching across Raghav Nagar, Civil Lines, Bhatwaliya, and nearby Deoria colonies with fixed rate cards and Aadhaar-verified local helpers. Book a service and share verified post-booking feedback in My Bookings to help neighbours hire with confidence.'}
              </p>
              <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-semibold text-slate-600">
                <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-1">📍 Raghav Nagar</span>
                <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-1">📍 Civil Lines</span>
                <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-1">📍 Bhatwaliya</span>
                <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-1">📍 Subhash Chowk &amp; nearby colonies</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row md:flex-col gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const el = document.getElementById('services');
                  if (el) el.scrollIntoView({ behavior: 'smooth' });
                }}
                className="btn-primary py-3 px-5 text-xs sm:text-sm font-bold rounded-xl shadow-soft inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <span>{isHi ? 'देवरिया में सेवा बुक करें' : 'Try a Service in Deoria'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setView('bookings')}
                className="btn bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 py-2.5 px-4 text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Star className="h-3.5 w-3.5 text-amber-500" />
                <span>{isHi ? 'बुकिंग के बाद समीक्षा दें' : 'Rate After Your Booking'}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ════════════════ SOS MODAL ════════════════ */}
      {showSosModal && (
        <SOSBookingModal
          open={showSosModal}
          onClose={() => setShowSosModal(false)}
        />
      )}

      {/* ════════════════ NOTIFY DEMAND MODAL (COMING SOON GATE) ════════════════ */}
      <NotifyDemandModal
        open={notifyModalOpen}
        onClose={() => setNotifyModalOpen(false)}
        area={cleanLocation}
        city={areaAvailability.checkedCity}
        serviceCategory={notifyTargetService}
      />

      {/* ── Floating Toast Notification ── */}
      {toastMsg && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-slate-900/95 text-white px-5 py-3 rounded-full shadow-2xl text-xs sm:text-sm font-bold flex items-center gap-2.5 border border-slate-700/80 backdrop-blur-md animate-fade-in pointer-events-none whitespace-nowrap">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
}
