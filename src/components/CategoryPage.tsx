import { useState, useMemo, useEffect, useCallback } from 'react';
import {
  ArrowLeft,
  Star,
  ShieldCheck,
  MapPin,
  Clock,
  Plus,
  Minus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Wrench,
  Store,
  ArrowRight,
  Sparkles,
  Bell,
  Lock,
  HelpCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLanguage } from '../context/LanguageContext';
import { SERVICES, SERVICE_SKUS, HARDWARE_PARTS, type Worker } from '../data/mockData';
import { checkAreaAvailability, isDeoriaLocation } from '../services/availabilityService';
import { getLocalityDistanceInfo } from '../services/dispatchService';
import { getPlatformFee } from '../services/pricingService';
import { getPlatformCatalogConfig } from '../services/catalogConfigService';
import { isNewHelper, toTitleCase } from '../utils/formatters';
import DispatchRadarModal from './DispatchRadarModal';
import MadadSurakshaModal from './MadadSurakshaModal';
import { AadhaarVerifyExplainer } from './AadhaarVerifyExplainer';
import NotifyDemandModal from './NotifyDemandModal';
import RateCardCheckoutModal, { type ConfirmedRateCardDispatch } from './RateCardCheckoutModal';
import type { AreaAvailabilityResult, ServiceId, ServiceItemSKU } from '../types';

type PlanFrequency = 'one_time' | 'weekly' | 'monthly';

export default function CategoryPage() {
  const {
    workers,
    city,
    selectedCategory,
    setSelectedCategory,
    setView,
    setSelectedWorker,
    preferredHelper,
    setPreferredHelper,
    catalogMode,
    showToast,
  } = useApp();
  const { language } = useLanguage();
  const isHi = language === 'hi';

  const activeCategoryId = useMemo<ServiceId>(() => {
    const matched = SERVICES.find((s) => s.id === selectedCategory);
    return (matched ? matched.id : 'cleaner') as ServiceId;
  }, [selectedCategory]);

  const isRepairCategory = ['electrician', 'plumber', 'carpenter', 'painter'].includes(activeCategoryId);
  const isSubscriptionCategory = activeCategoryId === 'cook' || activeCategoryId === 'cleaner';

  const [activeTab, setActiveTab] = useState<'rate_card' | 'workers' | 'parts'>('rate_card');
  const [planFrequency, setPlanFrequency] = useState<PlanFrequency>('one_time');
  const [selectedSkus, setSelectedSkus] = useState<Record<string, number>>({});
  const [selectedParts, setSelectedParts] = useState<Record<string, number>>({});
  const [expandedSku, setExpandedSku] = useState<string | null>(null);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [showCartCheckout, setShowCartCheckout] = useState(false);
  const [confirmedDispatchData, setConfirmedDispatchData] = useState<ConfirmedRateCardDispatch | null>(null);
  const [showRadarModal, setShowRadarModal] = useState(false);
  const [showSurakshaModal, setShowSurakshaModal] = useState(false);

  // Area availability state
  const [areaAvailability, setAreaAvailability] = useState<AreaAvailabilityResult>({
    isAvailable: true,
    helperCount: 0,
    availableCategories: [],
    isComingSoonArea: false,
    checkedArea: 'Deoria',
    checkedCity: 'Deoria',
  });
  const [showNotifyModal, setShowNotifyModal] = useState(false);
  const [checkingArea, setCheckingArea] = useState(true);

  const isCategoryEnabledInCatalog = useMemo(() => {
    const cfg = getPlatformCatalogConfig();
    return (cfg.statuses[activeCategoryId] || 'coming_soon') === 'live';
  }, [activeCategoryId]);

  const isBookingLiveInSelectedArea =
    !checkingArea &&
    isCategoryEnabledInCatalog &&
    !areaAvailability.isComingSoonArea &&
    areaAvailability.isAvailable &&
    areaAvailability.helperCount > 0;

  useEffect(() => {
    let active = true;
    setCheckingArea(true);
    checkAreaAvailability(city, activeCategoryId, workers)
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
  }, [city, activeCategoryId, workers]);

  const cleanArea = city.replace(/\(coming soon\)/i, '').trim();
  const mobileAreaLabel = cleanArea === 'Deoria (All Areas)' ? 'Deoria' : cleanArea;

  const categoryData = useMemo(
    () => SERVICES.find((s) => s.id === activeCategoryId) || SERVICES.find((s) => s.id === 'cleaner') || SERVICES[0],
    [activeCategoryId]
  );

  // Available SKUs for this service
  const categorySkus = useMemo(() => {
    return SERVICE_SKUS.filter((s) => s.serviceId === activeCategoryId);
  }, [activeCategoryId]);

  // Available Hardware Parts for this service
  const categoryParts = useMemo(() => {
    return HARDWARE_PARTS.filter((p) => p.serviceId === activeCategoryId);
  }, [activeCategoryId]);

  const handleSwitchCategory = (nextCatId: ServiceId) => {
    if (nextCatId === activeCategoryId) return;
    setSelectedCategory(nextCatId);
    setSelectedSkus({});
    setSelectedParts({});
    setExpandedSku(null);
    setActiveTab('rate_card');
    setPlanFrequency('one_time');
  };

  // Adjust SKU for selected frequency (applicable to Cook & Cleaner)
  const getAdjustedSku = useCallback((sku: ServiceItemSKU, freq: PlanFrequency) => {
    if (!isSubscriptionCategory || freq === 'one_time') {
      return {
        ...sku,
        displayPrice: sku.price,
        originalPrice: undefined as number | undefined,
        unitSuffix: isSubscriptionCategory ? '/ visit' : '',
        displayBadge: sku.badge,
        guaranteeText: isRepairCategory ? '48-Hour Re-work Guarantee' : 'Pay After Work • Aadhaar-Verified',
        displayDescription: isHi ? sku.descriptionHi : sku.description,
      };
    }

    if (freq === 'weekly') {
      const originalTotal = sku.price * 7;
      const weeklyPrice = Math.round(originalTotal * 0.85);
      return {
        ...sku,
        displayPrice: weeklyPrice,
        originalPrice: originalTotal,
        unitSuffix: '/ 7 days',
        displayBadge: 'Weekly (-15%)',
        guaranteeText: '48-Hour Re-work & Support',
        displayDescription: isHi
          ? 'लगातार 7 दिनों के लिए दैनिक सेवा पैकेज (-15% छूट)। आधार-सत्यापित मददगार के साथ।'
          : 'Daily service for 7 consecutive days (15% off daily rate) with Aadhaar-verified Deoria support.',
      };
    }

    // Monthly (25 working days at 35% off)
    const originalMonthly = sku.price * 25;
    const monthlyPrice = Math.round(originalMonthly * 0.65);
    return {
      ...sku,
      displayPrice: monthlyPrice,
      originalPrice: originalMonthly,
      unitSuffix: '/ 25 days',
      displayBadge: 'Monthly (-35%)',
      guaranteeText: '48-Hour Re-work & Direct Support',
      displayDescription: isHi
        ? 'पूरे महीने की सदस्यता (25 कार्य दिवस, 35% बचत)। आधार-सत्यापित मददगार और सीधा सपोर्ट।'
        : 'Full month subscription (25 working days, 35% off daily rate) with an Aadhaar-verified helper.',
    };
  }, [isSubscriptionCategory, isRepairCategory, isHi]);

  // Available Workers
  const filteredWorkers = useMemo(() => {
    return workers.filter((w) => {
      if (catalogMode === 'verified_only') {
        const isVer = w.verification_status === 'verified' && (w.verified === true || w.is_verified === true);
        if (!isVer) return false;
      }
      if (!w.online) return false;
      if (w.service !== activeCategoryId) return false;

      const selectedLower = city.toLowerCase().trim();
      const selectedIsDeoria = isDeoriaLocation(city);
      const workerCityLower = (w.city || 'deoria').toLowerCase().trim();
      const workerAreaLower = (w.primary_area || w.area || '').toLowerCase().trim();
      const workerServiceable = Array.isArray(w.serviceable_areas)
        ? w.serviceable_areas.map((a) => a.toLowerCase().trim())
        : [];

      const isAllDeoria =
        selectedIsDeoria &&
        (!selectedLower ||
          selectedLower.includes('all areas') ||
          selectedLower.includes('all deoria') ||
          selectedLower === 'deoria');

      if (isAllDeoria) {
        return workerCityLower.includes('deoria') || isDeoriaLocation(workerAreaLower);
      }

      if (selectedLower.includes('coming soon')) {
        const cleanComingSoon = selectedLower.replace(' (coming soon)', '').trim();
        return workerCityLower === cleanComingSoon;
      }

      const matchesPrimary =
        Boolean(workerAreaLower) &&
        (workerAreaLower === selectedLower ||
          workerAreaLower.includes(selectedLower) ||
          selectedLower.includes(workerAreaLower) ||
          (selectedIsDeoria && (workerAreaLower.includes('all areas') || workerAreaLower === 'deoria')));

      const matchesServiceable = workerServiceable.some(
        (srvArea) =>
          srvArea === selectedLower ||
          srvArea.includes(selectedLower) ||
          selectedLower.includes(srvArea) ||
          (selectedIsDeoria && (srvArea.includes('all areas') || srvArea === 'deoria'))
      );

      return matchesPrimary || matchesServiceable || (!selectedIsDeoria && workerCityLower === selectedLower);
    });
  }, [workers, city, activeCategoryId, catalogMode]);

  // Workers enriched with locality-to-locality distance info and sorted nearest-first
  const displayedWorkers = useMemo(() => {
    const selectedLower = (city || '').toLowerCase().trim();
    const isAllAreas =
      !selectedLower ||
      selectedLower.includes('all areas') ||
      selectedLower.includes('all deoria') ||
      selectedLower === 'deoria';

    const list = filteredWorkers.map((w) => {
      const distInfo = getLocalityDistanceInfo(city, w.primary_area || w.area);
      return { worker: w, distInfo };
    });

    if (!isAllAreas) {
      list.sort((a, b) => {
        // Nearest distance first
        if (a.distInfo.distanceKm !== null && b.distInfo.distanceKm !== null) {
          if (a.distInfo.distanceKm !== b.distInfo.distanceKm) {
            return a.distInfo.distanceKm - b.distInfo.distanceKm;
          }
        } else if (a.distInfo.distanceKm !== null) {
          return -1;
        } else if (b.distInfo.distanceKm !== null) {
          return 1;
        }
        // Secondary sort: rating DESC, then jobs DESC
        if ((b.worker.rating || 5.0) !== (a.worker.rating || 5.0)) {
          return (b.worker.rating || 5.0) - (a.worker.rating || 5.0);
        }
        return (b.worker.jobs || 0) - (a.worker.jobs || 0);
      });
    }

    return list;
  }, [filteredWorkers, city]);

  // Cart calculations
  const skuTotal = useMemo(() => {
    return Object.entries(selectedSkus).reduce((acc, [skuId, qty]) => {
      const sku = categorySkus.find((s) => s.id === skuId);
      if (!sku) return acc;
      const adjusted = getAdjustedSku(sku, planFrequency);
      return acc + adjusted.displayPrice * qty;
    }, 0);
  }, [selectedSkus, categorySkus, planFrequency, getAdjustedSku]);

  const partsTotal = useMemo(() => {
    return Object.entries(selectedParts).reduce((acc, [partId, qty]) => {
      const part = categoryParts.find((p) => p.id === partId);
      return acc + (part ? part.mrp * qty : 0);
    }, 0);
  }, [selectedParts, categoryParts]);

  const totalCartCount =
    Object.values(selectedSkus).reduce((a, b) => a + b, 0) +
    Object.values(selectedParts).reduce((a, b) => a + b, 0);

  const serviceCartSubtotal = skuTotal + partsTotal;
  const isMonthlyPlan = isSubscriptionCategory && planFrequency === 'monthly';
  const cartPlatformFee = totalCartCount > 0 ? getPlatformFee(serviceCartSubtotal, false, isMonthlyPlan) : 0;
  const grandTotal = serviceCartSubtotal + cartPlatformFee;

  const handlePlanFrequencyChange = (nextFreq: PlanFrequency) => {
    setPlanFrequency(nextFreq);
    if (nextFreq === 'monthly') {
      // Clamp quantities to 1 package so switching to Monthly never stacks multiple single-visit quantities
      setSelectedSkus((prev) => {
        const clamped: Record<string, number> = {};
        for (const [id, q] of Object.entries(prev)) {
          if (q > 0) clamped[id] = 1;
        }
        return clamped;
      });
    }
  };

  const handleAddSku = (id: string) => {
    const maxQty = isSubscriptionCategory && planFrequency === 'monthly' ? 1 : 10;
    setSelectedSkus((prev) => ({
      ...prev,
      [id]: Math.min(maxQty, (prev[id] || 0) + 1),
    }));
  };

  const handleRemoveSku = (id: string) => {
    setSelectedSkus((prev) => {
      const cur = prev[id] || 0;
      if (cur <= 1) {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      }
      return { ...prev, [id]: cur - 1 };
    });
  };

  const handleAddPart = (id: string) => {
    setSelectedParts((prev) => ({ ...prev, [id]: (prev[id] || 0) + 1 }));
  };

  const handleRemovePart = (id: string) => {
    setSelectedParts((prev) => {
      const cur = prev[id] || 0;
      if (cur <= 1) {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      }
      return { ...prev, [id]: cur - 1 };
    });
  };

  const handleViewProfile = (worker: Worker) => {
    setSelectedWorker(worker);
    setView('worker-profile');
  };

  const handleRequestPreferredHelper = (worker: Worker) => {
    setPreferredHelper(worker);
    showToast(`✓ Preferred Helper Selected: ${toTitleCase(worker.name)}`, 'success');
    if (totalCartCount > 0) {
      setShowCartCheckout(true);
    } else {
      setActiveTab('rate_card');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const Icon = categoryData.icon;
  const cfgStatuses = getPlatformCatalogConfig().statuses;

  const categoryFaqs = [
    {
      q: isHi
        ? `${categoryData.title} की दरें कैसे तय होती हैं?`
        : `How does ${categoryData.title} fixed rate-card pricing work?`,
      a: isHi
        ? `${categoryData.title} के लिए सभी टास्क ₹${categoryData.startingPrice} से शुरू होकर स्पष्ट फिक्स्ड रेट-कार्ड में दिखते हैं (हाउस मेड व सफाई टास्क ₹119–₹299)। हर सेवा के अंदर 'What is Included?' में कार्य का पूरा विवरण है — घर पहुंचने पर कोई मोलभाव नहीं।`
        : `Every task under ${categoryData.title} has an upfront fixed rate starting from ₹${categoryData.startingPrice}${activeCategoryId === 'cleaner' ? ' (₹119–₹299 across daily utensil wash, sweeping/mopping, bathroom scrub & kitchen degreasing)' : ''}. Tap "What is Included?" on any task card to inspect scope before booking.`,
    },
    {
      q: isHi
        ? 'बुकिंग शुल्क और सीधे मददगार भुगतान (0% कमीशन) कैसे काम करते हैं?'
        : 'How do the ₹29+ booking fee and 0% helper commission work?',
      a: isHi
        ? 'स्लॉट कन्फर्म करने के लिए केवल ₹29–₹199 का छोटा टियर बुकिंग शुल्क (या पहली बुकिंग पर MADADDO कोड से ₹0) ऑनलाइन दें। काम पूरा होने के बाद सेवा शुल्क का 100% सीधे मददगार को नकद या UPI से दें — 0% कमीशन।'
        : 'Pay only the tiered booking fee online (from ₹29, or ₹0 on your first booking with code MADADDO) to confirm dispatch. Once work is finished, pay 100% of the service charge directly to your helper via Cash or helper UPI with 0% commission deducted.',
    },
    {
      q: isHi
        ? 'क्या हर मददगार सत्यापित होता है और OTP सुरक्षा मिलती है?'
        : 'Are helpers verified and protected with Start/End OTPs?',
      a: isHi
        ? 'हां। प्रत्येक मददगार सहमति-आधारित आधार KYC जांच पूरी करने के बाद ही ऑनलाइन होता है। बुकिंग स्वीकार होने तक फोन नंबर सुरक्षित रहता है और विज़िट के समय स्टार्ट व एंड OTP सत्यापन होता है।'
        : 'Yes. Every helper completes consent-based Aadhaar KYC verification before onboarding. Contact details stay masked until helper acceptance, and every visit uses Start & End OTP verification.',
    },
    {
      q: isHi
        ? `यदि ${cleanArea} में अभी मददगार उपलब्ध न हों या री-वर्क की ज़रूरत हो तो क्या होगा?`
        : `What if helpers are not live in ${cleanArea} yet or I need 48-hour support?`,
      a: isHi
        ? `यदि ${cleanArea} में कोई सेवा अभी 'Coming soon' है तो आप 'Notify Me' से वेटलिस्ट अलर्ट पा सकते हैं। सक्रिय बुकिंग में काम पूरा होने के 48 घंटे के भीतर समस्या होने पर My Bookings या हेल्प डेस्क से निःशुल्क री-वर्क सहायता मिलती है।`
        : `If this category shows Coming soon in ${cleanArea}, tap Notify Me When Live to join the area launch waitlist. For completed bookings, our Support Help Desk coordinates 48-hour re-work assistance at zero extra booking fee.`,
    },
  ];

  return (
    <div className="pb-24 md:pb-36 max-w-6xl mx-auto px-3 sm:px-6 py-3 md:py-6 animate-fade-in w-full max-w-full overflow-x-hidden">
      {/* Header Back & Location */}
      <div className="flex items-center justify-between gap-2 mb-2.5 md:mb-4 min-w-0">
        <button
          onClick={() => setView('home')}
          className="btn-ghost flex items-center gap-1.5 sm:gap-2 text-slate-600 px-2 sm:px-3 shrink-0"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" />
          <span className="text-xs sm:text-sm">{isHi ? 'होम पर वापस' : 'Back'}<span className="hidden sm:inline">{isHi ? '' : ' to Home'}</span></span>
        </button>
        <span className="text-xs sm:text-sm font-bold text-slate-600 flex items-center gap-1.5 bg-white border border-slate-200 px-2.5 sm:px-3 py-1.5 rounded-xl shadow-xs min-w-0 max-w-[58%]">
          <MapPin className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-brand-600 shrink-0" />
          <span className="truncate">
            {city === 'Deoria (All Areas)' ? (
              <>
                <span className="sm:hidden">All Deoria</span>
                <span className="hidden sm:inline">Deoria (All Areas)</span>
              </>
            ) : (
              city
            )}
          </span>
        </span>
      </div>

      {/* Category Switcher Strip (direct route friendly) */}
      <nav aria-label="Service categories" className="flex items-center gap-1.5 md:gap-2 overflow-x-auto no-scrollbar pb-2 md:pb-3 mb-2.5 md:mb-3">
        {SERVICES.filter((s) => (cfgStatuses[s.id] || 'coming_soon') !== 'hidden').map((s) => {
          const selected = s.id === activeCategoryId;
          const isCatLive =
            (cfgStatuses[s.id] || 'coming_soon') === 'live' &&
            !areaAvailability.isComingSoonArea;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => handleSwitchCategory(s.id)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 min-h-[40px] text-xs font-bold whitespace-nowrap border transition-all cursor-pointer shrink-0 ${
                selected
                  ? 'bg-brand-700 text-white border-brand-700 shadow-xs'
                  : 'bg-white text-brand-700 border-[#E5E2D8] hover:bg-[#FAF9F5]'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                  selected
                    ? 'bg-accent-300'
                    : isCatLive
                    ? 'bg-teal-600'
                    : 'bg-accent-400'
                }`}
              />
              <span>{s.title}</span>
            </button>
          );
        })}
      </nav>

      {/* Premium Hero Banner */}
      <div
        className={`rounded-2xl md:rounded-3xl bg-gradient-to-br ${categoryData.accent} p-4 md:p-10 text-white shadow-elevated relative overflow-hidden mb-4 md:mb-6 w-full max-w-full flex items-center justify-between gap-6`}
      >
        <div className="absolute right-0 top-0 opacity-15 pointer-events-none overflow-hidden">
          <Icon className="w-28 h-28 md:w-56 md:h-56 transform translate-x-4 -translate-y-4" />
        </div>
        <div className="relative z-10 max-w-2xl min-w-0">
          <div className="flex items-center gap-1.5 md:gap-2 mb-2 md:mb-3 overflow-x-auto no-scrollbar flex-nowrap md:flex-wrap">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 md:px-3 py-0.5 md:py-1 text-[10px] md:text-xs font-extrabold border whitespace-nowrap shrink-0 ${
                isBookingLiveInSelectedArea
                  ? 'bg-teal-600/90 text-white border-teal-300/60'
                  : 'bg-accent-400 text-brand-950 border-accent-200'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isBookingLiveInSelectedArea ? 'bg-white animate-pulse' : 'bg-brand-950'
                }`}
              />
              {isBookingLiveInSelectedArea ? (
                <>
                  <span className="md:hidden">{isHi ? `${mobileAreaLabel} में लाइव` : `Live in ${mobileAreaLabel}`}</span>
                  <span className="hidden md:inline">{isHi ? `${cleanArea} में लाइव` : `Live now in ${cleanArea}`}</span>
                </>
              ) : (
                <>
                  <span className="md:hidden">{isHi ? `${mobileAreaLabel} • जल्द` : `Soon • ${mobileAreaLabel}`}</span>
                  <span className="hidden md:inline">{isHi ? `${cleanArea} में जल्द आ रहा है` : `Coming soon in ${cleanArea}`}</span>
                </>
              )}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/20 backdrop-blur-md px-2.5 md:px-3 py-0.5 md:py-1 text-[10px] md:text-xs font-bold text-white border border-white/25 whitespace-nowrap shrink-0">
              <ShieldCheck className="h-3 w-3 md:h-3.5 md:w-3.5 text-emerald-300 shrink-0" />
              <span className="md:hidden">{isHi ? 'आधार सत्यापित' : 'Aadhaar Verified'}</span>
              <span className="hidden md:inline">{isHi ? 'हर मददगार आधार-सत्यापित' : 'Aadhaar-verified helpers'}</span>
            </span>
            <span className="shrink-0">
              <AadhaarVerifyExplainer isHi={isHi} dark />
            </span>
          </div>
          <h1 className="font-display text-xl md:text-4xl font-black tracking-tight text-white leading-tight">
            {categoryData.title}
          </h1>
          <p className="mt-1 md:mt-2 text-white/95 text-xs md:text-sm leading-snug md:leading-relaxed font-medium line-clamp-2 md:line-clamp-none">
            {isHi
              ? `₹${categoryData.startingPrice} से शुरू फिक्स्ड रेट-कार्ड • ₹29+ बुकिंग शुल्क • काम के बाद 0% कमीशन के साथ सीधे मददगार को भुगतान।`
              : `${categoryData.description} Starting from ${activeCategoryId === 'cleaner' ? '₹119–₹299' : `₹${categoryData.startingPrice}`} • ₹29+ booking fee • 0% helper commission.`}
          </p>
        </div>

        {categoryData.iconImage && (
          <div className="relative z-10 hidden sm:grid h-24 w-24 md:h-28 md:w-28 place-items-center rounded-3xl bg-white/95 border-2 border-white/60 shadow-2xl p-2 overflow-hidden shrink-0">
            <img
              src={categoryData.iconImage}
              alt={categoryData.title}
              width={181}
              height={194}
              loading="eager"
              decoding="async"
              className="h-full w-full object-contain mix-blend-multiply icon-3d-blend bg-transparent"
            />
          </div>
        )}
      </div>

      {/* COMING SOON AREA GATE BANNER */}
      {!checkingArea && !isBookingLiveInSelectedArea && (
        <div className="mb-4 md:mb-6 rounded-2xl border border-accent-300 bg-accent-50/90 p-3.5 md:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 md:gap-4 shadow-xs animate-fade-in">
          <div className="flex items-start gap-3">
            <div className="grid h-9 w-9 md:h-12 md:w-12 shrink-0 place-items-center rounded-xl bg-accent-400 text-brand-950 shadow-xs">
              <Sparkles className="h-4 w-4 md:h-5 md:w-5" />
            </div>
            <div>
              <div className="hidden md:inline-flex items-center gap-1.5 rounded-full bg-accent-100 border border-accent-200 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-accent-800 mb-1">
                <span>Coming Soon in {cleanArea}</span>
              </div>
              <h2 className="font-display font-black text-brand-700 text-xs sm:text-base leading-snug">
                {isHi
                  ? `${cleanArea} में ${categoryData.title} सेवा जल्द शुरू हो रही है!`
                  : `Verified ${categoryData.title}s are Launching Soon in ${cleanArea}!`}
              </h2>
              <p className="mt-0.5 text-[11px] md:text-xs text-slate-700 leading-snug md:leading-relaxed max-w-xl">
                {isHi
                  ? `वर्तमान में ${cleanArea} में कोई सत्यापित कारीगर ऑनलाइन नहीं है। बुकिंग अस्थायी रूप से अक्षम है।`
                  : `No verified helpers online in ${cleanArea} yet. Tap below to get alerted at launch!`}
              </p>
            </div>
          </div>
          <button
            onClick={() => setShowNotifyModal(true)}
            className="btn bg-brand-600 hover:bg-brand-700 text-white font-bold py-2 md:py-2.5 px-4 min-h-[40px] md:min-h-[44px] text-xs rounded-xl shadow-soft shrink-0 self-start sm:self-auto flex items-center gap-1.5 active:scale-95 transition-transform"
          >
            <Bell className="h-3.5 w-3.5 md:h-4 md:w-4" />
            <span>{isHi ? 'लॉन्च पर मुझे सूचित करें' : 'Notify Me When Live'}</span>
          </button>
        </div>
      )}

      {/* SUB-TABS: Rate Card vs Verified Local Helpers vs Spare Parts */}
      <div className="flex flex-wrap sm:flex-nowrap border-b border-slate-200 mb-4 md:mb-6 gap-1.5 sm:gap-4 w-full max-w-full">
        <button
          onClick={() => setActiveTab('rate_card')}
          className={`pb-2.5 sm:pb-3 px-2.5 sm:px-3 text-xs sm:text-sm font-extrabold flex items-center gap-1.5 border-b-2 transition-all cursor-pointer ${
            activeTab === 'rate_card'
              ? 'border-brand-600 text-brand-700'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          {isRepairCategory ? <Wrench className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" /> : <Sparkles className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />}
          <span className="sm:hidden">{isHi ? 'रेट कार्ड' : 'Rate Card'}</span>
          <span className="hidden sm:inline">{isHi ? 'मानक रेट कार्ड व टास्क मेन्यू' : 'Standard Rate Card & Tasks'}</span>
          <span className="rounded-full bg-brand-100 text-brand-800 text-[10px] px-1.5 py-0.5">
            {categorySkus.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('workers')}
          className={`pb-2.5 sm:pb-3 px-2.5 sm:px-3 text-xs sm:text-sm font-extrabold flex items-center gap-1.5 border-b-2 transition-all cursor-pointer ${
            activeTab === 'workers'
              ? 'border-brand-600 text-brand-700'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
          <span className="sm:hidden">
            {isHi
              ? (isRepairCategory ? 'सत्यापित कारीगर' : 'सत्यापित सहायक')
              : (isRepairCategory ? 'Verified Pros' : 'Verified Helpers')}
          </span>
          <span className="hidden sm:inline">
            {isHi
              ? (isRepairCategory ? 'सत्यापित कारीगर सूची' : 'सत्यापित सहायक सूची')
              : (isRepairCategory ? 'Verified Local Pros' : 'Verified Local Helpers')}
          </span>
          <span className="rounded-full bg-emerald-100 text-emerald-800 text-[10px] px-1.5 py-0.5">
            {filteredWorkers.length}
          </span>
        </button>

        {categoryParts.length > 0 && (
          <button
            onClick={() => setActiveTab('parts')}
            className={`pb-2.5 sm:pb-3 px-2.5 sm:px-3 text-xs sm:text-sm font-extrabold flex items-center gap-1.5 border-b-2 transition-all cursor-pointer ${
              activeTab === 'parts'
                ? 'border-brand-600 text-brand-700'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <Store className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
            <span className="sm:hidden">{isHi ? 'स्पेयर पार्ट्स' : 'Spare Parts'}</span>
            <span className="hidden sm:inline">{isHi ? 'असली हार्डवेयर स्टोर स्पेयर पार्ट्स' : 'Genuine Store Spare Parts'}</span>
            <span className="rounded-full bg-amber-100 text-amber-800 text-[10px] px-1.5 py-0.5">
              MRP
            </span>
          </button>
        )}
      </div>

      {/* TAB 1: STANDARDIZED RATE CARD & MENU */}
      {activeTab === 'rate_card' && (
        <div className="space-y-4">
          {preferredHelper && preferredHelper.service === activeCategoryId && (
            <div className="rounded-2xl bg-emerald-50 border border-emerald-300 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs shadow-xs">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <span className="font-extrabold text-emerald-950 truncate">
                  ✓ Preferred Helper Selected: {toTitleCase(preferredHelper.name)}
                </span>
                <span className="text-[11px] text-emerald-700 font-semibold hidden sm:inline">
                  • Add tasks below (from ₹{categoryData.startingPrice})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPreferredHelper(null)}
                className="text-[11px] font-bold text-emerald-800 hover:text-emerald-950 underline shrink-0 cursor-pointer"
              >
                Clear Helper
              </button>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 md:gap-3">
            <div>
              <h2 className="font-display text-base md:text-lg font-black text-slate-950">
                {isHi ? 'फिक्स्ड रेट टास्क मेन्यू' : 'Transparent Fixed-Price Rate Card'}
              </h2>
              <p className="hidden md:block text-xs text-slate-500">
                {isHi
                  ? 'पहले से तय दरें। कोई गुप्त शुल्क या घर पहुँचकर मोलभाव नहीं।'
                  : 'Upfront task prices starting from ₹119. No hourly ambiguity or on-site haggling.'}
              </p>
            </div>

            {/* Compact Single-Row Segmented Frequency Selector (1x / Weekly -15% / Monthly -35%) */}
            {isSubscriptionCategory && (
              <div className="p-1 bg-slate-100 rounded-2xl grid grid-cols-3 items-center gap-1 border border-slate-200 self-start sm:self-auto w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => handlePlanFrequencyChange('one_time')}
                  className={`py-1.5 px-2 sm:px-3.5 rounded-xl text-[11px] sm:text-xs font-bold transition-all whitespace-nowrap flex items-center justify-center cursor-pointer ${
                    planFrequency === 'one_time'
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {isHi ? '1x' : '1x'}
                </button>
                <button
                  type="button"
                  onClick={() => handlePlanFrequencyChange('weekly')}
                  className={`py-1.5 px-2 sm:px-3 rounded-xl text-[11px] sm:text-xs font-bold transition-all whitespace-nowrap flex items-center justify-center gap-1 cursor-pointer ${
                    planFrequency === 'weekly'
                      ? 'bg-brand-600 text-white shadow-soft'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>{isHi ? 'Weekly' : 'Weekly'}</span>
                  <span className={`text-[9px] font-extrabold px-1.5 py-0.2 rounded-full whitespace-nowrap ${
                    planFrequency === 'weekly' ? 'bg-amber-300 text-slate-950' : 'bg-emerald-100 text-emerald-800'
                  }`}>
                    -15%
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePlanFrequencyChange('monthly')}
                  className={`py-1.5 px-2 sm:px-3 rounded-xl text-[11px] sm:text-xs font-bold transition-all whitespace-nowrap flex items-center justify-center gap-1 cursor-pointer ${
                    planFrequency === 'monthly'
                      ? 'bg-brand-600 text-white shadow-soft'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>{isHi ? 'Monthly' : 'Monthly'}</span>
                  <span className={`text-[9px] font-extrabold px-1.5 py-0.2 rounded-full whitespace-nowrap ${
                    planFrequency === 'monthly' ? 'bg-amber-300 text-slate-950' : 'bg-emerald-100 text-emerald-800'
                  }`}>
                    -35%
                  </span>
                </button>
              </div>
            )}
          </div>

          <div className={`grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4 ${totalCartCount > 0 ? 'pb-28 md:pb-32' : 'pb-6 md:pb-10'}`}>
            {categorySkus.map((sku) => {
              const adjustedSku = getAdjustedSku(sku, planFrequency);
              const qty = selectedSkus[sku.id] || 0;
              const isExpanded = expandedSku === sku.id;
              const compactUnit = adjustedSku.unitSuffix
                ? adjustedSku.unitSuffix.toLowerCase().startsWith('per ')
                  ? `/ ${adjustedSku.unitSuffix.slice(4).toLowerCase()}`
                  : adjustedSku.unitSuffix
                : '';

              return (
                <div
                  key={sku.id}
                  className={`card p-3.5 md:p-5 flex flex-col justify-between transition-all ${
                    qty > 0 ? 'border-brand-500 ring-2 ring-brand-200 bg-brand-50/20' : 'hover:border-slate-300'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        {adjustedSku.displayBadge && (
                          <span className="hidden md:inline-block badge bg-amber-100 text-amber-900 font-extrabold text-[10px] px-2 py-0.5 mb-1.5">
                            {adjustedSku.displayBadge}
                          </span>
                        )}
                        <h3 className="font-display font-extrabold text-slate-950 text-[15px] md:text-base leading-snug">
                          {isHi ? adjustedSku.titleHi : adjustedSku.title}
                        </h3>
                        <div className="flex items-center gap-2 mt-0.5 md:mt-1 text-[11px] md:text-xs text-slate-500 md:text-slate-600">
                          <span className="flex items-center gap-1">
                            <Clock className="h-3 w-3 md:h-3.5 md:w-3.5 text-slate-400 md:text-slate-500" />
                            {adjustedSku.timeEstimateMins} mins
                          </span>
                          <span className="hidden md:inline">•</span>
                          <span className="hidden md:inline text-emerald-700 font-semibold">{adjustedSku.guaranteeText}</span>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        {adjustedSku.originalPrice && (
                          <span className="block text-[10px] md:text-[11px] text-slate-500 md:text-slate-600 line-through font-bold leading-none mb-0.5">
                            ₹{adjustedSku.originalPrice}
                          </span>
                        )}
                        <div className="flex items-baseline justify-end gap-1 md:block">
                          <span className="font-display text-xl md:text-2xl font-black text-slate-950 leading-none">
                            ₹{adjustedSku.displayPrice}
                          </span>
                          {compactUnit && (
                            <span className="text-[11px] md:block md:text-[10px] text-slate-500 md:text-slate-600 font-semibold md:font-bold md:uppercase md:mt-0.5">
                              <span className="md:hidden">{compactUnit}</span>
                              <span className="hidden md:inline">{adjustedSku.unitSuffix}</span>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <p className="mt-1.5 md:mt-2 text-xs text-slate-600 leading-snug md:leading-relaxed line-clamp-2 md:line-clamp-none">
                      {adjustedSku.displayDescription}
                    </p>
                  </div>

                  {/* Clean Action Row (What's Included + Add to Bill) */}
                  <div className="mt-3 pt-2.5 md:mt-4 md:pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setExpandedSku(isExpanded ? null : sku.id)}
                      className="text-xs md:text-[11px] font-bold text-brand-600 hover:text-brand-800 inline-flex items-center gap-1 py-1 cursor-pointer"
                    >
                      <span>{isExpanded ? 'Hide Details' : 'What is Included?'}</span>
                      {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    </button>

                    {!checkingArea && !isBookingLiveInSelectedArea ? (
                      <button
                        onClick={() => setShowNotifyModal(true)}
                        className="btn bg-amber-500 hover:bg-amber-400 text-slate-950 py-2 md:py-2.5 px-3.5 md:px-4 text-xs font-bold rounded-xl shadow-soft min-h-[40px] md:min-h-[44px] flex items-center gap-1.5 active:scale-95 shrink-0"
                      >
                        <Bell className="h-3.5 w-3.5" />
                        <span>Notify When Live</span>
                      </button>
                    ) : qty === 0 ? (
                      <button
                        onClick={() => handleAddSku(sku.id)}
                        className="btn-primary py-2 md:py-2.5 px-4 md:px-5 text-xs font-bold rounded-xl shadow-soft min-h-[40px] active:scale-95 shrink-0"
                      >
                        + Add to Bill
                      </button>
                    ) : (
                      <div className="flex items-center gap-2 bg-brand-50 border border-brand-200 p-1 rounded-xl shrink-0">
                        <button
                          onClick={() => handleRemoveSku(sku.id)}
                          className="h-8 w-8 sm:h-7 sm:w-7 rounded-lg bg-white text-brand-700 font-bold flex items-center justify-center hover:bg-brand-100 shadow-xs active:scale-90 transition-transform"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="font-bold text-brand-900 text-sm px-2 select-none">
                          {isSubscriptionCategory && planFrequency === 'monthly' ? '1 Pkg' : qty}
                        </span>
                        <button
                          onClick={() => handleAddSku(sku.id)}
                          disabled={
                            (isSubscriptionCategory && planFrequency === 'monthly' && qty >= 1) ||
                            qty >= 10
                          }
                          className="h-8 w-8 sm:h-7 sm:w-7 rounded-lg bg-brand-600 text-white font-bold flex items-center justify-center hover:bg-brand-700 disabled:opacity-40 disabled:cursor-not-allowed shadow-xs active:scale-90 transition-transform"
                          aria-label="Increase quantity"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {isExpanded && (
                    <div className="mt-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs animate-scale-in">
                      <div>
                        <span className="font-bold text-slate-800 block text-[11px] uppercase tracking-wider text-emerald-800">
                          ✓ Included:
                        </span>
                        <ul className="mt-1 space-y-0.5 text-slate-600 text-[11px]">
                          {sku.included.map((inc, i) => (
                            <li key={i} className="flex items-center gap-1.5">
                              <CheckCircle2 className="h-3 w-3 text-emerald-600 shrink-0" />
                              <span>{inc}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {sku.excluded.length > 0 && (
                        <div className="pt-1.5 border-t border-slate-200">
                          <span className="font-bold text-slate-800 block text-[11px] uppercase tracking-wider text-rose-800">
                            ✕ Excluded:
                          </span>
                          <ul className="mt-1 space-y-0.5 text-slate-600 text-[11px]">
                            {sku.excluded.map((exc, i) => (
                              <li key={i}>• {exc}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: VERIFIED LOCAL PROS / HELPERS */}
      {activeTab === 'workers' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-black text-slate-950">
              {isRepairCategory ? `Verified ${categoryData.title}s` : `Verified ${categoryData.title} Helpers`} in {city} ({displayedWorkers.length})
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <span className="badge bg-emerald-50 text-emerald-800 font-bold border border-emerald-200">
                Aadhaar Verified
              </span>
              <AadhaarVerifyExplainer isHi={isHi} />
            </div>
          </div>

          {displayedWorkers.length === 0 ? (
            <div className="card p-10 text-center bg-slate-50 border border-slate-200">
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-slate-200 text-slate-500 mb-3">
                <Icon className="h-7 w-7" />
              </div>
              <h3 className="font-bold text-base text-slate-900">
                No individual helper profiles in {city} yet.
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                You can still book any task from our Standard Rate Card with fast local Aadhaar-verified dispatch!
              </p>
              <button
                onClick={() => setActiveTab('rate_card')}
                className="btn-primary mt-4 py-2 px-5 text-xs font-bold"
              >
                View Rate Card Menu
              </button>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {displayedWorkers.map(({ worker: w, distInfo }) => {
                const isVerified =
                  w.verification_status === 'verified' &&
                  (w.verified === true || w.is_verified === true);
                const helperName = toTitleCase(w.name, 'Service Partner');
                const helperIsNew = isNewHelper(w);
                return (
                  <div
                    key={w.id}
                    className="card-hover p-5 flex flex-col justify-between group bg-white border border-slate-200/90 rounded-2xl shadow-xs"
                  >
                    <div className="flex items-start gap-3.5">
                      <div
                        className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl ${w.avatarColor} text-white font-extrabold text-lg shadow-soft`}
                      >
                        {helperName.charAt(0)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <h3 className="font-display font-extrabold text-slate-950 text-base flex items-center gap-1.5 group-hover:text-brand-600 transition-colors truncate">
                          <span>{helperName}</span>
                          {isVerified && <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />}
                        </h3>

                        {/* Locality Distance Badge */}
                        <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                          {distInfo.isSameLocality ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 shadow-2xs">
                              {distInfo.displayLabel}
                            </span>
                          ) : distInfo.distanceKm !== null ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-800 border border-blue-200 shadow-2xs">
                              {distInfo.displayLabel}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
                              <MapPin className="h-3 w-3 text-slate-600 shrink-0" />
                              {distInfo.displayLabel}
                            </span>
                          )}
                        </div>

                        <div className="mt-2 flex items-center gap-2.5 text-xs font-semibold">
                          {helperIsNew ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 text-sky-800 border border-sky-200 px-2.5 py-0.5 text-[11px] font-bold">
                              ✨ New Helper
                            </span>
                          ) : (
                            <>
                              <span className="flex items-center gap-1 text-amber-500">
                                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                                {w.rating}
                              </span>
                              <span className="text-emerald-700 font-bold">{w.jobs} Jobs</span>
                            </>
                          )}
                        </div>
                        {isRepairCategory && w.kyc?.kendraGuarantorName ? (
                          <p className="text-[11px] text-emerald-800 font-medium mt-1">
                            ✓ Verified Partner Store: {w.kyc.kendraGuarantorName}
                          </p>
                        ) : isVerified ? (
                          <p className="text-[11px] text-emerald-800 font-medium mt-1 flex items-center gap-1">
                            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 inline shrink-0" />
                            <span>Aadhaar-Verified Domestic Helper</span>
                          </p>
                        ) : (
                          <p className="text-[11px] text-amber-800 font-medium mt-1 flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-amber-600 inline shrink-0" />
                            <span>KYC Review In Progress</span>
                          </p>
                        )}
                        <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-600 font-medium">
                          <Lock className="h-3 w-3 text-slate-500 shrink-0" />
                          <span>Phone revealed on booking</span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                      <div>
                        <span className="text-[10px] text-slate-600 uppercase font-bold block">
                          Task Rate Card
                        </span>
                        <span className="font-extrabold text-slate-900 text-sm">From ₹{categoryData.startingPrice}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleViewProfile(w)}
                          className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 underline px-1 py-1 cursor-pointer"
                        >
                          Bio
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRequestPreferredHelper(w)}
                          className="btn bg-brand-600 hover:bg-brand-500 text-white font-bold py-2 px-3 text-xs rounded-xl shadow-xs flex items-center gap-1.5 cursor-pointer active:scale-95 transition-transform"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>Request Preferred Helper</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: GENUINE HARDWARE STORE SPARE PARTS (EXCLUSIVE MADADMITRA EDGE) */}
      {activeTab === 'parts' && categoryParts.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-black text-slate-950">
                {isHi ? 'असली हार्डवेयर स्टोर स्पेयर पार्ट्स' : 'Genuine Hardware Store Spare Parts (MRP)'}
              </h2>
              <p className="text-xs text-slate-500">
                {isHi
                  ? 'स्थानीय हार्डवेयर व्यापारियों से सीधे आधिकारिक MRP पर। कोई अवैध कमीशन या नकली माल नहीं।'
                  : 'Billed directly from verified neighborhood hardware stores at official store MRP.'}
              </p>
            </div>
            <span className="badge bg-amber-100 text-amber-900 font-bold border border-amber-300">
              Zero App Markup
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pb-28 sm:pb-32">
            {categoryParts.map((part) => {
              const qty = selectedParts[part.id] || 0;
              return (
                <div
                  key={part.id}
                  className={`card p-5 flex flex-col justify-between transition-all ${
                    qty > 0 ? 'border-amber-400 ring-2 ring-amber-100 bg-amber-50/20' : 'hover:border-slate-300'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="badge bg-slate-100 text-slate-700 font-mono text-[10px] font-bold">
                          {part.brand}
                        </span>
                        <h3 className="font-display font-extrabold text-slate-950 text-base mt-1">
                          {isHi ? part.nameHi : part.name}
                        </h3>
                        <p className="text-[11px] text-slate-600 mt-1 flex items-center gap-1">
                          <Store className="h-3.5 w-3.5 text-amber-700 shrink-0" />
                          <span>{part.hardwareStoreShop}</span>
                        </p>
                        <p className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                          ✓ {part.warranty}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="font-display text-2xl font-black text-slate-950">
                          ₹{part.mrp}
                        </span>
                        <span className="block text-[10px] text-slate-600 uppercase font-bold">Store MRP</span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-[11px] text-emerald-700 font-bold">In-Stock at Local Shop</span>
                    {!checkingArea && !isBookingLiveInSelectedArea ? (
                      <button
                        onClick={() => setShowNotifyModal(true)}
                        className="btn bg-amber-500 hover:bg-amber-400 text-slate-950 py-2.5 px-3.5 text-xs font-bold rounded-xl shadow-soft min-h-[44px] flex items-center gap-1.5 active:scale-95"
                      >
                        <Bell className="h-3.5 w-3.5" />
                        <span>Notify When Live</span>
                      </button>
                    ) : qty === 0 ? (
                      <button
                        onClick={() => handleAddPart(part.id)}
                        className="btn bg-amber-400 hover:bg-amber-300 text-slate-950 py-2.5 px-4 text-xs font-black rounded-xl shadow-soft min-h-[40px] active:scale-95"
                      >
                        + Add Part to Bill
                      </button>
                    ) : (
                      <div className="flex items-center gap-2 bg-amber-50 border border-amber-300 p-1 rounded-xl">
                        <button
                          onClick={() => handleRemovePart(part.id)}
                          className="h-8 w-8 sm:h-7 sm:w-7 rounded-lg bg-white text-slate-900 font-bold flex items-center justify-center hover:bg-amber-100 shadow-xs active:scale-90 transition-transform"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="font-bold text-slate-900 text-sm px-2 select-none">{qty}</span>
                        <button
                          onClick={() => handleAddPart(part.id)}
                          className="h-8 w-8 sm:h-7 sm:w-7 rounded-lg bg-amber-400 text-slate-950 font-bold flex items-center justify-center hover:bg-amber-300 shadow-xs active:scale-90 transition-transform"
                          aria-label="Increase quantity"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* CATEGORY FAQs SECTION */}
      <section className="mt-4 md:mt-2 rounded-2xl md:rounded-3xl border border-slate-200/90 bg-white p-3.5 md:p-7 shadow-xs">
        <div className="flex items-center gap-2 mb-3 md:mb-4">
          <HelpCircle className="h-4 w-4 text-brand-600 shrink-0" />
          <h2 className="font-display text-base md:text-xl font-extrabold text-slate-950">
            {isHi ? `${categoryData.title} — अक्सर पूछे जाने वाले सवाल` : `${categoryData.title} FAQs`}
          </h2>
        </div>

        <div className="divide-y divide-slate-200 border border-slate-200 rounded-2xl overflow-hidden bg-white">
          {categoryFaqs.map((faq, idx) => {
            const isOpen = openFaqIdx === idx;
            return (
              <div key={faq.q}>
                <button
                  type="button"
                  onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="w-full px-3.5 sm:px-5 py-3 md:py-3.5 min-h-[44px] md:min-h-[48px] text-left flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors cursor-pointer"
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
                  <div className="px-3.5 sm:px-5 pb-3.5 md:pb-4 text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {faq.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* STICKY BOTTOM FLOATING BOOKING SUMMARY BAR */}
      {totalCartCount > 0 && isBookingLiveInSelectedArea && (
        <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] sm:bottom-5 inset-x-0 z-40 px-3 sm:px-4 pointer-events-none animate-slide-up">
          <div className="max-w-2xl mx-auto pointer-events-auto">
            <div className="rounded-2xl bg-white/95 backdrop-blur border border-slate-200 text-slate-900 shadow-elevated p-3 sm:p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                <div className="hidden xs:grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 border border-brand-200/80">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs sm:text-sm font-extrabold text-slate-900 leading-snug">
                    {isHi
                      ? `${totalCartCount} ${totalCartCount === 1 ? 'सेवा' : 'सेवाएं'} • ₹${serviceCartSubtotal} काम के बाद मददगार को`
                      : `${totalCartCount} ${totalCartCount === 1 ? 'Task' : 'Tasks'} • ₹${serviceCartSubtotal} to helper after work`}
                  </p>
                  <p className="text-[11px] sm:text-xs font-semibold text-slate-600 mt-0.5 leading-snug">
                    {isHi
                      ? `₹${cartPlatformFee} बुकिंग शुल्क (ऑनलाइन)`
                      : `₹${cartPlatformFee} booking fee`}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowCartCheckout(true)}
                className="btn-primary py-2.5 px-4 sm:px-5 text-xs sm:text-sm font-bold rounded-xl shadow-soft inline-flex items-center gap-1.5 shrink-0 active:scale-95 transition-transform min-h-[44px] whitespace-nowrap cursor-pointer"
              >
                <span>{isHi ? 'बुक करें' : 'Book Now'}</span>
                <ArrowRight className="h-4 w-4 shrink-0" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RATE CARD CHECKOUT & BILL BREAKUP MODAL (STEP BEFORE PAYMENT GATE) */}
      <RateCardCheckoutModal
        open={showCartCheckout}
        onClose={() => setShowCartCheckout(false)}
        serviceId={activeCategoryId}
        serviceTitle={categoryData.title}
        isSubscriptionCategory={isSubscriptionCategory}
        planFrequency={planFrequency}
        onChangeFrequency={handlePlanFrequencyChange}
        skus={categorySkus.map((s) => getAdjustedSku(s, planFrequency))}
        selectedSkus={selectedSkus}
        onAddSku={handleAddSku}
        onRemoveSku={handleRemoveSku}
        parts={categoryParts}
        selectedParts={selectedParts}
        onAddPart={handleAddPart}
        onRemovePart={handleRemovePart}
        preferredHelper={preferredHelper}
        onClearPreferredHelper={() => setPreferredHelper(null)}
        onDispatchConfirmed={(result) => {
          setShowCartCheckout(false);
          setConfirmedDispatchData(result);
          setSelectedSkus({});
          setSelectedParts({});
          setShowRadarModal(true);
        }}
      />

      {/* DISPATCH RADAR SIMULATION MODAL (CONFIRMATION AFTER CHECKOUT) */}
      {showRadarModal && (
        <DispatchRadarModal
          open={showRadarModal}
          onClose={() => {
            setShowRadarModal(false);
            setPreferredHelper(null);
            setConfirmedDispatchData(null);
          }}
          serviceName={categoryData.title}
          serviceCategory={activeCategoryId}
          areaName={confirmedDispatchData?.areaName || preferredHelper?.area || city}
          serviceAmount={
            confirmedDispatchData?.servicesTotal ??
            (serviceCartSubtotal > 0 ? serviceCartSubtotal : categoryData.startingPrice)
          }
          platformFee={
            confirmedDispatchData?.platformFee ??
            (cartPlatformFee > 0 ? cartPlatformFee : getPlatformFee(categoryData.startingPrice, false, isMonthlyPlan))
          }
          totalBill={
            confirmedDispatchData?.totalAmount ??
            (grandTotal > 0 ? grandTotal : (categoryData.startingPrice + getPlatformFee(categoryData.startingPrice, false, isMonthlyPlan)))
          }
          preferredHelper={preferredHelper}
          initialDispatchResult={confirmedDispatchData?.dispatchResult || null}
        />
      )}

      {/* MADAD SURAKSHA POLICY MODAL */}
      {showSurakshaModal && (
        <MadadSurakshaModal
          open={showSurakshaModal}
          onClose={() => setShowSurakshaModal(false)}
        />
      )}

      {/* NOTIFY DEMAND MODAL */}
      <NotifyDemandModal
        open={showNotifyModal}
        onClose={() => setShowNotifyModal(false)}
        area={cleanArea}
        city={areaAvailability.checkedCity}
        serviceCategory={activeCategoryId}
      />
    </div>
  );
}
