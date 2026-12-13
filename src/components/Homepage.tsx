import { useMemo, useState, useEffect, useCallback, lazy, Suspense } from 'react';
import {
  Search,
  Star,
  BadgeCheck,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Zap,
  ChevronDown,
  ChevronUp,
  Sparkles,
  MapPin,
  ArrowRight,
  Tag,
  Bell,
  HelpCircle,
  Briefcase,
  Lock,
  Headphones,
  X,
  Wallet,
  KeyRound,
  IndianRupee,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLanguage } from '../context/LanguageContext';
import { SERVICES, SERVICE_LABELS, type ServiceId } from '../data/mockData';
import { checkAreaAvailability, isDeoriaLocation } from '../services/availabilityService';
import { setPendingPromoCode } from '../services/pricingService';
import { getPlatformCatalogConfig, type PlatformCatalogConfig } from '../services/catalogConfigService';
import { AadhaarVerifyExplainer } from './AadhaarVerifyExplainer';
import UrbanCompanyComparison from './UrbanCompanyComparison';
import type { AreaAvailabilityResult } from '../types';

const SOSBookingModal = lazy(() => import('./SOSBookingModal'));
const NotifyDemandModal = lazy(() => import('./NotifyDemandModal'));

export default function Homepage() {
  const { workers, bookings, city, setView, catalogMode, openAuthModal, setSelectedCategory, selectedCategory } = useApp();
  const { language } = useLanguage();
  const isHi = language === 'hi';
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ServiceId | 'all'>('all');
  const [showSosModal, setShowSosModal] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  // Area-based availability check state
  const [checkingArea, setCheckingArea] = useState(true);
  const [areaAvailability, setAreaAvailability] = useState<AreaAvailabilityResult>({
    isAvailable: false,
    helperCount: 0,
    availableCategories: [],
    isComingSoonArea: false,
    checkedArea: 'Deoria',
    checkedCity: 'Deoria',
  });
  const [notifyModalOpen, setNotifyModalOpen] = useState(false);
  const [notifyTargetService, setNotifyTargetService] = useState<string | null>(null);
  const [catalogConfig, setCatalogConfig] = useState<PlatformCatalogConfig>(() =>
    getPlatformCatalogConfig()
  );

  useEffect(() => {
    const syncCatalogCfg = () => setCatalogConfig(getPlatformCatalogConfig());
    window.addEventListener('madadmitra:catalog_config_updated', syncCatalogCfg);
    window.addEventListener('storage', syncCatalogCfg);
    return () => {
      window.removeEventListener('madadmitra:catalog_config_updated', syncCatalogCfg);
      window.removeEventListener('storage', syncCatalogCfg);
    };
  }, []);

  useEffect(() => {
    let active = true;
    setCheckingArea(true);
    checkAreaAvailability(city, undefined, workers)
      .then((res) => {
        if (active) {
          setAreaAvailability(res);
          setCheckingArea(false);
        }
      })
      .catch(() => {
        if (active) setCheckingArea(false);
      });
    return () => {
      active = false;
    };
  }, [city, workers]);

  // ── Filtered workers ──────────────────────────────────────────────────────
  const filteredWorkers = useMemo(() => {
    const isDeoriaSelected = isDeoriaLocation(city);
    return workers.filter((w) => {
      if (catalogMode === 'verified_only' && !w.isRealPartner && !w.id.startsWith('w_live_')) return false;
      if (!w.online) return false;
      const sel = city.toLowerCase().trim();
      const wCity = (w.city || 'deoria').toLowerCase().trim();
      const wArea = (w.primary_area || w.area || '').toLowerCase().trim();
      const wServiceable = Array.isArray(w.serviceable_areas)
        ? w.serviceable_areas.map((a) => a.toLowerCase().trim())
        : [];
      let matchCity = false;
      const isAllDeoria =
        isDeoriaSelected &&
        (sel.includes('all areas') || sel.includes('all deoria') || sel === 'deoria');

      if (isAllDeoria) {
        matchCity = wCity.includes('deoria') || isDeoriaLocation(wArea);
      } else if (!sel.includes('coming soon')) {
        matchCity =
          (Boolean(wArea) && (wArea.includes(sel) || sel.includes(wArea))) ||
          wServiceable.some(
            (sArea) =>
              sArea.includes(sel) ||
              sel.includes(sArea) ||
              (isDeoriaSelected && (sArea.includes('all areas') || sArea === 'deoria'))
          ) ||
          (isDeoriaSelected && (wArea.includes('all areas') || wArea === 'deoria')) ||
          (!isDeoriaSelected && wCity === sel);
      } else {
        const targetCity = sel.replace('(coming soon)', '').trim();
        matchCity = wCity === targetCity;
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

  const dynamicLiveCategoryIds = useMemo(() => {
    if (areaAvailability.isComingSoonArea) return new Set<string>();
    const liveSet = new Set<string>();
    areaAvailability.availableCategories.forEach((c) => {
      const id = c.toLowerCase();
      if ((catalogConfig.statuses[id] || 'coming_soon') === 'live') {
        liveSet.add(id);
      }
    });
    return liveSet;
  }, [areaAvailability, catalogConfig]);

  const openCategoryOrWaitlist = useCallback(
    (categoryId: ServiceId) => {
      if (dynamicLiveCategoryIds.has(categoryId)) {
        setFilter(categoryId);
        if (setSelectedCategory) setSelectedCategory(categoryId);
        setView('category');
      } else {
        setNotifyTargetService(categoryId);
        setNotifyModalOpen(true);
      }
    },
    [dynamicLiveCategoryIds, setSelectedCategory, setView]
  );

  const handleSearch = () => {
    const q = query.trim().toLowerCase();
    if (q) {
      if (/(maid|clean|floor|scrub|utensil|bartan|jhadu|pocha|kitchen|bathroom|dust)/.test(q)) {
        openCategoryOrWaitlist('cleaner');
        return;
      }
      if (/(cook|chef|roti|meal|food|tiffin|breakfast|rasoi)/.test(q)) {
        openCategoryOrWaitlist('all-rounder');
        return;
      }
      if (/(electric|fan|switch|mcb|geyser|wiring|light)/.test(q)) {
        openCategoryOrWaitlist('electrician');
        return;
      }
      if (/(plumb|tap|pipe|sink|tank|flush|water|leak)/.test(q)) {
        openCategoryOrWaitlist('plumber');
        return;
      }
      if (/(carpent|lock|door|hinge|wood|furniture)/.test(q)) {
        openCategoryOrWaitlist('carpenter');
        return;
      }
      if (/(paint|wall|damp|seepage|putty)/.test(q)) {
        openCategoryOrWaitlist('painter');
        return;
      }
      if (/(all-?rounder|full-?day|half-?day)/.test(q)) {
        openCategoryOrWaitlist('all-rounder');
        return;
      }
      if (/(tag-?team|combo|party|festive)/.test(q)) {
        openCategoryOrWaitlist('tag-team');
        return;
      }
    }
    document.getElementById('results')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const handleApplyLaunchPromo = () => {
    setPendingPromoCode('MADADDO');
    try {
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText('MADADDO');
      }
    } catch {
      // fallback
    }
    setToastMsg(
      isHi
        ? 'प्रोमो कोड MADADDO लागू हो गया! पहली बुकिंग पर ₹0 बुकिंग शुल्क।'
        : 'Promo MADADDO saved! Applies ₹0 booking fee on your first booking.'
    );
    setTimeout(() => setToastMsg(null), 4000);
    const servicesEl = document.getElementById('services') || document.getElementById('results');
    if (servicesEl) {
      servicesEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const cleanLocation = city.replace(/\(coming soon\)/i, '').trim();
  const liveCount = filteredWorkers.length;
  const totalReviews = useMemo(() => {
    const workerReviews = workers.reduce((sum, w) => sum + (Number(w.reviews_count) || 0), 0);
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
    return [
      {
        icon: ShieldCheck,
        title: isHi ? 'आधार-सत्यापित मददगार' : 'Aadhaar-verified helpers',
        subtitle: isHi ? 'सहमति-आधारित KYC जांच' : 'Consent-based local KYC',
        color: 'text-teal-700',
        bg: 'bg-teal-50 border border-teal-200/80',
      },
      {
        icon: Tag,
        title: isHi ? 'तय रेट-कार्ड' : 'Fixed rate-card',
        subtitle: isHi ? 'काम से पहले स्पष्ट दाम' : 'Upfront task pricing',
        color: 'text-brand-700',
        bg: 'bg-brand-50 border border-brand-200/80',
      },
      {
        icon: Lock,
        title: isHi ? 'OTP सुरक्षा' : 'OTP security',
        subtitle: isHi ? 'स्टार्ट व एंड विज़िट कोड' : 'Start & end visit codes',
        color: 'text-teal-700',
        bg: 'bg-teal-50 border border-teal-200/80',
      },
      {
        icon: Headphones,
        title: isHi ? '48-घंटे सहायता' : '48-hour support',
        subtitle: isHi ? 'री-वर्क व हेल्प डेस्क' : 'Re-work help desk',
        color: 'text-accent-700',
        bg: 'bg-accent-50 border border-accent-200/80',
      },
    ];
  }, [isHi]);
  const availText = !areaAvailability.isAvailable
    ? (isHi
        ? `📍 ${cleanLocation} में जल्द आ रहे हैं • वेटलिस्ट से जुड़ें`
        : `📍 Coming Soon in ${cleanLocation} • Helpers Onboarding`)
    : liveCount > 0
    ? `${liveCount} Verified Helper${liveCount === 1 ? '' : 's'} Available in ${cleanLocation}`
    : `Verified Helpers Active in ${cleanLocation}`;

  // ── SUGGESTED SEARCH CHIPS ─────────────────────────────────────────────────
  const CHIPS: Array<{ text: string; filterKey: ServiceId }> = isHi
    ? [
        { text: 'फ्लोर स्क्रबिंग (झाड़ू-पोछा)', filterKey: 'cleaner' },
        { text: 'बर्तन धुलाई', filterKey: 'cleaner' },
        { text: 'रसोई सफाई', filterKey: 'cleaner' },
      ]
    : [
        { text: 'Floor Scrubbing', filterKey: 'cleaner' },
        { text: 'Utensil Wash', filterKey: 'cleaner' },
        { text: 'Kitchen Clean', filterKey: 'cleaner' },
      ];

  return (
    <div className="w-full max-w-full overflow-x-hidden bg-[#F7F6F1] pb-24 md:pb-6">

      {/* ════════════════════════ MOBILE APP-FIRST HERO & AD SPACE (< 768px) ════════════════════════ */}
      <section className="md:hidden relative w-full bg-gradient-to-br from-[#0B2545] via-[#133858] to-[#1D4E6E] text-white px-4 pt-5 pb-6 rounded-b-[2rem] shadow-md overflow-hidden">
        <div
          className="absolute inset-0 opacity-[0.08] pointer-events-none"
          style={{
            backgroundImage: 'radial-gradient(circle, white 1px, transparent 1px)',
            backgroundSize: '18px 18px',
          }}
        />
        <div className="absolute -right-10 -bottom-10 h-40 w-40 rounded-full bg-[#E59A2B]/15 blur-2xl pointer-events-none" />
        <div className="relative min-w-0">
          {/* Clean full-width rounded search bar with comfortable top breathing room */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSearch();
            }}
            className="relative flex items-center rounded-2xl bg-white shadow-lg ring-1 ring-white/25"
          >
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              enterKeyHint="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label={isHi ? 'सेवा खोजें' : 'Search for home service'}
              placeholder={isHi ? 'मेड, सफाई, इलेक्ट्रीशियन खोजें...' : 'Search for maid, cleaning, electrician...'}
              className="w-full rounded-2xl bg-transparent py-3 pl-11 pr-9 text-[13.5px] font-medium text-slate-900 placeholder:text-slate-500 outline-none focus-visible:ring-2 focus-visible:ring-[#E59A2B]/50 [&::-webkit-search-cancel-button]:hidden"
            />
            {query.trim().length > 0 && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={isHi ? 'खोज साफ़ करें' : 'Clear search'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </form>

          {/* Dedicated spacious area beneath search input for promotional / featured ads */}
          <div
            id="mobile-hero-ad-slot"
            aria-label="Featured space below search"
            className="mt-3.5 min-h-[92px] w-full rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3"
          />
        </div>
      </section>

      {/* ════════════════════════ DESKTOP HERO (>= 768px, Deep Navy-to-Slate Gradient) ════════════════════════ */}
      <section className="hidden md:block relative w-full max-w-full bg-gradient-to-br from-[#0B2545] via-[#133858] to-[#1D4E6E] text-white hero-clip overflow-hidden" style={{ contain: 'paint' }}>
        {/* Crisp dot-grid texture */}
        <div
          className="absolute inset-0 opacity-[0.09] pointer-events-none"
          style={{
            backgroundImage: 'radial-gradient(circle, white 1px, transparent 1px)',
            backgroundSize: '22px 22px',
          }}
        />
        {/* Subtle ambient radial accents matching logo slate-blue & warm amber */}
        <div className="absolute right-0 top-0 h-80 w-80 rounded-full bg-[#355C84]/35 blur-3xl pointer-events-none" />
        <div className="absolute -left-16 bottom-0 h-72 w-72 rounded-full bg-[#F59B2B]/15 blur-3xl pointer-events-none" />

        <div className="relative mx-auto max-w-6xl px-4 pt-8 pb-12 sm:pt-11 sm:pb-16 w-full min-w-0">
          <div className="grid grid-cols-1 lg:grid-cols-12 items-center gap-8 lg:gap-10">

            {/* ── LEFT COLUMN: crisp white copy + search + frosted chips + CTA ── */}
            <div className="lg:col-span-7 min-w-0">
              {/* Live Location & Helper Status Pill */}
              <div className="inline-flex items-center gap-2 rounded-full bg-white/15 backdrop-blur-md border border-white/25 px-3.5 py-1.5 text-xs font-semibold text-white max-w-full min-w-0 mb-5 shadow-xs">
                <span
                  className={`h-2 w-2 rounded-full shrink-0 ${
                    areaAvailability.isAvailable ? 'bg-teal-300 animate-pulse' : 'bg-[#E59A2B]'
                  }`}
                />
                <span className="truncate min-w-0">{availText}</span>
              </div>

              {/* Primary Headline */}
              <h1 className="font-display text-[1.9rem] sm:text-4xl lg:text-[3.05rem] font-extrabold leading-[1.09] tracking-tight text-white text-balance">
                {isHi ? 'घर के लिए भरोसेमंद\nमददगार खोजें' : 'Find Trusted Helpers\nfor Your Home'}
              </h1>
              <p className="mt-3 text-sm sm:text-base text-slate-100 leading-relaxed max-w-xl font-normal">
                {isHi
                  ? '₹119 से सेवाएं शुरू • ₹29+ बुकिंग शुल्क ऑनलाइन • 0% कमीशन के साथ सीधे आधार-सत्यापित मददगार को भुगतान।'
                  : 'Services starting from ₹119 • ₹29+ booking fee online • 0% commission for helpers — pay your verified helper directly after work.'}
              </p>

              {/* Streamlined Single White Search Bar */}
              <div className="mt-6 rounded-2xl bg-white p-1.5 shadow-2xl ring-1 ring-white/25 w-full max-w-xl min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="relative flex-1 min-w-0">
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                      aria-label={isHi ? 'सेवा खोजें' : 'Search for home service'}
                      placeholder={isHi ? 'सफाईकर्मी, इलेक्ट्रीशियन, प्लंबर खोजें...' : 'Search for maid, electrician, plumber...'}
                      className="w-full rounded-xl bg-transparent py-3 pl-10 pr-3 text-sm text-slate-900 placeholder:text-slate-500 outline-none focus-visible:ring-2 focus-visible:ring-[#24496D]/30 transition min-w-0"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleSearch}
                    className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#24496D] hover:bg-[#1B3957] active:scale-95 text-white px-4 sm:px-5 py-3 min-h-[44px] text-sm font-bold shadow-md transition-all cursor-pointer"
                  >
                    <Search className="h-4 w-4 shrink-0" />
                    <span>{isHi ? 'खोजें' : 'Search'}</span>
                  </button>
                </div>
              </div>

              {/* Clean Translucent Task Chips Underneath */}
              <div className="mt-3.5 flex flex-wrap items-center gap-2 min-w-0">
                {CHIPS.map((chip, idx) => {
                  const isChipLive = dynamicLiveCategoryIds.has(chip.filterKey);
                  const isPrimaryHighlight = idx === 0 && isChipLive;
                  return (
                    <button
                      key={chip.text}
                      type="button"
                      onClick={() => openCategoryOrWaitlist(chip.filterKey)}
                      className={`inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-full active:scale-95 text-xs font-bold transition-all cursor-pointer ${
                        isPrimaryHighlight
                          ? 'bg-[#E59A2B] hover:bg-[#EDA942] text-[#0B2545] shadow-md'
                          : isChipLive
                          ? 'bg-white/15 hover:bg-white/25 text-white border border-white/25 backdrop-blur-sm'
                          : 'bg-white/10 hover:bg-white/20 text-slate-100 border border-white/20 backdrop-blur-sm'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                          isPrimaryHighlight
                            ? 'bg-[#0B2545]'
                            : isChipLive
                            ? 'bg-teal-300'
                            : 'bg-[#E59A2B]'
                        }`}
                      />
                      <span>{chip.text}</span>
                    </button>
                  );
                })}
              </div>

              {/* Priority Dispatch CTA & Cohesive Glass Trust Strip */}
              <div className="mt-5 flex flex-wrap items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setShowSosModal(true)}
                  className="inline-flex items-center gap-2 rounded-full bg-[#E59A2B] hover:bg-[#EDA942] active:scale-95 text-[#0B2545] font-black px-5 py-2.5 text-xs sm:text-sm shadow-lg transition-all min-h-[44px] cursor-pointer"
                >
                  <Zap className="h-4 w-4 fill-[#0B2545] shrink-0" />
                  <span className="leading-tight">{isHi ? '🚨 प्राथमिकता डिस्पैच (+₹30)' : 'Priority Dispatch (+₹30)'}</span>
                </button>

                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 border border-white/20 backdrop-blur-md text-white px-3.5 py-2 min-h-[44px] text-xs font-semibold">
                  <ShieldCheck className="h-3.5 w-3.5 text-teal-300 shrink-0" />
                  <span>{isHi ? 'आधार सत्यापित' : 'Aadhaar Verified'}</span>
                </span>

                <AadhaarVerifyExplainer isHi={isHi} dark />

                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 border border-white/20 backdrop-blur-md text-white px-3.5 py-2 min-h-[44px] text-xs font-semibold">
                  <Clock className="h-3.5 w-3.5 text-[#E59A2B] shrink-0" />
                  <span>{isHi ? 'तेज़ स्थानीय सहायता' : 'Fast local response'}</span>
                </span>

                {showAggregateRating && computedAvgRating && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 border border-white/20 backdrop-blur-md text-white px-3.5 py-2 min-h-[44px] text-xs font-semibold">
                    <Star className="h-3.5 w-3.5 text-[#E59A2B] fill-[#E59A2B] shrink-0" />
                    <span>{computedAvgRating}★</span>
                  </span>
                )}
              </div>
            </div>

            {/* ── RIGHT COLUMN: Balanced Showcase Card (Zero Overlapping Elements) ── */}
            <div className="hidden lg:flex lg:col-span-5 items-center justify-center">
              <div className="w-full max-w-md rounded-3xl bg-white border border-white/25 p-3 shadow-2xl space-y-3">
                <div className="aspect-[16/10] w-full overflow-hidden rounded-2xl bg-[#EAE8DF]">
                  <img
                    src="/hero-helper.jpg"
                    alt={
                      isHi
                        ? 'घर की रसोई साफ करती आधार-सत्यापित मददगार'
                        : 'Aadhaar-verified Indian home care helper cleaning a sunlit kitchen counter'
                    }
                    width={1024}
                    height={768}
                    loading="eager"
                    decoding="async"
                    className="h-full w-full object-cover object-center"
                  />
                </div>

                <div className="rounded-2xl bg-[#FAF9F5] border border-[#EAE7DD] p-4 flex items-center justify-between gap-3 text-slate-900">
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#24496D]">
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                      <span>{isHi ? 'आधार-सत्यापित मददगार' : 'Aadhaar-Verified Helpers'}</span>
                    </div>
                    <p className="text-sm font-black text-[#0B2545] mt-1 leading-tight">
                      {isHi ? '₹119 से सेवाएं • ₹29+ बुकिंग शुल्क' : 'Services from ₹119 • ₹29+ booking fee'}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-600 mt-0.5 truncate">
                      {isHi ? '0% कमीशन • तय रेट-कार्ड' : '0% helper commission • Fixed rate-card'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFilter('cleaner');
                      if (setSelectedCategory) setSelectedCategory('cleaner');
                      setView('category');
                    }}
                    className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-[#E59A2B] hover:bg-[#EDA942] text-[#0B2545] px-4 py-2.5 min-h-[44px] text-xs font-extrabold shadow-soft transition-all active:scale-95 cursor-pointer whitespace-nowrap"
                  >
                    <span>{isHi ? 'बुक करें →' : 'Book Now →'}</span>
                  </button>
                </div>
              </div>
            </div>

          </div>{/* end grid */}
        </div>
      </section>

      <div className="flex flex-col">
        {/* ════════════════ SINGLE LAUNCH OFFER CARD (MADADDO, DESKTOP >= 768px ONLY) ════════════════ */}
        <section className="hidden md:block order-1 mx-auto max-w-6xl px-4 mt-5 w-full min-w-0">
          {/* Desktop Launch Offer Card (>= 768px) */}
          <div className="flex rounded-2xl bg-white border border-brand-200/90 shadow-xs p-5 flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-accent-50 text-accent-700 border border-accent-200/80">
                <Tag className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-accent-50 border border-accent-200 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-accent-700">
                  <Sparkles className="h-3 w-3 shrink-0" />
                  <span>{isHi ? 'लॉन्च ऑफ़र' : 'Launch Offer'}</span>
                </div>
                <h2 className="font-display text-base font-extrabold text-slate-950 mt-1 leading-snug">
                  {isHi
                    ? 'पहली बुकिंग पर ₹0 बुकिंग शुल्क — कोड MADADDO'
                    : '₹0 Booking Fee on Your First Booking'}
                </h2>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                  {isHi
                    ? 'चेकआउट के समय प्रोमो कोड MADADDO लागू करें (प्रति अकाउंट एक बार)।'
                    : 'Apply promo code MADADDO at checkout to waive the booking fee on your first booking (once per account).'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <span className="rounded-xl bg-slate-100 border border-slate-200 px-3 py-2 font-mono text-xs font-black tracking-wider text-slate-800 select-all">
                MADADDO
              </span>
              <button
                type="button"
                onClick={handleApplyLaunchPromo}
                className="btn-primary px-4 py-2.5 min-h-[44px] text-xs font-bold rounded-xl shadow-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer active:scale-95 transition-transform"
              >
                <span>{isHi ? 'MADADDO लागू करें' : 'Apply MADADDO'}</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
              </button>
            </div>
          </div>
        </section>

        {/* ════════════════ TRUST STATS STRIP ════════════════ */}
        <section className="order-3 md:order-2 mx-auto max-w-6xl px-3.5 md:px-4 mt-4 md:mt-5 w-full min-w-0">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
            {trustStats.map((s) => {
              const Icon = s.icon;
              return (
                <div
                  key={s.title}
                  className="rounded-2xl bg-white border border-slate-200/90 shadow-xs p-3.5 sm:p-4 flex items-center gap-3 text-left transition-shadow hover:shadow-sm"
                >
                  <div className={`h-10 w-10 rounded-xl grid place-items-center shrink-0 ${s.bg}`}>
                    <Icon className={`h-5 w-5 ${s.color}`} />
                  </div>
                  <div className="min-w-0">
                    <span className="font-display font-extrabold text-xs sm:text-sm text-slate-900 leading-snug block">
                      {s.title}
                    </span>
                    <span className="text-[11px] font-medium text-slate-600 mt-0.5 leading-snug block">
                      {s.subtitle}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* ════════════════ UNIFORM SERVICES CATALOG GRID ════════════════ */}
        {(() => {
          const visibleServices = SERVICES.filter(
            (s) => (catalogConfig.statuses[s.id] || 'coming_soon') !== 'hidden'
          )
            .map((s) => ({
              ...s,
              startingPrice: Number(catalogConfig.prices[s.id] ?? s.startingPrice),
              isLive: dynamicLiveCategoryIds.has(s.id),
            }))
            .sort((a, b) => {
              if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
              if (a.id === 'cleaner') return -1;
              if (b.id === 'cleaner') return 1;
              return 0;
            });

          return (
            <section id="services" className="order-2 md:order-3 mx-auto max-w-6xl px-3.5 md:px-4 mt-3.5 md:mt-6 w-full min-w-0">
              <div id="results" className="scroll-mt-20" />

              {filter !== 'all' && (
                <div className="flex md:hidden justify-end mb-2">
                  <button
                    type="button"
                    onClick={() => setFilter('all')}
                    className="text-xs font-bold text-rose-600 hover:text-rose-700 inline-flex items-center gap-0.5 cursor-pointer"
                  >
                    Clear filter
                  </button>
                </div>
              )}

              <div className="hidden md:flex flex-wrap items-end justify-between gap-2 mb-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-teal-700">
                    <span className={`h-2 w-2 rounded-full ${areaAvailability.isAvailable ? 'bg-teal-600 animate-pulse' : 'bg-accent-500'}`} />
                    {isHi ? `सेवाएं • ${cleanLocation}` : `Home Services • ${cleanLocation}`}
                  </span>
                  <h2 className="mt-0.5 font-display text-2xl font-extrabold text-brand-700 leading-tight">
                    {isHi ? 'अपनी ज़रूरत की सेवा चुनें' : 'Choose a Service Category'}
                  </h2>
                  <p className="hidden md:block text-xs text-slate-600 mt-0.5">
                    {checkingArea
                      ? isHi
                        ? `${cleanLocation} में उपलब्ध मददगार जांच रहे हैं...`
                        : `Checking verified helper availability in ${cleanLocation}...`
                      : areaAvailability.isAvailable
                      ? isHi
                        ? `${cleanLocation} में लाइव सेवाएं बुक करें या आगामी सेवाओं के लिए लॉन्च अलर्ट पाएं।`
                        : `Book active services in ${cleanLocation} or tap Coming Soon categories for launch alerts.`
                      : isHi
                      ? `${cleanLocation} में जल्द सेवा शुरू हो रही है — किसी भी सेवा पर टैप करके लॉन्च अलर्ट पाएं।`
                      : `Onboarding verified helpers in ${cleanLocation} — tap any category below to join the waitlist.`}
                  </p>
                </div>
                {filter !== 'all' && (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setFilter('all')}
                      className="text-xs font-bold text-rose-600 hover:text-rose-700 inline-flex items-center gap-0.5 shrink-0 cursor-pointer"
                    >
                      Clear filter
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 md:grid-cols-4 gap-2 md:gap-3 w-full">
                {visibleServices.map((s) => {
                  const Icon = s.icon;
                  const isActive = filter === s.id || selectedCategory === s.id;

                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => openCategoryOrWaitlist(s.id)}
                      className={`group h-full p-1.5 md:p-3.5 text-center md:text-left flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.98] w-full rounded-xl md:rounded-2xl border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 ${
                        s.isLive
                          ? isActive
                            ? 'border-teal-600 ring-2 ring-teal-200 bg-teal-50/70 shadow-card'
                            : 'border-teal-300/90 bg-white ring-1 ring-teal-500/15 hover:border-teal-500 hover:bg-teal-50/25 shadow-xs hover:shadow-card'
                          : isActive
                          ? 'border-accent-500 ring-2 ring-accent-200 bg-accent-50/70 shadow-card'
                          : 'border-[#E6E3DA] bg-white hover:border-accent-300 hover:bg-accent-50/30 shadow-2xs hover:shadow-sm'
                      }`}
                    >
                      {/* Mobile Compact 3-Column Tile (< 768px) */}
                      <div className="flex md:hidden flex-col items-center justify-center h-full w-full text-center py-0.5 bg-transparent">
                        {s.iconImage ? (
                          <div className="grid h-12 w-12 place-items-center p-0.5 shrink-0 bg-transparent">
                            <img
                              src={s.iconImage}
                              alt={s.title}
                              width={181}
                              height={194}
                              loading="lazy"
                              decoding="async"
                              className="h-full w-full object-contain mix-blend-multiply icon-3d-blend bg-transparent group-hover:scale-105 transition-transform"
                            />
                          </div>
                        ) : (
                          <div className={`grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br ${s.accent} text-white shadow-soft p-2 shrink-0`}>
                            <Icon className="h-4 w-4" />
                          </div>
                        )}
                        <h3 className="mt-1 font-display text-[10.5px] font-extrabold text-brand-700 leading-tight line-clamp-2">
                          {s.title}
                        </h3>
                      </div>

                      {/* Desktop Compact Detailed Card (>= 768px) */}
                      <div className="hidden md:flex flex-col justify-between h-full w-full text-left bg-transparent">
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            {s.iconImage ? (
                              <div className="grid h-12 w-12 place-items-center p-0.5 shrink-0 bg-transparent">
                                <img
                                  src={s.iconImage}
                                  alt={s.title}
                                  width={181}
                                  height={194}
                                  loading="lazy"
                                  decoding="async"
                                  className="h-full w-full object-contain mix-blend-multiply icon-3d-blend bg-transparent group-hover:scale-105 transition-transform"
                                />
                              </div>
                            ) : (
                              <div className={`grid h-12 w-12 place-items-center rounded-xl bg-gradient-to-br ${s.accent} text-white shadow-soft p-2.5 shrink-0`}>
                                <Icon className="h-5 w-5" />
                              </div>
                            )}
                            {s.isLive ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-teal-600 text-white text-[10px] px-2 py-0.5 font-extrabold uppercase tracking-wide whitespace-nowrap">
                                <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                                {isHi ? 'लाइव' : 'Live now'}
                              </span>
                            ) : (
                              <span className="badge bg-accent-100 text-accent-800 border border-accent-200 text-[10px] px-2 font-bold uppercase tracking-wide whitespace-nowrap">
                                {isHi ? 'जल्द आ रहा है' : 'Coming soon'}
                              </span>
                            )}
                          </div>

                          <h3
                            className={`mt-2 font-display text-sm font-extrabold text-brand-700 leading-snug break-words transition-colors ${
                              s.isLive ? 'group-hover:text-teal-700' : 'group-hover:text-accent-700'
                            }`}
                          >
                            {s.title}
                          </h3>
                          <p className="mt-0.5 text-[11px] text-slate-600 line-clamp-2 min-h-[2rem] leading-snug">
                            {s.description}
                          </p>
                        </div>

                        <div className="mt-2.5 pt-2 border-t border-[#EFECE3] flex items-center justify-between gap-2">
                          {s.isLive ? (
                            <>
                              <div>
                                <span className="text-[10px] uppercase font-bold text-slate-600 block">
                                  {s.id === 'cleaner'
                                    ? isHi
                                      ? 'रेट-कार्ड टास्क'
                                      : 'Rate-card tasks'
                                    : isHi
                                    ? 'शुरुआती दर'
                                    : 'From'}
                                </span>
                                <span className="font-extrabold text-brand-700 text-xs">
                                  {s.id === 'cleaner' ? '₹119–₹299' : `₹${s.startingPrice}`}
                                </span>
                              </div>
                              <span className="text-xs font-extrabold text-teal-700 group-hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                                {isHi ? 'बुक करें →' : 'Book Now →'}
                              </span>
                            </>
                          ) : (
                            <>
                              <div>
                                <span className="text-[10px] uppercase font-bold text-slate-500 block">
                                  {isHi ? 'आगामी सेवा' : 'Launching soon'}
                                </span>
                                <span className="font-bold text-slate-700 text-xs">
                                  {isHi ? `₹${s.startingPrice} से` : `From ₹${s.startingPrice}`}
                                </span>
                              </div>
                              <span className="text-xs font-bold text-accent-700 group-hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                                <Bell className="h-3.5 w-3.5 shrink-0" />
                                <span>{isHi ? 'सूचित करें' : 'Notify Me'}</span>
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}

                {/* Optional Waitlist Card to balance desktop 4-col (or mobile 3-col if unaligned) */}
                {(visibleServices.length % 4 !== 0 || visibleServices.length % 3 !== 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      setNotifyTargetService(null);
                      setNotifyModalOpen(true);
                    }}
                    className={`group p-1.5 md:p-3.5 text-center md:text-left ${
                      visibleServices.length % 3 !== 0 ? 'flex' : 'hidden'
                    } ${
                      visibleServices.length % 4 !== 0 ? 'md:flex' : 'md:hidden'
                    } flex-col justify-between transition-all duration-200 active:scale-[0.97] w-full rounded-xl md:rounded-2xl border-2 border-dashed border-brand-200 bg-brand-50/30 hover:border-brand-400 hover:bg-brand-50/60 cursor-pointer`}
                  >
                    {/* Mobile Compact Waitlist Tile (< 768px) */}
                    <div className="flex md:hidden flex-col items-center justify-center h-full w-full text-center py-0.5">
                      <div className="grid h-11 w-11 place-items-center rounded-xl bg-brand-600 text-white shadow-soft p-2 shrink-0">
                        <Bell className="h-5 w-5" />
                      </div>
                      <h3 className="mt-1 font-display text-[10.5px] font-extrabold text-slate-900 leading-tight line-clamp-2">
                        {isHi ? 'अन्य सेवा' : 'Other Service'}
                      </h3>
                    </div>

                    {/* Desktop Compact Waitlist Card (>= 768px) */}
                    <div className="hidden md:flex flex-col justify-between h-full w-full text-left">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="grid h-12 w-12 place-items-center rounded-xl bg-brand-600 text-white shadow-soft p-2.5 shrink-0">
                            <Bell className="h-5 w-5" />
                          </div>
                          <span className="badge bg-brand-100 text-brand-800 border border-brand-200 text-[10px] px-2 font-bold whitespace-nowrap">
                            Waitlist
                          </span>
                        </div>
                        <h3 className="mt-2 font-display text-sm font-extrabold text-slate-900 group-hover:text-brand-800 leading-snug break-words">
                          {isHi ? 'कोई अन्य सेवा चाहिए?' : 'Need Another Home Service?'}
                        </h3>
                        <p className="mt-0.5 text-[11px] text-slate-600 leading-snug">
                          {isHi
                            ? `${cleanLocation} में अपनी ज़रूरत बताएं — हम प्राथमिकता से नई सेवाएं शुरू करेंगे।`
                            : `Tell us which category you want next in ${cleanLocation}.`}
                        </p>
                      </div>
                      <div className="mt-2.5 pt-2 border-t border-brand-100 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-700">
                          {isHi ? 'शहर प्राथमिकता सूची' : `${cleanLocation} waitlist`}
                        </span>
                        <span className="text-xs font-bold text-brand-700 group-hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                          Request Now →
                        </span>
                      </div>
                    </div>
                  </button>
                )}
              </div>
            </section>
          );
        })()}
      </div>

      {/* ════════════════ COMING SOON LOCATION BANNER (WHEN NO ACTIVE HELPERS IN SELECTED AREA) ════════════════ */}
      {!areaAvailability.isAvailable && (
        <section className="mx-auto max-w-6xl px-4 mt-7 w-full min-w-0">
          <div className="rounded-3xl border border-accent-300 bg-gradient-to-r from-accent-50 via-[#FAF8F2] to-teal-50/60 p-5 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-5 shadow-xs">
            <div className="flex items-start gap-4">
              <div className="grid h-12 w-12 sm:h-14 sm:w-14 shrink-0 place-items-center rounded-2xl bg-accent-400 text-brand-950 shadow-soft">
                <Sparkles className="h-6 w-6" />
              </div>
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-accent-100 border border-accent-200 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-accent-800 mb-1">
                  <span>Coming Soon in {cleanLocation}</span>
                </div>
                <h2 className="font-display font-black text-brand-700 text-base sm:text-xl">
                  {isHi
                    ? `${cleanLocation} में मददमित्र सेवा जल्द शुरू हो रही है!`
                    : `MadadMitra is Launching Soon in ${cleanLocation}!`}
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-slate-700 leading-relaxed max-w-2xl">
                  {isHi
                    ? `हम ${cleanLocation} में आधार-सत्यापित स्थानीय साथियों को जोड़ रहे हैं। नीचे 'Notify Me' दबाएं ताकि सेवा शुरू होते ही आपको सूचना मिल सके।`
                    : `We are onboarding Aadhaar-verified helpers in ${cleanLocation}. Request your area below to get notified at launch!`}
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
                className="btn-primary py-3 px-5 min-h-[44px] text-xs sm:text-sm font-black rounded-xl shadow-soft flex items-center gap-2 shrink-0 active:scale-95"
              >
                <Bell className="h-4 w-4" />
                <span>{isHi ? 'लॉन्च पर मुझे सूचित करें' : 'Notify Me When Live'}</span>
              </button>
              <button
                type="button"
                onClick={() => openAuthModal('worker', 'signup')}
                className="btn bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 py-3 px-4 min-h-[44px] text-xs font-bold rounded-xl shadow-xs shrink-0"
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
            <ShieldCheck className="h-3.5 w-3.5" /> {isHi ? 'मदद मित्र गारंटी' : 'The MadadMitra Promise'}
          </span>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900">
            {isHi ? 'हर बुकिंग में स्पष्ट और ईमानदार भरोसा' : 'Honest, Transparent Home Services'}
          </h2>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { icon: BadgeCheck, color: 'text-teal-700', bg: 'bg-teal-50 border border-teal-200/70', title: isHi ? 'सहमति-आधारित KYC' : 'Consent-Based KYC', desc: isHi ? 'हर मददगार ऑनलाइन आने से पहले आधार सत्यापित होता है' : 'Every helper is Aadhaar-verified before onboarding' },
            { icon: CheckCircle2, color: 'text-brand-700',  bg: 'bg-brand-50 border border-brand-200/70',   title: isHi ? 'काम के बाद भुगतान' : 'Pay Helper After Work', desc: isHi ? 'काम पूरा होने पर सीधे नकद या मददगार के UPI से भुगतान करें' : 'Confirm online; settle service charges directly via Cash or UPI' },
            { icon: ShieldCheck, color: 'text-teal-700', bg: 'bg-teal-50 border border-teal-200/70', title: isHi ? '48-घंटे री-वर्क गारंटी' : '48-Hour Re-work Support', desc: isHi ? '48 घंटे के भीतर समस्या पर बिना अतिरिक्त शुल्क री-वर्क सहायता' : 'Re-work coordination if an issue recurs within 48 hrs' },
            { icon: Lock,        color: 'text-accent-700', bg: 'bg-accent-50 border border-accent-200/70', title: isHi ? 'OTP और संपर्क सुरक्षा' : 'OTP & Privacy Protection', desc: isHi ? 'मददगार के स्वीकार करने तक नंबर सुरक्षित और स्टार्ट/एंड OTP' : 'Masked phone until acceptance plus Start & End visit OTPs' },
          ].map((g) => {
            const Icon = g.icon;
            return (
              <div key={g.title} className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5 shadow-xs hover:shadow-md transition-shadow">
                <div className={`${g.bg} h-10 w-10 rounded-xl grid place-items-center mb-3`}>
                  <Icon className={`h-5 w-5 ${g.color}`} />
                </div>
                <h3 className="font-bold text-slate-900 text-xs sm:text-sm leading-snug">{g.title}</h3>
                <p className="mt-1 text-[10px] sm:text-[11px] text-slate-600 leading-relaxed">{g.desc}</p>
                {g.icon === BadgeCheck && (
                  <div className="mt-2">
                    <AadhaarVerifyExplainer isHi={isHi} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* ════════════════ HOW IT WORKS (3 VISUAL STEPS) ════════════════ */}
      <section className="mx-auto max-w-6xl px-4 mt-8 w-full min-w-0">
        <div className="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-8 shadow-sm">
          <div className="text-center max-w-2xl mx-auto mb-6">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0B2545]/5 border border-[#0B2545]/15 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-[#0B2545] mb-2">
              <Sparkles className="h-3 w-3 text-[#E59A2B]" />
              {isHi ? 'आसान 3 चरण' : 'Simple 3-Step Booking'}
            </span>
            <h2 className="font-display text-xl sm:text-2xl font-black text-[#0B2545]">
              {isHi ? 'मदद मित्र कैसे काम करता है' : 'How It Works'}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              {
                step: '01',
                icon: MapPin,
                pillBg: 'bg-[#0B2545] text-white',
                iconWrap: 'bg-[#0B2545]/10 text-[#0B2545]',
                topAccent: 'border-t-[#0B2545]',
                title: isHi ? 'सेवा, शहर/कॉलोनी व लैंडमार्क चुनें' : 'Choose service, locality & landmark',
                desc: isHi
                  ? 'ज़रूरी काम चुनें, अपना शहर या कॉलोनी चुनें और पास का लैंडमार्क दर्ज करें ताकि नज़दीकी मददगार दूरी देख सकें।'
                  : 'Pick your task from the fixed rate card, choose your city or locality, and add a landmark so nearby helpers see distance.',
              },
              {
                step: '02',
                icon: Wallet,
                pillBg: 'bg-[#E59A2B] text-[#0B2545]',
                iconWrap: 'bg-[#E59A2B]/15 text-[#9E530C]',
                topAccent: 'border-t-[#E59A2B]',
                title: isHi ? 'स्लॉट कन्फर्म करें; काम के बाद भुगतान' : 'Confirm slot online; pay helper after work',
                desc: isHi
                  ? 'विज़िट पक्की करने के लिए छोटा टियर बुकिंग शुल्क (MADADDO से पहली बुकिंग पर ₹0) ऑनलाइन दें; काम पूरा होने पर सेवा शुल्क सीधे मददगार को दें।'
                  : 'Pay a small tiered booking fee online (from ₹29, or ₹0 with MADADDO) to lock your visit; pay 100% of the service charge directly to your helper after completion.',
              },
              {
                step: '03',
                icon: KeyRound,
                pillBg: 'bg-[#2C6E7F] text-white',
                iconWrap: 'bg-[#2C6E7F]/12 text-[#2C6E7F]',
                topAccent: 'border-t-[#2C6E7F]',
                title: isHi ? 'मददगार स्वीकार करता है और विवरण अनलॉक होते हैं' : 'Helper accepts & details unlock',
                desc: isHi
                  ? 'आधार-सत्यापित मददगार के स्वीकार करते ही फोन नंबर, लैंडमार्क व स्टार्ट/एंड OTP अनलॉक हो जाते हैं।'
                  : 'Once an Aadhaar-verified local helper accepts, verified phone/address details and Start/End OTP security codes unlock cleanly.',
              },
            ].map((item) => {
              const StepIcon = item.icon;
              return (
                <div
                  key={item.step}
                  className={`rounded-2xl border border-slate-200/80 border-t-[3px] ${item.topAccent} bg-slate-50/50 hover:bg-white hover:shadow-xs transition-all p-4 sm:p-5 flex flex-col gap-3`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className={`grid h-10 w-10 place-items-center rounded-xl ${item.iconWrap}`}>
                      <StepIcon className="h-5 w-5" />
                    </div>
                    <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black tracking-wider ${item.pillBg}`}>
                      STEP {item.step}
                    </span>
                  </div>
                  <div>
                    <h3 className="font-display font-extrabold text-[#0B2545] text-sm leading-snug">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                      {item.desc}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ════════════════ HOW MADADMITRA WORKS DIFFERENTLY ════════════════ */}
      <UrbanCompanyComparison />

      {/* ════════════════ ACTIVE & EXPANDING NEIGHBOURHOODS BANNER ════════════════ */}
      <section className="mx-auto max-w-6xl px-4 mt-4 w-full min-w-0">
        <div className="rounded-3xl border border-[#E5E1D6] bg-gradient-to-br from-white via-[#FAF8F2] to-accent-50/50 p-5 sm:p-8 shadow-sm">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 border border-brand-200 text-brand-700 font-extrabold text-[10px] uppercase tracking-wider px-3 py-1">
                <MapPin className="h-3 w-3 text-accent-600" />
                {isHi
                  ? `सक्रिय और विस्तारशील क्षेत्र • ${cleanLocation}`
                  : `Active & Expanding Across Cities • ${cleanLocation}`}
              </span>
              <h2 className="font-display text-xl sm:text-2xl font-black text-brand-700 mt-2.5 leading-snug">
                {isHi
                  ? 'आपके शहर और कॉलोनी में भरोसेमंद घरेलू सेवाएं'
                  : 'Trusted Home Services in Your Neighbourhood'}
              </h2>
              <p className="mt-2 text-xs sm:text-sm text-slate-600 leading-relaxed">
                {areaAvailability.isAvailable
                  ? isHi
                    ? `${cleanLocation} में आधार-सत्यापित मददगार पारदर्शी दरों पर उपलब्ध हैं। ऊपर हेडर से किसी भी शहर या कॉलोनी की उपलब्धता देखें और बुकिंग के बाद अपनी समीक्षा साझा करें।`
                    : `Verified helpers are active in ${cleanLocation} with fixed rate cards and direct helper payouts. Change your city or locality anytime from the top header location selector.`
                  : isHi
                  ? `${cleanLocation} में मददगार ऑनबोर्ड किए जा रहे हैं। लॉन्च अलर्ट पाने के लिए Notify Me दबाएं या ऊपर हेडर से किसी अन्य सक्रिय क्षेत्र को चुनें।`
                  : `Helpers are currently onboarding in ${cleanLocation}. Tap Notify Me to get alerted when services go live here, or switch areas from the top header location selector.`}
              </p>
              <div className="mt-3.5 flex flex-wrap gap-2 text-[11px] font-semibold text-slate-700">
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200/90 px-3 py-1.5 shadow-2xs">
                  <BadgeCheck className="h-3.5 w-3.5 text-[#2C6E7F] shrink-0" />
                  <span>Aadhaar-Verified Helpers</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200/90 px-3 py-1.5 shadow-2xs">
                  <Tag className="h-3.5 w-3.5 text-[#0B2545] shrink-0" />
                  <span>Upfront Fixed Rate Cards</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200/90 px-3 py-1.5 shadow-2xs">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#E59A2B] shrink-0" />
                  <span>48-Hour Re-work Support</span>
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row md:flex-col gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (areaAvailability.isAvailable) {
                    const el = document.getElementById('services');
                    if (el) el.scrollIntoView({ behavior: 'smooth' });
                  } else {
                    setNotifyTargetService(null);
                    setNotifyModalOpen(true);
                  }
                }}
                className="btn-primary py-3 px-5 min-h-[44px] text-xs sm:text-sm font-bold rounded-xl shadow-soft inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <span>
                  {areaAvailability.isAvailable
                    ? isHi
                      ? `${cleanLocation} में सेवाएं देखें`
                      : `Explore Services in ${cleanLocation}`
                    : isHi
                    ? `${cleanLocation} के लिए सूचित करें`
                    : `Notify Me in ${cleanLocation}`}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setView('bookings')}
                className="btn bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 py-2.5 px-4 min-h-[44px] text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Star className="h-3.5 w-3.5 text-amber-500" />
                <span>{isHi ? 'बुकिंग के बाद समीक्षा दें' : 'Rate After Your Booking'}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ════════════════ JOIN AS A PARTNER (MULTI-CITY HELPERS CTA) ════════════════ */}
      <section className="mx-auto max-w-6xl px-4 mt-8 w-full min-w-0">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0B2545] via-[#133858] to-[#1D566B] p-6 sm:p-9 text-white shadow-elevated border border-brand-900/40">
          <div className="absolute -right-12 -top-12 h-48 w-48 rounded-full bg-[#E59A2B]/15 blur-3xl pointer-events-none" />
          <div className="absolute -left-12 -bottom-12 h-48 w-48 rounded-full bg-[#2C6E7F]/25 blur-3xl pointer-events-none" />

          <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E59A2B]/20 border border-[#E59A2B]/40 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-[#FFD18A]">
                <Briefcase className="h-3.5 w-3.5" />
                {isHi ? 'पार्टनर प्रोग्राम' : 'Partner Program'}
              </span>
              <h2 className="font-display text-xl sm:text-3xl font-black text-white mt-3 leading-tight">
                {isHi
                  ? 'मेड, क्लीनर और होम हेल्पर्स — 100% कमाई खुद रखें'
                  : 'Maids, Cleaners & Home Helpers — Keep 100% of Your Earnings'}
              </h2>
              <p className="mt-2 text-xs sm:text-sm text-slate-100 leading-relaxed">
                {isHi
                  ? 'मददमित्र पर कोई कमीशन कटौती नहीं है। किसी भी शहर या कॉलोनी से जुड़ें और अपने मोबाइल पर सीधे परिवारों से स्थानीय काम पाएं।'
                  : 'Register from any city or locality with zero commission cuts and get verified household jobs directly to your phone.'}
              </p>
              <div className="mt-4 flex flex-wrap gap-2 text-[11px] font-bold text-slate-100">
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 border border-white/15 px-3 py-1.5">
                  <IndianRupee className="h-3.5 w-3.5 text-[#E59A2B] shrink-0" />
                  <span>0% Labor Commission</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 border border-white/15 px-3 py-1.5">
                  <Wallet className="h-3.5 w-3.5 text-teal-300 shrink-0" />
                  <span>Direct Cash / UPI Payout</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 border border-white/15 px-3 py-1.5">
                  <MapPin className="h-3.5 w-3.5 text-[#FFD18A] shrink-0" />
                  <span>Any City &amp; Locality Onboarding</span>
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-3 shrink-0 lg:min-w-[250px]">
              <div className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 px-4 py-3 flex items-center gap-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#E59A2B] text-[#0B2545] font-display font-black text-sm shadow-xs">
                  100%
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-white leading-tight">
                    {isHi ? 'सीधे मददगार को भुगतान' : 'Direct Helper Take-Home'}
                  </div>
                  <div className="text-[11px] text-slate-200 mt-0.5">
                    {isHi ? 'कोई मध्यस्थ कमीशन नहीं' : 'Zero platform commission cut'}
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row lg:flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => setView('partner-join')}
                  className="btn bg-accent-400 hover:bg-accent-300 text-brand-950 font-black py-3.5 px-6 min-h-[44px] text-xs sm:text-sm rounded-2xl shadow-lg inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer active:scale-95 transition-transform"
                >
                  <Briefcase className="h-4 w-4 shrink-0" />
                  <span>{isHi ? 'पार्टनर के रूप में जुड़ें →' : 'Join as a Partner →'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => openAuthModal('worker', 'signup')}
                  className="btn bg-white/10 hover:bg-white/20 text-white border border-white/20 font-bold py-3 px-5 min-h-[44px] text-xs rounded-2xl inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <span>{isHi ? 'त्वरित मोबाइल पंजीकरण' : 'Quick Partner Sign Up'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ════════════════ SHORT FAQ ACCORDION ════════════════ */}
      <section className="mx-auto max-w-6xl px-4 mt-8 w-full min-w-0">
        <div className="rounded-3xl border border-slate-200/90 bg-white p-5 sm:p-8 shadow-sm">
          <div className="text-center max-w-xl mx-auto mb-6">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 border border-slate-200 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-slate-700 mb-2">
              <HelpCircle className="h-3.5 w-3.5 text-brand-600" />
              {isHi ? 'अक्सर पूछे जाने वाले प्रश्न' : 'Quick Answers'}
            </span>
            <h2 className="font-display text-xl sm:text-2xl font-black text-slate-900">
              {isHi ? 'ग्राहकों के मुख्य सवाल (FAQ)' : 'Frequently Asked Questions'}
            </h2>
          </div>

          <div className="max-w-3xl mx-auto divide-y divide-slate-200 border border-slate-200 rounded-2xl overflow-hidden bg-white">
            {[
              {
                q: isHi ? 'मदद मित्र किन शहरों और क्षेत्रों में उपलब्ध है?' : 'Which cities and areas does MadadMitra cover?',
                a: isHi
                  ? `मदद मित्र शहर-दर-शहर विस्तार कर रहा है। अभी देवरिया (राघव नगर, सिविल लाइंस, भटवलिया, कसया रोड, सुभाष चौक, स्टेशन रोड व आसपास की कॉलोनियों) में सेवाएं सक्रिय हैं, जबकि अन्य शहरों और क्षेत्रों में वेटलिस्ट से जुड़कर लॉन्च अलर्ट पाया जा सकता है। आपका वर्तमान क्षेत्र: ${cleanLocation}।`
                  : `MadadMitra launches city by city, starting with active neighbourhoods in Deoria (Raghav Nagar, Civil Lines, Bhatwaliya, Kasia Road, Subhash Chowk, Station Road, Deoria Khas) and expanding to Gorakhpur, Lucknow, Varanasi, and other searched cities. Select your area above to check live availability or join the waitlist for ${cleanLocation}.`,
              },
              {
                q: isHi ? '0% हेल्पर कमीशन और सीधा भुगतान कैसे काम करता है?' : 'How do 0% helper commission and direct payments work?',
                a: isHi
                  ? 'बुकिंग के समय आप केवल ₹29–₹199 का टियर बुकिंग शुल्क (या MADADDO कोड से ₹0) ऑनलाइन देते हैं। काम पूरा होने के बाद सेवा शुल्क का 100% पैसा सीधे मददगार को नकद या UPI से मिलता है — मदद मित्र कोई कमीशन नहीं काटता।'
                  : 'You pay only the tiered ₹29–₹199 booking fee online (or ₹0 with MADADDO on your first booking). After service completion, you pay 100% of the service charge directly to your helper via Cash or helper UPI — MadadMitra takes 0% commission.',
              },
              {
                q: isHi ? '48-घंटे की री-वर्क गारंटी क्या है?' : 'How does 48-hour re-work coordination work?',
                a: isHi
                  ? 'यदि काम पूरा होने के 48 घंटों के भीतर उसी काम से जुड़ी कोई कमी रह जाती है या समस्या दोबारा आती है, तो My Bookings या सपोर्ट हेल्प डेस्क पर बताएं — हम बिना अतिरिक्त बुकिंग शुल्क के री-वर्क समन्वय कराएंगे।'
                  : 'If an issue from the completed service recurs or was missed within 48 hours, report it via My Bookings or our Support Help Desk. We coordinate with your helper to resolve the job at no extra booking fee.',
              },
              {
                q: isHi ? 'बुकिंग रद्द करने और रिफंड का नियम क्या है?' : 'What is the cancellation and refund policy?',
                a: isHi
                  ? 'यदि आपके चुने हुए क्षेत्र में कोई मददगार असाइन नहीं हो पाता या असाइन किया गया मददगार समय पर नहीं पहुंचता, तो आप ₹29–₹199 बुकिंग शुल्क का पूरा रिफंड या निःशुल्क री-शेड्यूल ले सकते हैं। मददगार के घर पहुंचने और OTP से काम शुरू होने के बाद बुकिंग शुल्क रिफंड नहीं होता।'
                  : 'If no verified helper can be assigned in your selected area or the assigned helper fails to arrive, you may request a full refund of the paid booking fee or free rescheduling via Support. Once the helper arrives and starts work with OTP verification, the booking fee is non-refundable.',
              },
            ].map((faq, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div
                  key={faq.q}
                  className={`transition-colors ${isOpen ? 'bg-[#2C6E7F]/[0.03] border-l-2 border-l-[#2C6E7F]' : 'bg-white'}`}
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="w-full px-4 sm:px-6 py-4 min-h-[48px] text-left flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <span
                        className={`grid h-6 w-6 shrink-0 place-items-center rounded-lg text-[10px] font-black transition-colors ${
                          isOpen ? 'bg-[#2C6E7F] text-white' : 'bg-[#0B2545]/8 text-[#0B2545]'
                        }`}
                      >
                        0{idx + 1}
                      </span>
                      <span className="font-display font-bold text-[#0B2545] text-xs sm:text-sm leading-snug">
                        {faq.q}
                      </span>
                    </span>
                    {isOpen ? (
                      <ChevronUp className="h-4 w-4 text-[#2C6E7F] shrink-0" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-slate-600 shrink-0" />
                    )}
                  </button>
                  {isOpen && (
                    <div className="px-4 sm:px-6 pb-4 pl-[3.25rem] sm:pl-[3.75rem] text-xs sm:text-sm text-slate-600 leading-relaxed">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ════════════════ SOS MODAL ════════════════ */}
      {showSosModal && (
        <Suspense fallback={null}>
          <SOSBookingModal
            open={showSosModal}
            onClose={() => setShowSosModal(false)}
          />
        </Suspense>
      )}

      {/* ════════════════ NOTIFY DEMAND MODAL (COMING SOON GATE) ════════════════ */}
      {notifyModalOpen && (
        <Suspense fallback={null}>
          <NotifyDemandModal
            open={notifyModalOpen}
            onClose={() => setNotifyModalOpen(false)}
            area={cleanLocation}
            city={areaAvailability.checkedCity}
            serviceCategory={notifyTargetService}
          />
        </Suspense>
      )}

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
