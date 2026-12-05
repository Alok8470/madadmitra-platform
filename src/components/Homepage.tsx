import { useMemo, useState, useRef, useEffect, useCallback, lazy, Suspense } from 'react';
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
  ChevronDown,
  ChevronUp,
  ChefHat,
  Sparkles,
  Wrench,
  Users,
  UserPlus,
  Hammer,
  Paintbrush,
  MapPin,
  ArrowRight,
  Tag,
  Bell,
  HelpCircle,
  Briefcase,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLanguage } from '../context/LanguageContext';
import { SERVICES, SERVICE_LABELS, DEORIA_AREAS, COMING_SOON_CITIES, type ServiceId } from '../data/mockData';
import { checkAreaAvailability, isDeoriaLocation, parseAreaAndCity } from '../services/availabilityService';
import { setPendingPromoCode } from '../services/pricingService';
import { updateUserProfileLocation } from '../services/authService';
import { getPlatformCatalogConfig, type PlatformCatalogConfig } from '../services/catalogConfigService';
import { toTitleCase } from '../utils/formatters';
import { AadhaarVerifyExplainer } from './AadhaarVerifyExplainer';
import UrbanCompanyComparison from './UrbanCompanyComparison';
import type { AreaAvailabilityResult } from '../types';

const SOSBookingModal = lazy(() => import('./SOSBookingModal'));
const NotifyDemandModal = lazy(() => import('./NotifyDemandModal'));

// ─── Offer Banner Data ────────────────────────────────────────────────────────
const OFFER_BANNERS = [
  {
    id: 'b1',
    bg: 'from-violet-600 via-purple-600 to-indigo-700',
    icon: '🎉',
    label: 'LAUNCH OFFER',
    title: 'First Booking Free Platform Fee',
    subtitle: 'Use code MADADDO — ₹0 Booking Fee on your first booking (once per account)',
    cta: 'Apply MADADDO',
    accent: 'bg-white/20',
    textAccent: 'text-white',
    blob1: 'bg-white/10',
    blob2: 'bg-purple-400/20',
  },
  {
    id: 'b2',
    bg: 'from-emerald-600 via-teal-600 to-cyan-700',
    icon: '✨',
    label: 'LIVE NOW',
    title: 'House Maid & Cleaning from ₹119',
    subtitle: 'Daily sweeping, mopping, utensil wash & kitchen clean • Pay helper after work',
    cta: 'Book Maid Now',
    accent: 'bg-white/20',
    textAccent: 'text-white',
    blob1: 'bg-emerald-400/20',
    blob2: 'bg-white/10',
  },
  {
    id: 'b3',
    bg: 'from-amber-700 via-orange-700 to-rose-700',
    icon: '⚡',
    label: 'PRIORITY',
    title: 'Priority Maid Dispatch',
    subtitle: 'House Maid & Cleaning (+₹30 priority fee) in active areas • More categories launching soon',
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
    subtitle: 'Services starting from ₹119 • Booking fee from ₹29 (₹29–₹199 tiered); pay helper directly.',
    cta: 'Explore Services',
    accent: 'bg-white/20',
    textAccent: 'text-white',
    blob1: 'bg-brand-400/20',
    blob2: 'bg-sky-400/10',
  },
];

export default function Homepage() {
  const { workers, bookings, city, setCity, currentUser, setCurrentUser, setView, catalogMode, openAuthModal, setSelectedCategory, selectedCategory } = useApp();
  const { t: _t, language } = useLanguage();
  const isHi = language === 'hi';
  const [query, setQuery] = useState('');
  const [heroLocOpen, setHeroLocOpen] = useState(false);
  const [heroLocQuery, setHeroLocQuery] = useState('');
  const [filter, setFilter] = useState<ServiceId | 'all'>('all');
  const [showSosModal, setShowSosModal] = useState(false);
  const [bannerIdx, setBannerIdx] = useState(0);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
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

  const handleSelectHeroLocation = async (nextArea: string) => {
    setCity(nextArea);
    setHeroLocOpen(false);
    setHeroLocQuery('');
    if (currentUser) {
      const parsed = parseAreaAndCity(nextArea);
      const updated = await updateUserProfileLocation(currentUser, parsed.city, parsed.area);
      setCurrentUser(updated);
    }
  };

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
        openCategoryOrWaitlist('cook');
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

  // ── Carousel auto-advance & scroll-snap sync ─────────────────────────────
  const scrollTo = useCallback((idx: number) => {
    const next = (idx + OFFER_BANNERS.length) % OFFER_BANNERS.length;
    setBannerIdx(next);
    if (carouselRef.current) {
      carouselRef.current.scrollTo({
        left: next * carouselRef.current.clientWidth,
        behavior: 'smooth',
      });
    }
  }, []);

  useEffect(() => {
    autoRef.current = setInterval(() => {
      setBannerIdx((prev) => {
        const next = (prev + 1) % OFFER_BANNERS.length;
        if (carouselRef.current) {
          carouselRef.current.scrollTo({
            left: next * carouselRef.current.clientWidth,
            behavior: 'smooth',
          });
        }
        return next;
      });
    }, 4500);
    return () => { if (autoRef.current) clearInterval(autoRef.current); };
  }, []);

  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // ── Handle Banner CTA actions ─────────────────────────────────────────────
  const handleBannerAction = (bannerId: string) => {
    switch (bannerId) {
      case 'b1': {
        // Slide 1: Launch offer — save pending MADADDO promo, copy code & scroll to live service
        setPendingPromoCode('MADADDO');
        try {
          if (navigator.clipboard && window.isSecureContext) {
            navigator.clipboard.writeText('MADADDO');
          }
        } catch {
          // fallback
        }
        setToastMsg(isHi ? '🎉 प्रोमो कोड MADADDO लागू हो गया! पहली बुकिंग पर ₹0 बुकिंग शुल्क।' : '🎉 Promo MADADDO saved! Applies ₹0 booking fee at checkout (eligible accounts).');
        setTimeout(() => setToastMsg(null), 4000);
        const servicesEl = document.getElementById('services') || document.getElementById('results');
        if (servicesEl) {
          servicesEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        break;
      }
      case 'b2': {
        // Slide 2: Live House Maid & Cleaning — navigate directly to cleaner rate card
        openCategoryOrWaitlist('cleaner');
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
        value: '₹119+',
        label: isHi ? '₹29+ बुकिंग • ₹119+ सेवाएं' : 'Services from ₹119 • ₹29+ fee',
        color: 'text-brand-700',
        bg: 'bg-brand-50 border border-brand-200/70',
      },
    ];
    return items;
  }, [isHi, showAggregateRating, computedAvgRating]);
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
        { text: 'रसोइया (जल्द आ रहा है)', filterKey: 'cook' },
      ]
    : [
        { text: 'Floor Scrubbing', filterKey: 'cleaner' },
        { text: 'Utensil Wash', filterKey: 'cleaner' },
        { text: 'Kitchen Clean', filterKey: 'cleaner' },
        { text: 'Home Cook (Notify)', filterKey: 'cook' },
      ];

  return (
    <div className="w-full max-w-full overflow-x-hidden bg-slate-50 pb-6">

      {/* ════════════════════════ HERO ════════════════════════ */}
      <section className="relative w-full max-w-full bg-gradient-to-br from-brand-900 via-brand-800 to-indigo-950 text-white hero-clip overflow-hidden" style={{ contain: 'paint' }}>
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
              <p className="mt-2.5 text-sm sm:text-base text-slate-100 leading-relaxed max-w-sm sm:max-w-md font-normal pr-2">
                {isHi
                  ? 'आधार-सत्यापित मददगार — ₹119 से सेवाएं शुरू; बुकिंग शुल्क ₹29 से (₹29–₹199 टियर) और सेवा शुल्क सीधे मददगार को दें।'
                  : 'Verified home helpers in your area — services starting from ₹119; booking fee from ₹29 (₹29–₹199 tiered, pay helper directly).'}
              </p>

              {/* Search Card */}
              <div className="mt-5 sm:mt-7 rounded-2xl bg-white p-2.5 shadow-2xl ring-1 ring-slate-200/60 w-full max-w-lg min-w-0 relative">
                {/* Interactive Location Picker Row */}
                <div className="flex items-center gap-2 px-1 mb-2">
                  <button
                    type="button"
                    onClick={() => setHeroLocOpen((prev) => !prev)}
                    aria-expanded={heroLocOpen}
                    className="inline-flex items-center gap-1.5 min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200/80 px-2.5 py-1.5 text-xs font-bold text-slate-800 transition-colors cursor-pointer min-w-0"
                  >
                    <MapPin className="h-3.5 w-3.5 text-brand-700 shrink-0" />
                    <span className="truncate max-w-[170px] sm:max-w-[230px]">{cleanLocation}</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 text-slate-600 shrink-0 transition-transform ${
                        heroLocOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {areaAvailability.isAvailable ? (
                    <span className="ml-auto text-[11px] font-bold text-emerald-700 flex items-center gap-1 shrink-0">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 inline-block animate-pulse" />
                      {isHi ? 'लाइव सेवा' : 'Live Service'}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setNotifyTargetService(null);
                        setNotifyModalOpen(true);
                      }}
                      className="ml-auto text-[11px] font-bold text-amber-900 bg-amber-100 hover:bg-amber-200 px-3 py-2 min-h-[44px] rounded-lg flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-amber-800" />
                      <span>{isHi ? 'जल्द आ रहा है • सूचित करें' : 'Coming Soon • Notify Me'}</span>
                    </button>
                  )}
                </div>

                {/* Inline Searchable Multi-Location Dropdown inside Hero */}
                {heroLocOpen && (
                  <div className="mb-2.5 rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-2 shadow-inner">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                      <input
                        type="text"
                        value={heroLocQuery}
                        onChange={(e) => setHeroLocQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && heroLocQuery.trim().length >= 2) {
                            e.preventDefault();
                            handleSelectHeroLocation(toTitleCase(heroLocQuery.trim()));
                          }
                        }}
                        placeholder={isHi ? 'अपना शहर या कॉलोनी लिखें...' : 'Search any city, area, or Deoria colony...'}
                        className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-500 outline-none focus:border-brand-600"
                      />
                    </div>
                    <div className="max-h-44 overflow-y-auto space-y-1">
                      {heroLocQuery.trim().length >= 2 &&
                        !DEORIA_AREAS.some((a) => a.toLowerCase() === heroLocQuery.trim().toLowerCase()) && (
                          <button
                            type="button"
                            onClick={() => handleSelectHeroLocation(toTitleCase(heroLocQuery.trim()))}
                            className="w-full flex items-center justify-between rounded-lg bg-brand-600 text-white px-3 py-2 text-xs font-bold cursor-pointer hover:bg-brand-700"
                          >
                            <span>Search &amp; Check &ldquo;{toTitleCase(heroLocQuery.trim())}&rdquo;</span>
                            <span>→</span>
                          </button>
                        )}
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {DEORIA_AREAS.filter(
                          (a) =>
                            !heroLocQuery.trim() ||
                            a.toLowerCase().includes(heroLocQuery.toLowerCase())
                        )
                          .slice(0, 8)
                          .map((areaName) => (
                            <button
                              key={areaName}
                              type="button"
                              onClick={() => handleSelectHeroLocation(areaName)}
                              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold border cursor-pointer ${
                                areaName === city
                                  ? 'bg-brand-50 border-brand-400 text-brand-800'
                                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              {areaName}
                            </button>
                          ))}
                        {COMING_SOON_CITIES.filter(
                          (c) =>
                            !heroLocQuery.trim() ||
                            c.toLowerCase().includes(heroLocQuery.toLowerCase())
                        )
                          .slice(0, 4)
                          .map((cityItem) => (
                            <button
                              key={cityItem}
                              type="button"
                              onClick={() => handleSelectHeroLocation(cityItem)}
                              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold border cursor-pointer ${
                                cityItem === city
                                  ? 'bg-amber-100 border-amber-400 text-amber-900'
                                  : 'bg-amber-50/70 border-amber-200 text-amber-900 hover:bg-amber-100'
                              }`}
                            >
                              {cityItem.replace(' (Coming Soon)', '')} • Waitlist
                            </button>
                          ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Search Input Row */}
                <div className="flex gap-2 min-w-0">
                  <div className="relative flex-1 min-w-0">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                      placeholder={isHi ? 'रसोइया, सफाईकर्मी, इलेक्ट्रीशियन...' : 'Search cook, maid, electrician...'}
                      className="w-full rounded-xl border border-slate-300 bg-slate-50 py-3 pl-10 pr-3 text-sm text-slate-900 placeholder:text-slate-600 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-500/20 transition min-w-0"
                    />
                  </div>
                  <button
                    onClick={handleSearch}
                    className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-brand-700 hover:bg-brand-800 active:scale-95 text-white px-4 py-3 text-sm font-bold shadow-md transition-all"
                  >
                    <Search className="h-4 w-4" />
                    <span className="hidden xs:inline">{isHi ? 'खोजें' : 'Search'}</span>
                  </button>
                </div>

                {/* Suggested Chips */}
                <div className="mt-2.5 flex flex-wrap gap-2 min-w-0">
                  <span className="text-[11px] font-bold text-slate-700 self-center shrink-0">
                    {isHi ? 'सुझाव:' : 'Try:'}
                  </span>
                  {CHIPS.map((chip) => {
                    const isChipLive = dynamicLiveCategoryIds.has(chip.filterKey);
                    return (
                      <button
                        key={chip.text}
                        type="button"
                        onClick={() => openCategoryOrWaitlist(chip.filterKey)}
                        className={`inline-flex items-center min-h-[44px] px-3 py-2 rounded-xl active:scale-95 text-xs font-semibold border transition-all break-words cursor-pointer ${
                          isChipLive
                            ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                            : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-200'
                        }`}
                      >
                        {chip.text}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Priority Dispatch & Trust Strip */}
              <div className="mt-5 flex flex-wrap gap-3 items-center min-w-0">
                <button
                  type="button"
                  onClick={() => setShowSosModal(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-400 hover:bg-amber-300 active:scale-95 text-slate-950 font-black px-4 py-2.5 text-xs sm:text-sm shadow-lg transition-all min-h-[44px] max-w-full cursor-pointer"
                >
                  <Zap className="h-4 w-4 fill-slate-950 shrink-0" />
                  <span className="leading-tight">{isHi ? '🚨 प्राथमिकता डिस्पैच (+₹30)' : 'Priority Dispatch (+₹30)'}</span>
                </button>

                {/* Trust micro-badges */}
                <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/95 text-slate-900 px-3 py-1.5 shadow-sm">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                    <span>{isHi ? 'आधार सत्यापित' : 'Aadhaar Verified'}</span>
                  </span>
                  <AadhaarVerifyExplainer isHi={isHi} dark />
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
            <div className="hidden lg:flex flex-col items-center justify-center relative select-none">
              <div className="w-full max-w-md flex flex-col gap-3">
                {/* Top-Right Pricing Callout (clear of 3x2 icon grid at all widths) */}
                <div className="self-end z-20 rounded-2xl bg-white/95 backdrop-blur-md border border-white px-4 py-2.5 shadow-xl">
                  <p className="text-xs font-black text-slate-950">Services starting from ₹119</p>
                  <p className="text-[11px] font-semibold text-emerald-700">Booking fee from ₹29 (₹29–₹199)</p>
                </div>

                {/* Main illustration card */}
                <div className="relative z-10 w-full rounded-3xl bg-white/10 backdrop-blur-sm border border-white/20 p-6 xl:p-7 flex flex-col items-center gap-5 shadow-2xl">
                  {/* Top row of service icons */}
                  <div className="grid grid-cols-3 gap-5 w-full max-w-xs justify-items-center">
                    {[
                      { id: 'cook' as ServiceId,        icon: ChefHat,    label: isHi ? 'रसोइया' : 'Cook',        bg: 'from-orange-400 to-amber-500',  glow: '#f97316' },
                      {
                        id: 'cleaner' as ServiceId,
                        icon: Sparkles,
                        label: dynamicLiveCategoryIds.has('cleaner')
                          ? isHi ? 'सफाई (लाइव)' : 'Maid (Live)'
                          : isHi ? 'सफाई सेवा' : 'Maid',
                        bg: 'from-sky-400 to-blue-500',
                        glow: '#0ea5e9',
                      },
                      { id: 'electrician' as ServiceId, icon: Zap,        label: isHi ? 'इलेक्ट्रीशियन' : 'Electrician', bg: 'from-amber-400 to-yellow-500', glow: '#f59e0b' },
                    ].map(({ id, icon: Icon, label, bg, glow }) => {
                      const isLive = dynamicLiveCategoryIds.has(id);
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => openCategoryOrWaitlist(id)}
                          className="flex flex-col items-center gap-2 group cursor-pointer active:scale-95 transition-transform"
                        >
                          <div
                            className={`relative h-16 w-16 rounded-2xl bg-gradient-to-br ${bg} flex items-center justify-center shadow-xl group-hover:scale-105 transition-transform`}
                            style={{ boxShadow: `0 12px 32px -6px ${glow}66` }}
                          >
                            <Icon className="h-7 w-7 text-white" />
                            {isLive ? (
                              <span className="absolute -top-1.5 -right-1.5 rounded-full bg-emerald-600 border-2 border-white px-1.5 py-0.2 text-[8px] font-black text-white">
                                LIVE
                              </span>
                            ) : (
                              <span className="absolute -top-1.5 -right-1.5 rounded-full bg-amber-300 border border-white px-1.5 py-0.2 text-[8px] font-black text-slate-900">
                                Soon
                              </span>
                            )}
                          </div>
                          <span className="text-xs font-bold text-white whitespace-nowrap">{label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Center trust badge */}
                  <div className="flex items-center gap-3 rounded-2xl bg-white/95 backdrop-blur-md border border-white px-5 py-3.5 shadow-xl">
                    <div className="h-10 w-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                      <ShieldCheck className="h-5 w-5 text-emerald-700" />
                    </div>
                    <div>
                      <p className="text-xs font-black text-slate-950 leading-tight">{isHi ? 'आधार सत्यापित' : 'Aadhaar Verified'}</p>
                      <p className="text-[11px] font-semibold text-slate-600 mt-0.5">{isHi ? 'सहमति-आधारित KYC जांच' : 'Consent-based KYC partners'}</p>
                    </div>
                  </div>

                  {/* Bottom row of service icons */}
                  <div className="grid grid-cols-3 gap-5 w-full max-w-xs justify-items-center">
                    {[
                      { id: 'plumber' as ServiceId,     icon: Wrench,     label: isHi ? 'प्लंबर' : 'Plumber',   bg: 'from-blue-500 to-indigo-600',  glow: '#3b82f6' },
                      { id: 'all-rounder' as ServiceId, icon: Users,      label: isHi ? 'ऑल-राउंडर' : 'All-Rounder', bg: 'from-emerald-500 to-teal-600', glow: '#10b981' },
                      { id: 'carpenter' as ServiceId,   icon: Hammer,     label: isHi ? 'बढ़ई' : 'Carpenter',  bg: 'from-amber-700 to-yellow-800', glow: '#b45309' },
                    ].map(({ id, icon: Icon, label, bg, glow }) => {
                      const isLive = dynamicLiveCategoryIds.has(id);
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => openCategoryOrWaitlist(id)}
                          className="flex flex-col items-center gap-2 group cursor-pointer active:scale-95 transition-transform"
                        >
                          <div
                            className={`relative h-16 w-16 rounded-2xl bg-gradient-to-br ${bg} flex items-center justify-center shadow-xl group-hover:scale-105 transition-transform`}
                            style={{ boxShadow: `0 12px 32px -6px ${glow}66` }}
                          >
                            <Icon className="h-7 w-7 text-white" />
                            {isLive ? (
                              <span className="absolute -top-1.5 -right-1.5 rounded-full bg-emerald-600 border-2 border-white px-1.5 py-0.2 text-[8px] font-black text-white">
                                LIVE
                              </span>
                            ) : (
                              <span className="absolute -top-1.5 -right-1.5 rounded-full bg-amber-300 border border-white px-1.5 py-0.2 text-[8px] font-black text-slate-900">
                                Soon
                              </span>
                            )}
                          </div>
                          <span className="text-xs font-bold text-white whitespace-nowrap">{label}</span>
                        </button>
                      );
                    })}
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

                {/* Bottom-Left Response Callout (clear of 3x2 icon grid at all widths) */}
                <div className="self-start z-20 rounded-2xl bg-white/95 backdrop-blur-md border border-white px-4 py-2.5 shadow-xl">
                  <p className="text-xs font-black text-slate-950">⚡ Fast local response</p>
                  <p className="text-[11px] font-semibold text-slate-600">
                    Serving active local neighbourhoods
                  </p>
                </div>
              </div>
            </div>

          </div>{/* end grid */}
        </div>
      </section>

      {/* ════════════════ OFFER BANNER CAROUSEL ════════════════ */}
      <section className="mx-auto max-w-6xl px-3 sm:px-4 mt-5 w-full min-w-0 overflow-hidden">
        <h2 className="sr-only">{isHi ? 'प्रमुख ऑफ़र और योजनाएं' : 'Featured Service Offers'}</h2>
        <div className="relative w-full min-w-0">

          {/* ── Slides track ── Horizontal scroll-snap container with full-width non-bleeding slides */}
          <div
            ref={carouselRef}
            onScroll={() => {
              const el = carouselRef.current;
              if (!el || el.clientWidth === 0) return;
              const current = Math.round(el.scrollLeft / el.clientWidth);
              if (current !== bannerIdx && current >= 0 && current < OFFER_BANNERS.length) {
                setBannerIdx(current);
              }
            }}
            className="flex w-full overflow-x-auto snap-x snap-mandatory no-scrollbar scroll-smooth rounded-2xl relative z-10"
          >
            {OFFER_BANNERS.map((b) => (
              <div
                key={b.id}
                className={`relative w-full min-w-full shrink-0 snap-center snap-always rounded-2xl bg-gradient-to-r ${b.bg} overflow-hidden cursor-pointer select-none box-border`}
                onClick={() => handleBannerAction(b.id)}
              >
                {/* Decorative blobs inside slide */}
                <div className={`absolute right-0 top-0 h-32 w-32 rounded-full ${b.blob1} blur-2xl pointer-events-none`} />
                <div className={`absolute -left-8 bottom-0 h-24 w-24 rounded-full ${b.blob2} blur-2xl pointer-events-none`} />

                {/* Inner content — px-11/sm:px-14 prevents arrow overlap or left-edge clipping */}
                <div className="relative z-10 flex items-center justify-between gap-3 px-11 sm:px-14 py-4 sm:py-6 min-w-0 w-full box-border">
                  <div className="min-w-0 flex-1">
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-950/35 border border-white/25 px-2.5 py-0.5 text-[10px] font-black tracking-widest text-white uppercase mb-1.5 max-w-full">
                      <span className="shrink-0">{b.icon}</span>
                      <span className="truncate">{b.label}</span>
                    </div>
                    <h3 className="font-display font-black text-white text-[13px] sm:text-lg leading-snug break-words">
                      {b.title}
                    </h3>
                    <p className="mt-1 text-[11px] sm:text-xs text-white leading-relaxed max-w-md break-words">
                      {b.subtitle}
                    </p>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleBannerAction(b.id);
                      }}
                      className="mt-2.5 sm:mt-3 relative z-20 cursor-pointer pointer-events-auto inline-flex items-center gap-1.5 rounded-xl bg-white text-slate-900 font-bold text-xs px-3.5 sm:px-4 py-2 sm:py-2.5 shadow-md hover:bg-slate-100 hover:scale-105 active:scale-95 transition-all whitespace-nowrap"
                    >
                      {b.cta} <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                    </button>
                  </div>
                  <div className="hidden sm:block text-5xl shrink-0 opacity-90 pr-1">{b.icon}</div>
                </div>
              </div>
            ))}
          </div>

          {/* ── Nav arrows container — pointer-events-none so it never blocks slide content, arrows have pointer-events-auto ── */}
          <div className="absolute inset-y-0 left-1.5 right-1.5 flex items-center justify-between pointer-events-none z-30">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                scrollTo(bannerIdx - 1);
              }}
              className="pointer-events-auto h-7 w-7 sm:h-8 sm:w-8 rounded-full bg-white/90 backdrop-blur-sm shadow-lg flex items-center justify-center hover:bg-white active:scale-90 transition-all cursor-pointer"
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
              className="pointer-events-auto h-7 w-7 sm:h-8 sm:w-8 rounded-full bg-white/90 backdrop-blur-sm shadow-lg flex items-center justify-center hover:bg-white active:scale-90 transition-all cursor-pointer"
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
          <section id="services" className="mx-auto max-w-6xl px-4 mt-7 w-full min-w-0">
            <div id="results" className="scroll-mt-20" />

            <div className="flex flex-wrap items-end justify-between gap-2 mb-4">
              <div>
                <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-emerald-700">
                  <span className={`h-2 w-2 rounded-full ${areaAvailability.isAvailable ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
                  {isHi ? `सेवाएं • ${cleanLocation}` : `Home Services • ${cleanLocation}`}
                </span>
                <h2 className="mt-0.5 font-display text-xl sm:text-2xl font-extrabold text-slate-900 leading-tight">
                  {isHi ? 'अपनी ज़रूरत की सेवा चुनें' : 'Choose a Service Category'}
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  {areaAvailability.isAvailable
                    ? isHi
                      ? `${cleanLocation} में लाइव सेवाएं बुक करें या आगामी सेवाओं के लिए लॉन्च अलर्ट पाएं।`
                      : `Book active services in ${cleanLocation} or tap Coming Soon categories for launch alerts.`
                    : isHi
                    ? `${cleanLocation} में जल्द सेवा शुरू हो रही है — किसी भी सेवा पर टैप करके लॉन्च अलर्ट पाएं।`
                    : `Onboarding verified helpers in ${cleanLocation} — tap any category below to join the waitlist.`}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold text-slate-700">
                  {isHi ? '₹119 से सेवाएं • ₹29 से बुकिंग शुल्क' : 'Services from ₹119 • Booking fee from ₹29'}
                </span>
                {filter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setFilter('all')}
                    className="text-xs font-bold text-rose-600 hover:text-rose-700 inline-flex items-center gap-0.5 shrink-0 cursor-pointer"
                  >
                    Clear filter
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 w-full">
              {visibleServices.map((s) => {
                const Icon = s.icon;
                const isActive = filter === s.id || selectedCategory === s.id;

                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => openCategoryOrWaitlist(s.id)}
                    className={`group p-4 sm:p-5 text-left flex flex-col justify-between transition-all duration-200 active:scale-[0.97] w-full rounded-2xl border cursor-pointer ${
                      s.isLive
                        ? isActive
                          ? 'border-emerald-600 ring-2 ring-emerald-200 bg-emerald-50/60 shadow-soft'
                          : 'border-emerald-300 bg-white hover:border-emerald-500 hover:bg-emerald-50/20 hover:shadow-md'
                        : isActive
                        ? 'border-amber-500 ring-2 ring-amber-200 bg-amber-50/70 shadow-soft'
                        : 'border-slate-200 bg-white hover:border-amber-300 hover:bg-amber-50/30 hover:shadow-sm'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className={`grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br ${s.accent} text-white shadow-soft p-2.5 shrink-0`}>
                          <Icon className="h-5 w-5" />
                        </div>
                        {s.isLive ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-700 text-white text-[9px] sm:text-[10px] px-2.5 py-0.5 font-black uppercase tracking-wider whitespace-nowrap">
                            <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                            {isHi ? 'लाइव' : 'LIVE NOW'}
                          </span>
                        ) : (
                          <span className="badge bg-amber-100 text-amber-800 border border-amber-200 text-[9px] sm:text-[10px] px-2 font-bold uppercase tracking-wide whitespace-nowrap">
                            {isHi ? 'जल्द आ रहा है' : 'COMING SOON'}
                          </span>
                        )}
                      </div>

                      <h3
                        className={`mt-3 font-display text-sm sm:text-base font-extrabold text-slate-900 leading-snug break-words transition-colors ${
                          s.isLive ? 'group-hover:text-emerald-800' : 'group-hover:text-amber-900'
                        }`}
                      >
                        {s.title}
                      </h3>
                      <p className="mt-1 text-[11px] sm:text-xs text-slate-600 line-clamp-2 leading-relaxed">
                        {s.description}
                      </p>
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                      {s.isLive ? (
                        <>
                          <div>
                            <span className="text-[10px] uppercase font-bold text-slate-600 block">
                              {isHi ? 'शुरुआती दर' : 'From'}
                            </span>
                            <span className="font-extrabold text-slate-950 text-sm">
                              ₹{s.startingPrice}
                            </span>
                          </div>
                          <span className="text-xs font-extrabold text-emerald-700 group-hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                            {isHi ? 'बुक करें →' : 'Book Now →'}
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="text-[11px] font-semibold text-slate-700 leading-tight">
                            {isHi ? 'लॉन्च पर दरें घोषित' : 'Pricing announced at launch'}
                          </span>
                          <span className="text-[11px] sm:text-xs font-bold text-amber-800 group-hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                            {isHi ? 'सूचित करें 🔔' : 'Notify Me 🔔'}
                          </span>
                        </>
                      )}
                    </div>
                  </button>
                );
              })}

              {/* Optional Waitlist Card only when needed to balance 4-column grid */}
              {visibleServices.length % 4 !== 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setNotifyTargetService(null);
                    setNotifyModalOpen(true);
                  }}
                  className="group p-4 sm:p-5 text-left flex flex-col justify-between transition-all duration-200 active:scale-[0.97] w-full rounded-2xl border-2 border-dashed border-brand-200 bg-brand-50/30 hover:border-brand-400 hover:bg-brand-50/60 cursor-pointer"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="grid h-11 w-11 place-items-center rounded-2xl bg-brand-600 text-white shadow-soft p-2.5 shrink-0">
                        <Bell className="h-5 w-5" />
                      </div>
                      <span className="badge bg-brand-100 text-brand-800 border border-brand-200 text-[9px] sm:text-[10px] px-2 font-bold whitespace-nowrap">
                        Waitlist
                      </span>
                    </div>
                    <h3 className="mt-3 font-display text-sm sm:text-base font-extrabold text-slate-900 group-hover:text-brand-800 leading-snug break-words">
                      {isHi ? 'कोई अन्य सेवा चाहिए?' : 'Need Another Home Service?'}
                    </h3>
                    <p className="mt-1 text-[11px] sm:text-xs text-slate-600 leading-relaxed">
                      {isHi
                        ? `${cleanLocation} में अपनी ज़रूरत बताएं — हम प्राथमिकता से नई सेवाएं शुरू करेंगे।`
                        : `Tell us which category you want next in ${cleanLocation}.`}
                    </p>
                  </div>
                  <div className="mt-3 pt-2.5 border-t border-brand-100 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-700">
                      {isHi ? 'शहर प्राथमिकता सूची' : `${cleanLocation} waitlist`}
                    </span>
                    <span className="text-[11px] sm:text-xs font-bold text-brand-700 group-hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                      Request Now →
                    </span>
                  </div>
                </button>
              )}
            </div>
          </section>
        );
      })()}

      {/* ════════════════ COMING SOON LOCATION BANNER (WHEN NO ACTIVE HELPERS IN SELECTED AREA) ════════════════ */}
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
                <h2 className="font-display font-black text-slate-950 text-base sm:text-xl">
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
            { icon: BadgeCheck, color: 'text-brand-600', bg: 'bg-brand-50', title: isHi ? 'हर मददगार आधार-सत्यापित' : 'Aadhaar-Verified Helpers', desc: isHi ? 'हर मददगार आधार केवाईसी से सत्यापित है' : 'Every helper is Aadhaar-verified before onboarding' },
            { icon: Zap,        color: 'text-amber-600', bg: 'bg-amber-50',  title: isHi ? '₹29 से बुकिंग शुल्क' : 'Booking fee from ₹29', desc: isHi ? '₹29–₹199 टियर शुल्क; सेवा शुल्क सीधे मददगार को' : 'Tier-based ₹29–₹199 fee; service charge paid to helper' },
            { icon: ShieldCheck,color: 'text-emerald-600',bg:'bg-emerald-50',title: isHi ? '48-घंटे री-वर्क गारंटी' : '48-Hour Re-work Guarantee',  desc: isHi ? '48 घंटे के भीतर समस्या पर री-वर्क सहायता' : 'Re-work coordination if an issue recurs within 48 hrs' },
            { icon: CheckCircle2,color: 'text-sky-600',  bg: 'bg-sky-50',    title: isHi ? '₹119 से सेवाएं शुरू' : 'Services from ₹119',   desc: isHi ? 'काम के बाद नकद या सीधे मददगार के UPI पर भुगतान' : 'Pay helper via Cash or UPI directly after work' },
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

      {/* ════════════════ HOW IT WORKS (3 STEPS) ════════════════ */}
      <section className="mx-auto max-w-6xl px-4 mt-8 w-full min-w-0">
        <div className="rounded-3xl border border-slate-200/90 bg-white p-5 sm:p-8 shadow-sm">
          <div className="text-center max-w-2xl mx-auto mb-6">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 border border-brand-200 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-brand-700 mb-2">
              {isHi ? 'आसान 3 चरण' : 'Simple 3-Step Booking'}
            </span>
            <h2 className="font-display text-xl sm:text-2xl font-black text-slate-900">
              {isHi ? 'मदद मित्र कैसे काम करता है' : 'How It Works'}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              {
                step: '1',
                title: isHi ? 'सेवा, शहर/कॉलोनी व लैंडमार्क चुनें' : 'Choose service, locality & landmark',
                desc: isHi
                  ? 'ज़रूरी काम चुनें, अपना शहर या कॉलोनी चुनें और पास का लैंडमार्क दर्ज करें ताकि नज़दीकी मददगार दूरी देख सकें।'
                  : 'Pick your task from the fixed rate card, choose your city or locality, and add a landmark so nearby helpers see distance.',
              },
              {
                step: '2',
                title: isHi ? '₹29 से बुकिंग शुल्क दें; सेवा शुल्क काम के बाद' : 'Pay booking fee from ₹29; pay helper after work',
                desc: isHi
                  ? 'बुकिंग कन्फर्म करने के लिए केवल छोटा बुकिंग शुल्क (₹29–₹199 या MADADDO से ₹0) ऑनलाइन दें; सेवा शुल्क काम पूरा होने पर सीधे मददगार को दें।'
                  : 'Pay only the tiered booking fee online (from ₹29, or ₹0 with MADADDO); pay 100% of the service charge directly to the helper after work.',
              },
              {
                step: '3',
                title: isHi ? 'मददगार स्वीकार करता है और विवरण अनलॉक होते हैं' : 'Helper accepts & details unlock',
                desc: isHi
                  ? 'आधार-सत्यापित मददगार के स्वीकार करते ही फोन नंबर, लैंडमार्क व स्टार्ट/एंड OTP अनलॉक हो जाते हैं।'
                  : 'Once an Aadhaar-verified local helper accepts, verified phone/address details and Start/End OTP security codes unlock cleanly.',
              },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 sm:p-5 flex flex-col gap-2"
              >
                <div className="flex items-center gap-3">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-brand-600 text-white font-display font-black text-sm shadow-xs">
                    {item.step}
                  </span>
                  <h3 className="font-display font-extrabold text-slate-900 text-sm leading-snug">
                    {item.title}
                  </h3>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed pl-11">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ════════════════ HOW MADADMITRA WORKS DIFFERENTLY ════════════════ */}
      <UrbanCompanyComparison />

      {/* ════════════════ ACTIVE & EXPANDING NEIGHBOURHOODS BANNER ════════════════ */}
      <section className="mx-auto max-w-6xl px-4 mt-4 w-full min-w-0">
        <div className="rounded-3xl border border-brand-200/80 bg-gradient-to-br from-brand-50 via-white to-emerald-50/60 p-5 sm:p-8 shadow-sm">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-100 text-brand-800 font-extrabold text-[10px] uppercase tracking-wider px-3 py-1">
                <MapPin className="h-3 w-3 text-brand-600" />
                {isHi
                  ? `सक्रिय और विस्तारशील क्षेत्र • ${cleanLocation}`
                  : `Active & Expanding Across Cities • ${cleanLocation}`}
              </span>
              <h2 className="font-display text-xl sm:text-2xl font-black text-slate-900 mt-2.5 leading-snug">
                {isHi
                  ? 'आपके शहर और कॉलोनी में भरोसेमंद घरेलू सेवाएं'
                  : 'Trusted Home Services in Your Neighbourhood'}
              </h2>
              <p className="mt-2 text-xs sm:text-sm text-slate-600 leading-relaxed">
                {areaAvailability.isAvailable
                  ? isHi
                    ? `${cleanLocation} में आधार-सत्यापित मददगार पारदर्शी दरों पर उपलब्ध हैं। अपना शहर या कॉलोनी बदलकर लाइव उपलब्धता देखें या अन्य शहरों में लॉन्च अलर्ट पाएं।`
                    : `Verified helpers are active in ${cleanLocation} with fixed rate cards and 0% helper commission. Switch localities below to check live coverage or join the waitlist for upcoming cities.`
                  : isHi
                  ? `${cleanLocation} में मददगार ऑनबोर्ड किए जा रहे हैं। नीचे से सक्रिय क्षेत्रों (जैसे देवरिया की कॉलोनियां) पर स्विच करें या ${cleanLocation} के लिए लॉन्च अलर्ट पाएं।`
                  : `Helpers are currently onboarding in ${cleanLocation}. Switch to an active neighbourhood below or tap Notify Me to request early launch priority in ${cleanLocation}.`}
              </p>
              <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-semibold">
                {['Raghav Nagar', 'Civil Lines', 'Bhatwaliya', 'Kasia Road'].map((loc) => (
                  <button
                    key={loc}
                    type="button"
                    onClick={() => handleSelectHeroLocation(loc)}
                    className={`rounded-lg border px-2.5 py-1.5 cursor-pointer transition-colors ${
                      cleanLocation.toLowerCase() === loc.toLowerCase()
                        ? 'bg-emerald-600 text-white border-emerald-700 font-bold'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-brand-400'
                    }`}
                  >
                    📍 {loc}
                  </button>
                ))}
                {['Gorakhpur (Coming Soon)', 'Lucknow (Coming Soon)', 'Varanasi (Coming Soon)'].map((expCity) => {
                  const shortName = expCity.replace(' (Coming Soon)', '');
                  return (
                    <button
                      key={expCity}
                      type="button"
                      onClick={() => handleSelectHeroLocation(expCity)}
                      className={`rounded-lg border px-2.5 py-1.5 cursor-pointer transition-colors ${
                        cleanLocation.toLowerCase() === shortName.toLowerCase()
                          ? 'bg-amber-600 text-white border-amber-700 font-bold'
                          : 'bg-amber-50/80 border-amber-200 text-amber-900 hover:bg-amber-100'
                      }`}
                    >
                      🚀 {shortName}
                    </button>
                  );
                })}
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
                onClick={() => {
                  setHeroLocOpen(true);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="btn bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 py-2.5 px-4 min-h-[44px] text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Search className="h-3.5 w-3.5 text-brand-700" />
                <span>{isHi ? 'कोई अन्य शहर खोजें' : 'Check Another City / Area'}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ════════════════ JOIN AS A PARTNER (MULTI-CITY HELPERS CTA) ════════════════ */}
      <section className="mx-auto max-w-6xl px-4 mt-8 w-full min-w-0">
        <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-brand-950 to-slate-900 p-6 sm:p-9 text-white shadow-elevated border border-slate-800">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-emerald-300">
                <Briefcase className="h-3.5 w-3.5" />
                {isHi ? 'पार्टनर बनें • 0% कमीशन' : 'Join as a Partner • 0% Commission'}
              </span>
              <h2 className="font-display text-xl sm:text-3xl font-black text-white mt-3 leading-tight">
                {isHi
                  ? 'मेड, कुक, क्लीनर और होम हेल्पर्स — 100% कमाई खुद रखें'
                  : 'Maids, Cooks, Cleaners & Home Helpers — Keep 100% of Your Earnings'}
              </h2>
              <p className="mt-2 text-xs sm:text-sm text-slate-200 leading-relaxed">
                {isHi
                  ? 'मददमित्र पर कोई कमीशन कटौती नहीं है। किसी भी शहर या कॉलोनी से जुड़ें और अपने मोबाइल पर सीधे परिवारों से स्थानीय काम पाएं।'
                  : 'Zero commission cuts on your hard work. Register from any city or locality to get verified household jobs directly to your phone.'}
              </p>
              <div className="mt-4 flex flex-wrap gap-2 text-[11px] font-bold text-slate-200">
                <span className="rounded-lg bg-white/10 border border-white/15 px-3 py-1">✓ 0% Commission on Labor</span>
                <span className="rounded-lg bg-white/10 border border-white/15 px-3 py-1">✓ Direct Cash / UPI Payout</span>
                <span className="rounded-lg bg-white/10 border border-white/15 px-3 py-1">✓ Any City &amp; Locality Onboarding</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row lg:flex-col gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setView('partner-join')}
                className="btn bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black py-3.5 px-6 text-xs sm:text-sm rounded-2xl shadow-lg inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer active:scale-95 transition-transform"
              >
                <Briefcase className="h-4 w-4 shrink-0" />
                <span>{isHi ? 'पार्टनर के रूप में जुड़ें →' : 'Join as a Partner →'}</span>
              </button>
              <button
                type="button"
                onClick={() => openAuthModal('worker', 'signup')}
                className="btn bg-white/10 hover:bg-white/20 text-white border border-white/20 font-bold py-3 px-5 text-xs rounded-2xl inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <span>{isHi ? 'त्वरित मोबाइल पंजीकरण' : 'Quick Partner Sign Up'}</span>
              </button>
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
                <div key={faq.q} className="bg-white">
                  <button
                    type="button"
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="w-full px-4 sm:px-6 py-4 text-left flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <span className="font-display font-bold text-slate-900 text-xs sm:text-sm leading-snug">
                      {faq.q}
                    </span>
                    {isOpen ? (
                      <ChevronUp className="h-4 w-4 text-brand-600 shrink-0" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-slate-600 shrink-0" />
                    )}
                  </button>
                  {isOpen && (
                    <div className="px-4 sm:px-6 pb-4 text-xs sm:text-sm text-slate-600 leading-relaxed">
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
