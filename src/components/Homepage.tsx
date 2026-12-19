import { useMemo, useState, useEffect, useCallback, lazy, Suspense } from 'react';
import {
  Search,
  Star,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Zap,
  ChevronDown,
  ChevronUp,
  MapPin,
  ArrowRight,
  Tag,
  HelpCircle,
  Briefcase,
  Lock,
  Headphones,
  X,
  Wallet,
  KeyRound,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLanguage } from '../context/LanguageContext';
import { SERVICES, SERVICE_SKUS, SERVICE_SUBCATEGORIES, type ServiceId } from '../data/mockData';
import { isDeoriaLocation } from '../services/availabilityService';
import { setPendingPromoCode } from '../services/pricingService';
import { getPlatformCatalogConfig, type PlatformCatalogConfig } from '../services/catalogConfigService';
import { AadhaarVerifyExplainer } from './AadhaarVerifyExplainer';
import SubCategorySheetModal from './SubCategorySheetModal';
import UrbanCompanyComparison from './UrbanCompanyComparison';

const SOSBookingModal = lazy(() => import('./SOSBookingModal'));

export default function Homepage() {
  const {
    workers,
    bookings,
    city,
    setView,
    openAuthModal,
    setSelectedCategory,
    setSelectedSubCategory,
  } = useApp();
  const { language } = useLanguage();
  const isHi = language === 'hi';
  const [query, setQuery] = useState('');
  const [showSosModal, setShowSosModal] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [sheetServiceId, setSheetServiceId] = useState<ServiceId | null>(null);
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

  const cleanLocation = city.replace(/\(coming soon\)/i, '').trim() || 'Deoria';

  const liveCount = useMemo(() => {
    const isDeoriaSelected = isDeoriaLocation(city);
    const sel = cleanLocation.toLowerCase();
    return workers.filter((w) => {
      if (!w.online) return false;
      const wCity = (w.city || 'deoria').toLowerCase().trim();
      const wArea = (w.primary_area || w.area || '').toLowerCase().trim();
      if (isDeoriaSelected && (sel.includes('all areas') || sel === 'deoria')) {
        return wCity.includes('deoria') || isDeoriaLocation(wArea);
      }
      return wArea.includes(sel) || sel.includes(wArea) || wCity === sel;
    }).length;
  }, [workers, city, cleanLocation]);

  const availText =
    liveCount > 0
      ? `${liveCount} Verified Helper${liveCount === 1 ? '' : 's'} Available in ${cleanLocation}`
      : `Verified Helpers Active in ${cleanLocation}`;

  const CHIPS: Array<{ text: string; filterKey: ServiceId; subKey: string }> = isHi
    ? [
        { text: 'फ्लोर स्क्रबिंग (झाड़ू-पोछा)', filterKey: 'cleaner', subKey: 'maid' },
        { text: 'बर्तन धुलाई', filterKey: 'cleaner', subKey: 'maid' },
        { text: 'रसोई सफाई', filterKey: 'cleaner', subKey: 'cleaning' },
      ]
    : [
        { text: 'Floor Scrubbing', filterKey: 'cleaner', subKey: 'maid' },
        { text: 'Utensil Wash', filterKey: 'cleaner', subKey: 'maid' },
        { text: 'Kitchen Clean', filterKey: 'cleaner', subKey: 'cleaning' },
      ];

  const navigateToCategory = useCallback(
    (categoryId: ServiceId, subCategoryId: string | null = null) => {
      setSelectedCategory(categoryId);
      setSelectedSubCategory(subCategoryId);
      setView('category');
    },
    [setSelectedCategory, setSelectedSubCategory, setView]
  );

  const handleOpenService = useCallback(
    (categoryId: ServiceId, explicitSub?: string | null) => {
      if (explicitSub !== undefined) {
        navigateToCategory(categoryId, explicitSub);
        return;
      }
      const subs = SERVICE_SUBCATEGORIES[categoryId];
      if (subs && subs.length > 1) {
        setSheetServiceId(categoryId);
        return;
      }
      navigateToCategory(categoryId, null);
    },
    [navigateToCategory]
  );

  const handleSearch = () => {
    const q = query.trim().toLowerCase();
    if (q) {
      if (/(maid|sweeping|mopping|utensil|bartan|jhadu|pocha)/.test(q)) {
        navigateToCategory('cleaner', 'maid');
        return;
      }
      if (/(clean|kitchen|bath|scrub|dust|degreas)/.test(q)) {
        navigateToCategory('cleaner', 'cleaning');
        return;
      }
      if (/(electric|fan|switch|mcb|geyser|wiring|light)/.test(q)) {
        handleOpenService('electrician');
        return;
      }
      if (/(plumb|tap|pipe|sink|tank|flush|water|leak)/.test(q)) {
        handleOpenService('plumber');
        return;
      }
      if (/(carpent|lock|door|hinge|wood|furniture)/.test(q)) {
        handleOpenService('carpenter');
        return;
      }
      if (/(paint|wall|damp|seepage|putty)/.test(q)) {
        navigateToCategory('painter', null);
        return;
      }
      if (/(all-?rounder|full-?day|half-?day|cook|meal)/.test(q)) {
        navigateToCategory('all-rounder', null);
        return;
      }
      if (/(tag-?team|combo|party|festive)/.test(q)) {
        navigateToCategory('tag-team', null);
        return;
      }
    }
    document.getElementById('services')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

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
    document.getElementById('most-booked')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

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
    return avg.toFixed(1);
  }, [showAggregateRating, workers]);

  const visibleServices = useMemo(
    () =>
      SERVICES.filter((s) => (catalogConfig.statuses[s.id] || 'live') !== 'hidden').map((s) => ({
        ...s,
        startingPrice: Number(catalogConfig.prices[s.id] ?? s.startingPrice),
      })),
    [catalogConfig]
  );

  // Curated horizontal gallery strips inspired by Urban Company
  const mostBookedTasks = useMemo(
    () => [
      SERVICE_SKUS.find((s) => s.id === 'sku_clean_daily'),
      SERVICE_SKUS.find((s) => s.id === 'sku_clean_utensil'),
      SERVICE_SKUS.find((s) => s.id === 'sku_clean_kitchen'),
      SERVICE_SKUS.find((s) => s.id === 'sku_clean_bath'),
      SERVICE_SKUS.find((s) => s.id === 'sku_elec_fan'),
    ].filter((x): x is NonNullable<typeof x> => Boolean(x)),
    []
  );

  const repairHighlightTasks = useMemo(
    () => [
      SERVICE_SKUS.find((s) => s.id === 'sku_plumb_tap'),
      SERVICE_SKUS.find((s) => s.id === 'sku_elec_mcb'),
      SERVICE_SKUS.find((s) => s.id === 'sku_plumb_block'),
      SERVICE_SKUS.find((s) => s.id === 'sku_carp_lock'),
      SERVICE_SKUS.find((s) => s.id === 'sku_paint_patch'),
    ].filter((x): x is NonNullable<typeof x> => Boolean(x)),
    []
  );

  return (
    <div className="w-full max-w-full overflow-x-hidden bg-white text-slate-900 pb-24 md:pb-12">

      {/* ════════════════════════ MOBILE NAVY HERO WITH AD SPACE (< 768px) ════════════════════════ */}
      <div className="md:hidden bg-white">
        <section className="relative w-full bg-gradient-to-br from-[#0B2545] via-[#133858] to-[#1D4E6E] text-white px-4 pt-5 pb-6 rounded-b-[2rem] shadow-md overflow-hidden">
          <div
            className="absolute inset-0 opacity-[0.08] pointer-events-none"
            style={{
              backgroundImage: 'radial-gradient(circle, white 1px, transparent 1px)',
              backgroundSize: '18px 18px',
            }}
          />
          <div className="absolute -right-10 -bottom-10 h-40 w-40 rounded-full bg-[#E59A2B]/15 blur-2xl pointer-events-none" />
          <div className="relative min-w-0">
            {/* Crisp white rounded search bar */}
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

            {/* Dedicated spacious area beneath search input for advertisements */}
            <div
              id="mobile-hero-ad-slot"
              aria-label="Featured advertisement space"
              className="mt-3.5 min-h-[92px] w-full rounded-2xl border border-white/15 bg-white/[0.04] px-4 py-3"
            >
              <button
                type="button"
                onClick={handleApplyLaunchPromo}
                aria-label={isHi ? 'MADADDO ऑफ़र लागू करें' : 'Apply MADADDO offer'}
                className="relative flex w-full items-center gap-3 overflow-hidden rounded-xl bg-gradient-to-br from-[#F4B860] via-[#E59A2B] to-[#D98A1E] p-3.5 text-left shadow-lg shadow-black/25 cursor-pointer transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                <span className="absolute right-2.5 top-2 rounded-full bg-[#0B2545]/60 px-2 py-0.5 text-[9px] font-bold uppercase tracking-widest text-white/85">
                  {isHi ? 'विज्ञापन' : 'Ad'}
                </span>
                <div className="relative shrink-0">
                  <img
                    src="/hero-helper.jpg"
                    alt=""
                    width={44}
                    height={44}
                    loading="eager"
                    decoding="async"
                    className="h-11 w-11 rounded-full object-cover object-[center_25%] shadow-sm ring-2 ring-white/70"
                  />
                  <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#0B2545] ring-2 ring-[#E59A2B]">
                    <ShieldCheck className="h-2.5 w-2.5 text-white" />
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-black uppercase tracking-widest text-[#0B2545]/70">
                    {isHi ? 'कोड: MADADDO' : 'Code: MADADDO'}
                  </p>
                  <p className="mt-0.5 text-[13px] font-extrabold leading-tight text-[#0B2545]">
                    {isHi ? 'पहली बुकिंग पर ₹0 बुकिंग शुल्क' : '₹0 booking fee on your first order'}
                  </p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#0B2545] px-3 py-1.5 text-[11px] font-bold text-white">
                  {isHi ? 'लागू करें' : 'Apply'}
                  <ArrowRight className="h-3 w-3" />
                </span>
              </button>
            </div>
          </div>
        </section>

        {/* Soft-neutral 3-col clean tile grid directly beneath navy card (UC mobile aesthetic) */}
        <section className="px-4 pt-4 pb-3">
          <div id="services-mobile" className="grid grid-cols-3 gap-x-2.5 gap-y-4">
            {visibleServices.map((s) => {
              const Icon = s.icon;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleOpenService(s.id)}
                  className="group flex flex-col items-center text-center cursor-pointer active:scale-[0.97] transition-transform focus-visible:outline-none"
                >
                  <div className="w-full aspect-[4/3] rounded-2xl bg-[#F5F5F7] group-hover:bg-slate-200/70 p-1.5 overflow-hidden flex items-center justify-center transition-colors">
                    {s.iconImage ? (
                      <img
                        src={s.iconImage}
                        alt={s.title}
                        width={360}
                        height={360}
                        loading="eager"
                        decoding="async"
                        className="h-full w-full rounded-xl object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <Icon className="h-6 w-6 text-[#0B2545]" />
                    )}
                  </div>
                  <span className="mt-1.5 text-[11px] font-semibold text-slate-800 leading-tight line-clamp-2 px-0.5">
                    {s.title}
                  </span>
                </button>
              );
            })}

            {/* Priority Express Tile to keep grid clean & balanced */}
            {visibleServices.length % 3 !== 0 && (
              <button
                type="button"
                onClick={() => setShowSosModal(true)}
                className="group flex flex-col items-center text-center cursor-pointer active:scale-[0.97] transition-transform focus-visible:outline-none"
              >
                <div className="w-full aspect-[4/3] rounded-2xl bg-[#0B2545]/[0.06] group-hover:bg-[#0B2545]/10 flex items-center justify-center transition-colors">
                  <div className="h-10 w-10 rounded-full bg-[#E59A2B] text-[#0B2545] flex items-center justify-center shadow-2xs">
                    <Zap className="h-5 w-5 fill-[#0B2545]" />
                  </div>
                </div>
                <span className="mt-1.5 text-[11px] font-semibold text-slate-800 leading-tight line-clamp-2">
                  {isHi ? 'त्वरित मदद' : 'Priority Help'}
                </span>
              </button>
            )}
          </div>
        </section>
      </div>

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
                <span className="h-2 w-2 rounded-full shrink-0 bg-teal-300 animate-pulse" />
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
                  const isPrimaryHighlight = idx === 0;
                  return (
                    <button
                      key={chip.text}
                      type="button"
                      onClick={() => handleOpenService(chip.filterKey, chip.subKey)}
                      className={`inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-full active:scale-95 text-xs font-bold transition-all cursor-pointer ${
                        isPrimaryHighlight
                          ? 'bg-[#E59A2B] hover:bg-[#EDA942] text-[#0B2545] shadow-md'
                          : 'bg-white/15 hover:bg-white/25 text-white border border-white/25 backdrop-blur-sm'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                          isPrimaryHighlight ? 'bg-[#0B2545]' : 'bg-teal-300'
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
                    onClick={() => handleOpenService('cleaner')}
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

      {/* ════════════════════════ DESKTOP WORK CARDS SECTION ("WHAT ARE YOU LOOKING FOR?") ════════════════════════ */}
      <section className="hidden md:block mx-auto max-w-6xl px-4 mt-8 w-full min-w-0">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-[0_2px_12px_rgba(11,37,69,0.04)]">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-lg font-extrabold text-[#0B2545]">
              {isHi ? 'आप क्या खोज रहे हैं?' : 'What are you looking for?'}
            </h2>
            <span className="text-xs font-semibold text-slate-500">
              {isHi ? 'चुनने के लिए किसी भी सेवा पर क्लिक करें' : 'Pick any service to view fixed rate cards'}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-4">
            {visibleServices.map((s) => {
              const Icon = s.icon;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleOpenService(s.id)}
                  className="group flex flex-col items-center text-center cursor-pointer focus-visible:outline-none transition-transform active:scale-[0.98]"
                >
                  <div className="w-full aspect-[4/3] rounded-2xl bg-[#F5F5F7] group-hover:bg-slate-200/75 p-1.5 overflow-hidden flex items-center justify-center transition-colors">
                    {s.iconImage ? (
                      <img
                        src={s.iconImage}
                        alt={s.title}
                        width={360}
                        height={360}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full rounded-xl object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <Icon className="h-7 w-7 text-[#0B2545]" />
                    )}
                  </div>
                  <span className="mt-2.5 text-xs font-semibold text-slate-800 group-hover:text-[#0B2545] leading-snug line-clamp-2">
                    {s.title}
                  </span>
                </button>
              );
            })}

            {/* Priority Dispatch tile to keep the 4x2 grid balanced */}
            <button
              type="button"
              onClick={() => setShowSosModal(true)}
              className="group flex flex-col items-center text-center cursor-pointer focus-visible:outline-none transition-transform active:scale-[0.98]"
            >
              <div className="w-full aspect-[4/3] rounded-2xl bg-[#F5F5F7] group-hover:bg-slate-200/75 flex items-center justify-center transition-colors">
                <div className="h-12 w-12 rounded-full bg-[#E59A2B] text-[#0B2545] flex items-center justify-center shadow-2xs group-hover:scale-105 transition-transform">
                  <Zap className="h-5 w-5 fill-[#0B2545]" />
                </div>
              </div>
              <span className="mt-2.5 text-xs font-semibold text-slate-800 group-hover:text-[#0B2545] leading-snug line-clamp-2">
                {isHi ? 'प्राथमिकता डिस्पैच' : 'Priority Dispatch'}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* ════════════════════════ IN THE SPOTLIGHT (CLEAN 3-CARD PROMO STRIP) ════════════════════════ */}
      <section className="mx-auto max-w-6xl px-4 mt-5 md:mt-10 w-full min-w-0">
        <div className="flex items-center justify-between mb-3.5">
          <h2 className="font-display text-lg sm:text-xl font-extrabold text-[#0B2545] tracking-tight">
            {isHi ? 'विशेष ऑफ़र व सेवाएं' : 'In the spotlight'}
          </h2>
          <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500">
            <MapPin className="h-3.5 w-3.5 text-[#2C6E7F]" />
            {cleanLocation}
          </span>
        </div>

        <div className="flex md:grid md:grid-cols-3 gap-3.5 overflow-x-auto no-scrollbar snap-x pb-1">
          {/* Card 1: MADADDO ₹0 Fee */}
          <button
            type="button"
            onClick={handleApplyLaunchPromo}
            className="snap-start shrink-0 w-[82vw] max-w-[310px] md:w-full md:max-w-none rounded-2xl bg-[#0B2545] text-white p-5 text-left flex flex-col justify-between gap-4 hover:bg-[#133858] transition-colors cursor-pointer group"
          >
            <div>
              <span className="inline-block rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#FFD18A]">
                {isHi ? 'कोड: MADADDO' : 'Code: MADADDO'}
              </span>
              <h3 className="font-display text-base sm:text-lg font-extrabold mt-2.5 leading-snug">
                {isHi ? 'पहली बुकिंग पर ₹0 बुकिंग शुल्क' : '₹0 booking fee on first order'}
              </h3>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                {isHi ? 'सिर्फ मददगार का सेवा शुल्क काम के बाद दें।' : 'Pay only the helper service fee after work completes.'}
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-bold text-[#E59A2B] group-hover:underline">
              <span>{isHi ? 'कोड लागू करें' : 'Apply MADADDO'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </button>

          {/* Card 2: Priority Maid Dispatch */}
          <button
            type="button"
            onClick={() => setShowSosModal(true)}
            className="snap-start shrink-0 w-[82vw] max-w-[310px] md:w-full md:max-w-none rounded-2xl bg-[#2C6E7F] text-white p-5 text-left flex flex-col justify-between gap-4 hover:bg-[#235968] transition-colors cursor-pointer group"
          >
            <div>
              <span className="inline-block rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                {isHi ? 'तुरंत डिस्पैच' : 'Express Support'}
              </span>
              <h3 className="font-display text-base sm:text-lg font-extrabold mt-2.5 leading-snug">
                {isHi ? 'प्राथमिकता मददगार डिस्पैच (+₹30)' : 'Priority Maid Dispatch (+₹30)'}
              </h3>
              <p className="text-xs text-teal-100 mt-1 leading-relaxed">
                {isHi ? 'अतिरिक्त तात्कालिक सहायता के लिए तेज़ कॉलबैक।' : 'Fast coordinator matching when home chores are urgent.'}
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-bold text-white group-hover:underline">
              <span>{isHi ? 'अभी अनुरोध करें' : 'Request now'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </button>

          {/* Card 3: 0% Commission Transparency */}
          <button
            type="button"
            onClick={() => handleOpenService('cleaner')}
            className="snap-start shrink-0 w-[82vw] max-w-[310px] md:w-full md:max-w-none rounded-2xl bg-[#F5F5F7] hover:bg-slate-200/70 text-[#0B2545] p-5 text-left flex flex-col justify-between gap-4 transition-colors cursor-pointer group"
          >
            <div>
              <span className="inline-block rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-900">
                {isHi ? '0% कमीशन' : 'Fair Pay Promise'}
              </span>
              <h3 className="font-display text-base sm:text-lg font-extrabold mt-2.5 leading-snug">
                {isHi ? 'मददगार को मिले 100% मेहनत का पैसा' : 'Helper keeps 100% of service pay'}
              </h3>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                {isHi ? 'काम के बाद नकद या UPI से सीधा भुगतान।' : 'Settle fixed rate-card charges directly via Cash or UPI.'}
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0B2545] group-hover:underline">
              <span>{isHi ? 'रेट-कार्ड देखें' : 'Browse rate cards'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </button>
        </div>
      </section>

      {/* ════════════════════════ MOST BOOKED SERVICES (UC GALLERY STRIP) ════════════════════════ */}
      <section id="most-booked" className="mx-auto max-w-6xl px-4 mt-8 md:mt-12 w-full min-w-0">
        <div id="services" className="scroll-mt-20" />
        <div id="results" className="scroll-mt-20" />
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-lg sm:text-xl font-extrabold text-[#0B2545] tracking-tight">
            {isHi ? 'सबसे ज़्यादा बुक की जाने वाली सेवाएं' : 'Most booked services'}
          </h2>
          <button
            type="button"
            onClick={() => navigateToCategory('cleaner', null)}
            className="text-xs sm:text-sm font-bold text-[#2C6E7F] hover:text-[#0B2545] inline-flex items-center gap-1 cursor-pointer"
          >
            <span>{isHi ? 'सभी देखें' : 'See all'}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex sm:grid sm:grid-cols-3 md:grid-cols-5 gap-3.5 sm:gap-4 overflow-x-auto no-scrollbar snap-x pb-1">
          {mostBookedTasks.map((sku) => (
            <button
              key={sku.id}
              type="button"
              onClick={() => navigateToCategory(sku.serviceId, sku.subCategory ?? null)}
              className="snap-start shrink-0 w-[148px] sm:w-full group text-left cursor-pointer focus-visible:outline-none"
            >
              <div className="aspect-square w-full rounded-2xl overflow-hidden bg-[#F5F5F7]">
                {sku.thumbnail && (
                  <img
                    src={sku.thumbnail}
                    alt={isHi ? sku.titleHi : sku.title}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                )}
              </div>
              <h3 className="mt-2.5 text-xs sm:text-[13px] font-bold text-slate-900 group-hover:text-[#2C6E7F] leading-snug line-clamp-2 transition-colors">
                {isHi ? sku.titleHi : sku.title}
              </h3>
              <p className="mt-1 text-xs font-semibold text-slate-600">
                ₹{sku.price}{' '}
                <span className="text-slate-400 font-normal">• {sku.timeEstimateMins} mins</span>
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* ════════════════════════ HOME REPAIR & ESSENTIALS (UC GALLERY STRIP) ════════════════════════ */}
      <section className="mx-auto max-w-6xl px-4 mt-8 md:mt-12 w-full min-w-0">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-lg sm:text-xl font-extrabold text-[#0B2545] tracking-tight">
            {isHi ? 'इलेक्ट्रिकल, प्लंबिंग और मरम्मत' : 'Home repairs & installations'}
          </h2>
          <button
            type="button"
            onClick={() => handleOpenService('electrician')}
            className="text-xs sm:text-sm font-bold text-[#2C6E7F] hover:text-[#0B2545] inline-flex items-center gap-1 cursor-pointer"
          >
            <span>{isHi ? 'विकल्प चुनें' : 'Explore'}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex sm:grid sm:grid-cols-3 md:grid-cols-5 gap-3.5 sm:gap-4 overflow-x-auto no-scrollbar snap-x pb-1">
          {repairHighlightTasks.map((sku) => (
            <button
              key={sku.id}
              type="button"
              onClick={() => navigateToCategory(sku.serviceId, sku.subCategory ?? null)}
              className="snap-start shrink-0 w-[148px] sm:w-full group text-left cursor-pointer focus-visible:outline-none"
            >
              <div className="aspect-square w-full rounded-2xl overflow-hidden bg-[#F5F5F7]">
                {sku.thumbnail && (
                  <img
                    src={sku.thumbnail}
                    alt={isHi ? sku.titleHi : sku.title}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                )}
              </div>
              <h3 className="mt-2.5 text-xs sm:text-[13px] font-bold text-slate-900 group-hover:text-[#2C6E7F] leading-snug line-clamp-2 transition-colors">
                {isHi ? sku.titleHi : sku.title}
              </h3>
              <p className="mt-1 text-xs font-semibold text-slate-600">
                ₹{sku.price}{' '}
                <span className="text-slate-400 font-normal">• {sku.timeEstimateMins} mins</span>
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* ════════════════════════ CLEAN HOW IT WORKS + TRUST PROMISE ════════════════════════ */}
      <section className="mx-auto max-w-6xl px-4 mt-10 md:mt-14 w-full min-w-0">
        <div className="rounded-3xl bg-[#F7F7F8] p-6 sm:p-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-6">
            <div>
              <h2 className="font-display text-lg sm:text-2xl font-extrabold text-[#0B2545]">
                {isHi ? 'मदद मित्र पर बुकिंग कैसे काम करती है' : 'Simple, transparent 3-step booking'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">
                {isHi
                  ? 'फिक्स्ड रेट-कार्ड • आधार सत्यापित मददगार • 48-घंटे री-वर्क सहायता'
                  : 'Fixed rate-card pricing • Aadhaar-verified pros • 48-hour re-work support'}
              </p>
            </div>
            <AadhaarVerifyExplainer isHi={isHi} />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              {
                step: '01',
                icon: MapPin,
                title: isHi ? 'सेवा और क्षेत्र चुनें' : 'Pick task & locality',
                desc: isHi
                  ? 'ज़रूरी काम चुनें और पास का लैंडमार्क दर्ज करें।'
                  : 'Choose your sub-service from upfront rates and add a nearby landmark.',
              },
              {
                step: '02',
                icon: Wallet,
                title: isHi ? 'स्लॉट पक्का करें; काम के बाद भुगतान' : 'Book online, pay after work',
                desc: isHi
                  ? '₹29+ बुकिंग शुल्क (MADADDO से ₹0); सेवा शुल्क सीधे मददगार को दें।'
                  : 'Small booking fee (₹0 with MADADDO); pay 100% service fee directly to helper.',
              },
              {
                step: '03',
                icon: KeyRound,
                title: isHi ? 'OTP सुरक्षा व 48-घंटे सहायता' : 'OTP verified visit & support',
                desc: isHi
                  ? 'स्वीकार होने पर नंबर अनलॉक व स्टार्ट/एंड OTP सुरक्षा।'
                  : 'Masked contact unlocks on acceptance with Start/End visit OTP protection.',
              },
            ].map((item) => {
              const StepIcon = item.icon;
              return (
                <div key={item.step} className="rounded-2xl bg-white p-5 border border-slate-200/70">
                  <div className="flex items-center justify-between mb-3">
                    <div className="h-9 w-9 rounded-xl bg-[#0B2545]/5 text-[#0B2545] flex items-center justify-center">
                      <StepIcon className="h-4.5 w-4.5" />
                    </div>
                    <span className="text-[11px] font-bold text-[#2C6E7F]">{item.step}</span>
                  </div>
                  <h3 className="font-display font-bold text-sm text-[#0B2545]">{item.title}</h3>
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>

          <div className="mt-5 pt-5 border-t border-slate-200/80 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs text-slate-700 font-semibold">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#2C6E7F] shrink-0" />
              <span>{isHi ? 'सहमति-आधारित आधार KYC' : 'Consent Aadhaar KYC'}</span>
            </span>
            <span className="flex items-center gap-2">
              <Tag className="h-4 w-4 text-[#0B2545] shrink-0" />
              <span>{isHi ? 'कोई छिपा शुल्क नहीं' : 'Fixed rate cards'}</span>
            </span>
            <span className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-[#2C6E7F] shrink-0" />
              <span>{isHi ? 'स्टार्ट व एंड OTP' : 'Start & End OTPs'}</span>
            </span>
            <span className="flex items-center gap-2">
              <Headphones className="h-4 w-4 text-[#E59A2B] shrink-0" />
              <span>{isHi ? '48-घंटे री-वर्क सहायता' : '48-hr re-work support'}</span>
            </span>
          </div>
        </div>
      </section>

      {/* ════════════════ HOW MADADMITRA WORKS DIFFERENTLY ════════════════ */}
      <UrbanCompanyComparison />

      {/* ════════════════ PARTNER RECRUITMENT BANNER ════════════════ */}
      <section className="mx-auto max-w-6xl px-4 mt-8 w-full min-w-0">
        <div className="relative overflow-hidden rounded-3xl bg-[#0B2545] p-6 sm:p-9 text-white">
          <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[#FFD18A]">
                <Briefcase className="h-3.5 w-3.5" />
                {isHi ? 'पार्टनर प्रोग्राम' : 'Partner Program'}
              </span>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-white mt-3 leading-snug">
                {isHi
                  ? 'मेड, क्लीनर और होम हेल्पर्स — 100% कमाई खुद रखें'
                  : 'Maids, Cleaners & Home Helpers — Keep 100% of Your Earnings'}
              </h2>
              <p className="mt-2 text-xs sm:text-sm text-slate-300 leading-relaxed">
                {isHi
                  ? 'मददमित्र पर कोई कमीशन कटौती नहीं है। किसी भी शहर या कॉलोनी से जुड़ें और अपने मोबाइल पर सीधे काम पाएं।'
                  : 'Zero platform commission cuts. Register from any city or locality and receive verified household bookings directly on your phone.'}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setView('partner-join')}
                className="btn bg-[#E59A2B] hover:bg-[#EDA942] text-[#0B2545] font-extrabold py-3 px-6 min-h-[44px] text-xs sm:text-sm rounded-xl inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer active:scale-95 transition-transform"
              >
                <span>{isHi ? 'पार्टनर के रूप में जुड़ें →' : 'Join as a Partner →'}</span>
              </button>
              <button
                type="button"
                onClick={() => openAuthModal('worker', 'signup')}
                className="btn bg-white/10 hover:bg-white/20 text-white border border-white/20 font-bold py-3 px-5 min-h-[44px] text-xs rounded-xl inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <span>{isHi ? 'पार्टनर लॉगिन / साइनअप' : 'Partner Sign Up'}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ════════════════ CLEAN FAQ ACCORDION ════════════════ */}
      <section className="mx-auto max-w-6xl px-4 mt-8 w-full min-w-0">
        <div className="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-8">
          <div className="flex items-center gap-2 mb-5">
            <HelpCircle className="h-5 w-5 text-[#2C6E7F]" />
            <h2 className="font-display text-lg sm:text-xl font-extrabold text-[#0B2545]">
              {isHi ? 'अक्सर पूछे जाने वाले प्रश्न' : 'Frequently Asked Questions'}
            </h2>
          </div>

          <div className="divide-y divide-slate-200 border border-slate-200 rounded-2xl overflow-hidden bg-white">
            {[
              {
                q: isHi ? 'मदद मित्र किन शहरों और क्षेत्रों में उपलब्ध है?' : 'Which cities and areas does MadadMitra cover?',
                a: isHi
                  ? `मदद मित्र शहर-दर-शहर विस्तार कर रहा है। अभी देवरिया (राघव नगर, सिविल लाइंस, भटवलिया, कसया रोड, सुभाष चौक, स्टेशन रोड) और आसपास की कॉलोनियों में सेवाएं सक्रिय हैं। आपका वर्तमान क्षेत्र: ${cleanLocation}।`
                  : `MadadMitra launches city by city across Deoria (Raghav Nagar, Civil Lines, Bhatwaliya, Kasia Road, Subhash Chowk, Station Road, Deoria Khas) and expands to Gorakhpur, Lucknow, Varanasi, and other searched cities. Current area: ${cleanLocation}.`,
              },
              {
                q: isHi ? '0% हेल्पर कमीशन और सीधा भुगतान कैसे काम करता है?' : 'How do 0% helper commission and direct payments work?',
                a: isHi
                  ? 'बुकिंग के समय केवल ₹29–₹199 का बुकिंग शुल्क (या MADADDO कोड से ₹0) ऑनलाइन दें। काम पूरा होने पर सेवा शुल्क का 100% पैसा सीधे मददगार को नकद या UPI से मिलता है।'
                  : 'Pay only the small tiered booking fee online (from ₹29, or ₹0 with MADADDO on your first booking). After service completion, pay 100% of the service charge directly to your helper via Cash or UPI.',
              },
              {
                q: isHi ? '48-घंटे की री-वर्क गारंटी क्या है?' : 'How does 48-hour re-work support work?',
                a: isHi
                  ? 'यदि काम पूरा होने के 48 घंटों के भीतर कोई कमी रह जाती है, तो My Bookings या हेल्प डेस्क पर बताएं — हम बिना अतिरिक्त बुकिंग शुल्क के री-वर्क सहायता कराएंगे।'
                  : 'If an issue recurs within 48 hours of service completion, report it via My Bookings or Help Desk and our coordinators arrange re-work support at no extra booking fee.',
              },
            ].map((faq, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={faq.q} className={isOpen ? 'bg-slate-50/70' : 'bg-white'}>
                  <button
                    type="button"
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="w-full px-4 sm:px-6 py-4 min-h-[48px] text-left flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <span className="font-display font-bold text-slate-900 text-xs sm:text-sm leading-snug">
                      {faq.q}
                    </span>
                    {isOpen ? (
                      <ChevronUp className="h-4 w-4 text-[#0B2545] shrink-0" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-slate-400 shrink-0" />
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

      {/* ════════════════ SUB-CATEGORY SLIDE-UP BOTTOM SHEET ════════════════ */}
      <SubCategorySheetModal
        open={Boolean(sheetServiceId)}
        serviceId={sheetServiceId}
        isHi={isHi}
        onClose={() => setSheetServiceId(null)}
        onSelect={(srvId, subId) => {
          setSheetServiceId(null);
          navigateToCategory(srvId, subId);
        }}
      />

      {/* ════════════════ SOS MODAL ════════════════ */}
      {showSosModal && (
        <Suspense fallback={null}>
          <SOSBookingModal open={showSosModal} onClose={() => setShowSosModal(false)} />
        </Suspense>
      )}

      {/* ── Floating Toast Notification ── */}
      {toastMsg && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-[#0B2545]/95 text-white px-5 py-3 rounded-full shadow-2xl text-xs sm:text-sm font-bold flex items-center gap-2.5 border border-white/15 backdrop-blur-md animate-fade-in pointer-events-none whitespace-nowrap">
          <CheckCircle2 className="h-4 w-4 text-teal-300 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
}
