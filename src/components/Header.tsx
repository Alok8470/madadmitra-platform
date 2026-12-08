import { useState, useRef, useEffect, useMemo } from 'react';
import {
  MapPin,
  ChevronDown,
  CalendarCheck,
  LogIn,
  Handshake,
  Languages,
  LogOut,
  User,
  ShieldCheck,
  Briefcase,
  Check,
  Sparkles,
  Wallet,
  Navigation,
  Search,
  ExternalLink,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLanguage } from '../context/LanguageContext';
import { DEORIA_AREAS, COMING_SOON_CITIES } from '../data/mockData';
import { updateUserProfileLocation } from '../services/authService';
import { parseAreaAndCity } from '../services/availabilityService';
import { detectAndResolveArea } from '../services/locationService';
import { toTitleCase } from '../utils/formatters';
import type { UserRole } from '../types';

export default function Header() {
  const {
    city,
    setCity,
    view,
    setView,
    currentUser,
    setCurrentUser,
    logout,
    openAuthModal,
    bookings,
    showToast,
  } = useApp();
  const { language, toggleLanguage, t } = useLanguage();

  const [cityOpen, setCityOpen] = useState(false);
  const [citySearch, setCitySearch] = useState('');
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [isLocating, setIsLocating] = useState(false);

  const cityRef = useRef<HTMLDivElement>(null);
  const userRef = useRef<HTMLDivElement>(null);

  const activeBookingsCount = useMemo(() => {
    return bookings.filter(
      (b) => b.status === 'upcoming' || b.status === 'accepted' || b.status === 'in_progress'
    ).length;
  }, [bookings]);

  // Sync locality only when active user ID transitions (login / logout), preserving manual selection
  const lastSyncedUserIdRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const nextUserId = currentUser?.id ?? null;
    if (lastSyncedUserIdRef.current === nextUserId) return;
    lastSyncedUserIdRef.current = nextUserId;

    if (currentUser?.area) {
      setCity(currentUser.area);
    } else if (!currentUser) {
      setCity('Deoria (All Areas)');
    }
  }, [currentUser, setCity]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (cityRef.current && !cityRef.current.contains(e.target as Node)) {
        setCityOpen(false);
      }
      if (userRef.current && !userRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const openAuth = (role: UserRole = 'customer', mode: 'login' | 'signup' = 'login') => {
    openAuthModal(role, mode);
  };

  const handleDetectLocation = async () => {
    setIsLocating(true);
    try {
      const result = await detectAndResolveArea(language);
      setCity(result.area);
      setCityOpen(false);
      setCitySearch('');
      showToast(result.message, result.toastType);

      if (currentUser) {
        const updated = await updateUserProfileLocation(currentUser, result.city, result.area);
        setCurrentUser(updated);
      }
    } catch (err: unknown) {
      console.warn('Geolocation detection error:', err);
      const isHi = language === 'hi';
      const errObj = err as { message?: string; code?: number };
      let errorMsg =
        errObj?.message ||
        (isHi
          ? 'स्थान का पता लगाने में असमर्थ — कृपया मैन्युअल रूप से चुनें।'
          : 'Unable to detect location — please select your area manually.');
      if (errObj?.code === 1 || errObj?.message?.includes('denied')) {
        errorMsg = isHi
          ? 'स्थान अनुमति अस्वीकृत — कृपया मैन्युअल रूप से अपना क्षेत्र चुनें या खोजें।'
          : 'Location permission denied — please select your area manually or type in search.';
      } else if (errObj?.code === 3 || errObj?.message?.includes('timed out')) {
        errorMsg = isHi
          ? 'स्थान अनुरोध का समय समाप्त — कृपया मैन्युअल रूप से अपना क्षेत्र चुनें।'
          : 'Location request timed out — please select your area manually or type in search.';
      }
      showToast(errorMsg, 'error', 6000);
    } finally {
      setIsLocating(false);
    }
  };

  const handleSelectLocation = async (areaName: string) => {
    setCity(areaName);
    setCityOpen(false);
    setCitySearch('');
    if (currentUser) {
      const parsed = parseAreaAndCity(areaName);
      const updated = await updateUserProfileLocation(currentUser, parsed.city, parsed.area);
      setCurrentUser(updated);
    }
  };

  const trimmedCitySearch = citySearch.trim();
  const hasLocationSearch = trimmedCitySearch.length >= 2;

  const filteredDeoria = useMemo(() => {
    if (!hasLocationSearch) return [];
    const q = trimmedCitySearch.toLowerCase();
    return DEORIA_AREAS.filter((a) => a.toLowerCase().includes(q));
  }, [hasLocationSearch, trimmedCitySearch]);

  const filteredUpcoming = useMemo(() => {
    if (!hasLocationSearch) return [];
    const q = trimmedCitySearch.toLowerCase();
    return COMING_SOON_CITIES.filter((c) => c.toLowerCase().includes(q));
  }, [hasLocationSearch, trimmedCitySearch]);

  const userDisplayName = useMemo(() => {
    // 1. Always prioritize real full_name from public.profiles
    if (currentUser?.fullName?.trim()) {
      return currentUser.fullName.trim();
    }
    // 2. Only use email prefix as an absolute last resort if full_name is completely empty/null
    if (currentUser?.email?.trim()) {
      return currentUser.email.split('@')[0];
    }
    return 'User';
  }, [currentUser]);

  const userFirstName = useMemo(() => {
    return userDisplayName.split(' ')[0] || userDisplayName;
  }, [userDisplayName]);

  const userInitial = useMemo(() => {
    return userDisplayName.charAt(0).toUpperCase() || 'U';
  }, [userDisplayName]);

  const navBtn = (
    label: string,
    active: boolean,
    onClick: () => void,
    icon: React.ReactNode,
    badgeCount?: number,
    breakpoint: 'md' | 'lg' = 'lg'
  ) => (
    <button
      onClick={onClick}
      className={`relative ${breakpoint === 'md' ? 'hidden md:inline-flex' : 'hidden lg:inline-flex'} btn px-3 lg:px-3.5 py-2 min-h-[44px] text-xs lg:text-sm whitespace-nowrap shrink-0 transition-all duration-150 ${
        active
          ? 'bg-brand-50 text-brand-700 border border-brand-200 shadow-soft'
          : 'bg-white text-slate-700 border border-slate-200/90 hover:bg-slate-50 hover:border-slate-300'
      }`}
    >
      {icon}
      <span>{label}</span>
      {badgeCount !== undefined && badgeCount > 0 && (
        <span className="ml-1 flex h-4 w-4 items-center justify-center rounded-full bg-brand-600 text-[10px] font-black text-white animate-pulse">
          {badgeCount}
        </span>
      )}
    </button>
  );

  if (view === 'admin' || view === 'admin-login') {
    return (
      <header className="sticky top-0 inset-x-0 z-40 bg-slate-950 text-white border-b border-slate-800 shadow-sm box-border pt-[env(safe-area-inset-top,0px)]">
        <div className="mx-auto max-w-7xl px-3 sm:px-6 w-full box-border">
          <div className="flex h-14 sm:h-16 items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <div className="grid h-8 w-8 sm:h-9 sm:w-9 place-items-center rounded-xl bg-amber-400 text-slate-950 shadow-soft shrink-0">
                <ShieldCheck className="h-4.5 w-4.5 sm:h-5 sm:w-5" />
              </div>
              <div className="min-w-0 leading-tight">
                <div className="font-display text-sm sm:text-base font-black tracking-tight text-white truncate">
                  MadadMitra Ops <span className="text-amber-300">• Deoria</span>
                </div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-200 hidden sm:block">
                  Administrator Command Center
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setView('home')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 px-2.5 sm:px-3 py-1.5 sm:py-2 text-[11px] sm:text-xs font-bold text-slate-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                <ExternalLink className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                <span>Back to App</span>
              </button>
              {view === 'admin' && (
                <button
                  type="button"
                  onClick={async () => {
                    if (confirm('Sign out of Administrator console?')) {
                      await logout();
                      setView('admin-login');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 px-2.5 sm:px-3 py-1.5 sm:py-2 text-[11px] sm:text-xs font-bold text-rose-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="h-3.5 w-3.5 shrink-0" />
                  <span>Sign Out</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </header>
    );
  }

  return (
    <header className="sticky top-0 inset-x-0 z-40 bg-white/90 backdrop-blur-xl border-b border-slate-200/80 shadow-xs box-border pt-[env(safe-area-inset-top,0px)]">
      <div className="mx-auto max-w-6xl px-2.5 sm:px-5 lg:px-6 w-full box-border">
        <div className="flex h-14 sm:h-16 items-center justify-between gap-1.5 sm:gap-2.5 lg:gap-4 min-w-0">
          {/* Logo */}
          <button
            type="button"
            onClick={() => setView('home')}
            className="flex items-center gap-2 shrink-0 text-left group focus-visible:outline-none cursor-pointer"
          >
            <img
              src="/favicon.svg"
              alt="MadadMitra"
              width={36}
              height={36}
              className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl shadow-soft group-hover:scale-105 transition-transform shrink-0"
            />
            <div className="leading-tight">
              <div className="font-display text-sm sm:text-base lg:text-lg font-black tracking-tight text-slate-900">
                Madad<span className="text-brand-600">Mitra</span>
              </div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-600 hidden md:block">
                {language === 'hi' ? 'भरोसेमंद मददगार' : 'Trusted Helpers'}
              </div>
            </div>
          </button>

          {/* Right cluster */}
          <div className="flex items-center justify-end gap-1.5 sm:gap-2 min-w-0 shrink">
            {/* Language Switcher Pill (Desktop/Tablet top bar; moved to menu on mobile) */}
            <button
              type="button"
              onClick={toggleLanguage}
              title="Toggle हिंदी / EN"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white hover:bg-slate-50 px-3 py-2 min-h-[44px] text-xs font-extrabold text-slate-800 transition-all active:scale-95 shadow-xs shrink-0 cursor-pointer whitespace-nowrap"
            >
              <Languages className="h-3.5 w-3.5 text-brand-700 shrink-0" />
              <span>
                <span className={language === 'hi' ? 'text-brand-700' : 'text-slate-700'}>हिंदी</span>
                <span className="text-slate-500 mx-0.5">/</span>
                <span className={language === 'en' ? 'text-brand-700' : 'text-slate-700'}>EN</span>
              </span>
            </button>

            {/* Single Unified Location Selector (visible on mobile & desktop) */}
            <div ref={cityRef} className="relative min-w-0 shrink">
              <button
                type="button"
                onClick={() => setCityOpen((o) => !o)}
                aria-label="Select city or locality"
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200/90 bg-white hover:bg-slate-50 px-2.5 sm:px-3 py-2 min-h-[44px] text-[11px] sm:text-xs font-semibold text-slate-700 transition-all active:scale-95 shadow-xs min-w-0 max-w-[125px] xs:max-w-[145px] sm:max-w-[170px] lg:max-w-[195px] cursor-pointer"
              >
                <MapPin className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-brand-700 shrink-0" />
                {city === 'Deoria (All Areas)' ? (
                  <>
                    <span className="sm:hidden truncate">Deoria</span>
                    <span className="hidden sm:inline truncate">Deoria (All Areas)</span>
                  </>
                ) : (
                  <span className="truncate">{city.replace(' (Coming Soon)', '')}</span>
                )}
                <ChevronDown
                  className={`h-2.5 w-2.5 sm:h-3 sm:w-3 text-slate-600 transition-transform duration-200 shrink-0 ${
                    cityOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {cityOpen && (
                <div className="absolute right-0 mt-2 w-[min(20rem,calc(100vw-1.5rem))] max-h-[80vh] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-elevated animate-scale-in origin-top-right z-50 flex flex-col">
                  {/* Search bar inside location dropdown */}
                  <div className="p-2.5 border-b border-slate-100 bg-slate-50/70">
                    <div className="relative">
                      <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                      <input
                        type="text"
                        autoFocus
                        value={citySearch}
                        onChange={(e) => setCitySearch(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && hasLocationSearch) {
                            e.preventDefault();
                            if (filteredDeoria.length > 0) {
                              handleSelectLocation(filteredDeoria[0]);
                            } else if (filteredUpcoming.length > 0) {
                              handleSelectLocation(filteredUpcoming[0]);
                            } else {
                              handleSelectLocation(toTitleCase(trimmedCitySearch));
                            }
                          }
                        }}
                        placeholder={language === 'hi' ? 'शहर या कॉलोनी खोजें...' : 'Search city, colony, or locality...'}
                        className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-slate-200 bg-white placeholder:text-slate-500 outline-none focus:border-brand-500"
                      />
                    </div>
                  </div>

                  {/* Dynamic Matching Area List (only shown when user types 2+ chars) */}
                  <div className="overflow-y-auto overscroll-contain p-2.5 space-y-1.5 max-h-64">
                    {!hasLocationSearch ? (
                      <div className="py-3 px-2 text-center space-y-2.5">
                        <p className="text-xs font-medium text-slate-600 leading-relaxed">
                          {language === 'hi'
                            ? 'मिलान वाले क्षेत्र खोजने के लिए शहर या कॉलोनी का नाम लिखें'
                            : 'Type a city or locality name to search matching areas'}
                        </p>
                        <button
                          type="button"
                          onClick={handleDetectLocation}
                          disabled={isLocating}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-brand-200 bg-brand-50 hover:bg-brand-100 px-3 py-2 min-h-[44px] text-xs font-bold text-brand-800 transition-colors cursor-pointer disabled:opacity-60"
                        >
                          <Navigation className={`h-3.5 w-3.5 shrink-0 ${isLocating ? 'animate-spin' : ''}`} />
                          <span>
                            {isLocating
                              ? language === 'hi'
                                ? 'स्थान खोजा जा रहा है...'
                                : 'Detecting location...'
                              : language === 'hi'
                              ? 'मेरा वर्तमान स्थान पहचानें'
                              : 'Detect current location'}
                          </span>
                        </button>
                      </div>
                    ) : (
                      <>
                        {!filteredDeoria.some(
                          (a) => a.toLowerCase() === trimmedCitySearch.toLowerCase()
                        ) &&
                          !filteredUpcoming.some(
                            (c) =>
                              c.replace(' (Coming Soon)', '').toLowerCase() ===
                              trimmedCitySearch.toLowerCase()
                          ) && (
                            <button
                              type="button"
                              onClick={() => handleSelectLocation(toTitleCase(trimmedCitySearch))}
                              className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 min-h-[44px] text-xs font-bold bg-brand-50 text-brand-800 hover:bg-brand-100 border border-brand-200 cursor-pointer"
                            >
                              <span className="flex items-center gap-2 truncate">
                                <Search className="h-3.5 w-3.5 text-brand-700 shrink-0" />
                                <span>Select &ldquo;{toTitleCase(trimmedCitySearch)}&rdquo;</span>
                              </span>
                              <span className="text-[10px] font-extrabold uppercase text-brand-700 shrink-0">
                                Check
                              </span>
                            </button>
                          )}

                        {filteredDeoria.length > 0 && (
                          <div className="space-y-0.5">
                            <div className="px-3 py-1 text-[10px] font-black uppercase tracking-wider text-emerald-800 bg-emerald-50 rounded-lg flex items-center justify-between">
                              <span>{language === 'hi' ? '📍 मिलान वाले सक्रिय क्षेत्र' : '📍 Matching Active Areas'}</span>
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            </div>
                            {filteredDeoria.map((areaName) => (
                              <button
                                key={areaName}
                                onClick={() => handleSelectLocation(areaName)}
                                className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 min-h-[44px] text-xs transition-colors active:scale-98 cursor-pointer ${
                                  areaName === city
                                    ? 'bg-brand-50 font-bold text-brand-700'
                                    : 'text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                <span className="flex items-center gap-2 truncate">
                                  <MapPin
                                    className={`h-3.5 w-3.5 shrink-0 ${areaName === city ? 'text-brand-600' : 'text-slate-500'}`}
                                  />
                                  {areaName}
                                </span>
                                {areaName === city && <Check className="h-3.5 w-3.5 text-brand-600 shrink-0" />}
                              </button>
                            ))}
                          </div>
                        )}

                        {filteredUpcoming.length > 0 && (
                          <div className="pt-1.5 border-t border-slate-100 space-y-0.5">
                            <div className="px-3 py-1 text-[10px] font-black uppercase tracking-wider text-amber-800 bg-amber-50 rounded-lg flex items-center justify-between">
                              <span>{language === 'hi' ? '🚀 आगामी शहर' : '🚀 Upcoming Cities'}</span>
                              <Sparkles className="h-3 w-3 text-amber-700" />
                            </div>
                            {filteredUpcoming.map((cName) => {
                              const cleanName = cName.replace(' (Coming Soon)', '');
                              return (
                                <button
                                  key={cName}
                                  onClick={() => handleSelectLocation(cName)}
                                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 min-h-[44px] text-xs transition-colors cursor-pointer ${
                                    cName === city
                                      ? 'bg-amber-50 font-bold text-amber-900'
                                      : 'text-slate-700 hover:bg-slate-50'
                                  }`}
                                >
                                  <span className="flex items-center gap-2">
                                    <MapPin className="h-3.5 w-3.5 text-slate-500" />
                                    {cleanName}
                                  </span>
                                  <span className="rounded-full bg-amber-100 text-amber-800 font-extrabold text-[9px] px-2 py-0.5">
                                    Coming Soon
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Navigation Buttons */}
            {navBtn(
              'Home',
              view === 'home',
              () => setView('home'),
              <Handshake className="h-4 w-4" />,
              undefined,
              'lg'
            )}
            {navBtn(
              t.myBookings,
              view === 'bookings',
              () => setView('bookings'),
              <CalendarCheck className="h-4 w-4" />,
              activeBookingsCount,
              'md'
            )}
            {currentUser &&
              navBtn(
                'Profile',
                view === 'profile',
                () => setView('profile'),
                <User className="h-4 w-4" />,
                undefined,
                'md'
              )}

            {/* Partner / Worker Button (Only for Logged Out users on desktop lg+) */}
            {!currentUser &&
              navBtn(
                'Partner with Us',
                view === 'partner-join',
                () => setView('partner-join'),
                <Briefcase className="h-4 w-4" />,
                undefined,
                'lg'
              )}

            {/* User Session / Login Button */}
            {currentUser ? (
              <div ref={userRef} className="relative shrink-0">
                <button
                  onClick={() => setUserMenuOpen((o) => !o)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-brand-200 bg-brand-50 px-2.5 sm:px-3 py-1.5 min-h-[44px] text-[11px] sm:text-xs font-bold text-brand-700 hover:bg-brand-100 transition-colors shrink-0 active:scale-95 shadow-xs cursor-pointer"
                >
                  {currentUser.avatarUrl ? (
                    <img
                      src={currentUser.avatarUrl}
                      alt={userDisplayName}
                      className="h-5 w-5 sm:h-6 sm:w-6 rounded-full object-cover border border-brand-300 shrink-0"
                    />
                  ) : (
                    <span className="h-5 w-5 sm:h-6 sm:w-6 rounded-full bg-brand-200 text-brand-800 font-bold flex items-center justify-center text-[10px] sm:text-xs shrink-0">
                      {userInitial}
                    </span>
                  )}
                  <span className="max-w-[75px] xs:max-w-[95px] sm:max-w-[150px] truncate">
                    <span className="sm:hidden">{userFirstName}</span>
                    <span className="hidden sm:inline">{userDisplayName}</span>
                  </span>
                  <ChevronDown className="h-2.5 w-2.5 sm:h-3 sm:w-3 shrink-0 text-brand-500" />
                </button>

                {userMenuOpen && (
                  <div className="absolute right-0 mt-2 w-64 overflow-hidden rounded-2xl border border-slate-100 bg-white p-1.5 shadow-card animate-scale-in origin-top-right z-50">
                    <div className="px-3.5 py-3 border-b border-slate-100 bg-slate-50/70 rounded-t-xl">
                      <div className="flex items-center gap-2.5">
                        {currentUser.avatarUrl ? (
                          <img
                            src={currentUser.avatarUrl}
                            alt={userDisplayName}
                            className="h-9 w-9 rounded-full object-cover border border-brand-200 shrink-0 shadow-xs"
                          />
                        ) : (
                          <div className="h-9 w-9 rounded-full bg-brand-100 text-brand-700 font-bold flex items-center justify-center text-sm shrink-0 border border-brand-200 shadow-xs">
                            {userInitial}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <p className="text-xs font-black text-slate-900 truncate">
                              {userDisplayName}
                            </p>
                            <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded-md bg-brand-100 text-brand-800 uppercase tracking-wider shrink-0">
                              {currentUser.role === 'worker' ? 'HELPER' : 'CUSTOMER'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 font-mono truncate mt-0.5">
                            {currentUser.email || currentUser.phone || 'Verified Account'}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Unified Navigation inside Account Menu (No Mode Switching Wall) */}
                    <button
                      onClick={() => {
                        setView('home');
                        setUserMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 mt-1"
                    >
                      <Handshake className="h-3.5 w-3.5 text-brand-600" />
                      <span>Home</span>
                    </button>

                    <button
                      onClick={() => {
                        setView('bookings');
                        setUserMenuOpen(false);
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <span className="flex items-center gap-2">
                        <CalendarCheck className="h-3.5 w-3.5 text-brand-600" />
                        <span>{t.myBookings}</span>
                      </span>
                      {activeBookingsCount > 0 && (
                        <span className="rounded-full bg-brand-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          {activeBookingsCount}
                        </span>
                      )}
                    </button>

                    <button
                      onClick={() => {
                        setView('profile');
                        setUserMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <User className="h-3.5 w-3.5 text-brand-600" />
                      <span>My Profile</span>
                    </button>

                    {(currentUser.role === 'worker' || (currentUser.role as string) === 'helper') && (
                      <button
                        onClick={() => {
                          setView('worker');
                          setUserMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                      >
                        <Briefcase className="h-3.5 w-3.5" />
                        <span>Helper Jobs &amp; OTPs</span>
                      </button>
                    )}

                    <button
                      onClick={() => {
                        setView('wallet');
                        setUserMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Wallet className="h-3.5 w-3.5 text-slate-500" />
                      <span>Receipts &amp; Wallet</span>
                    </button>

                    {currentUser.role === 'admin' && (
                      <button
                        onClick={() => {
                          setView('admin');
                          setUserMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-purple-700 hover:bg-purple-50"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>Admin Back-Office</span>
                      </button>
                    )}

                    <div className="border-t border-slate-100 my-1" />

                    <button
                      type="button"
                      onClick={toggleLanguage}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Languages className="h-3.5 w-3.5 text-brand-600" />
                        <span>{language === 'hi' ? 'भाषा (Language)' : 'Language'}</span>
                      </span>
                      <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[10px] font-extrabold text-brand-700">
                        {language === 'hi' ? 'हिंदी / EN' : 'EN / हिंदी'}
                      </span>
                    </button>

                    <button
                      onClick={async () => {
                        setUserMenuOpen(false);
                        await logout();
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-error-600 hover:bg-error-50"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>{t.logout}</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div ref={userRef} className="relative shrink-0">
                {/* Desktop / Tablet Direct Login Button */}
                <button
                  type="button"
                  onClick={() => openAuth('customer')}
                  className="hidden sm:inline-flex btn-primary px-4 py-2 min-h-[44px] text-xs font-bold shadow-soft rounded-xl active:scale-95 shrink-0 gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <LogIn className="h-3.5 w-3.5 shrink-0" />
                  <span>{t.loginSignUp}</span>
                </button>

                {/* Mobile Compact Account / Menu Action */}
                <button
                  type="button"
                  onClick={() => setUserMenuOpen((o) => !o)}
                  aria-label={language === 'hi' ? 'अकाउंट और भाषा मेनू' : 'Account and language menu'}
                  aria-expanded={userMenuOpen}
                  className="inline-flex sm:hidden items-center gap-1 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-2.5 py-2 min-h-[44px] text-[11px] font-bold shadow-soft active:scale-95 shrink-0 whitespace-nowrap cursor-pointer"
                >
                  <User className="h-3.5 w-3.5 shrink-0" />
                  <span>{language === 'hi' ? 'अकाउंट' : 'Account'}</span>
                  <ChevronDown
                    className={`h-3 w-3 shrink-0 transition-transform duration-200 ${
                      userMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {userMenuOpen && (
                  <div className="sm:hidden absolute right-0 mt-2 w-60 overflow-hidden rounded-2xl border border-slate-200 bg-white p-2 shadow-elevated animate-scale-in origin-top-right z-50 space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        openAuth('customer');
                      }}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white px-3 py-2.5 min-h-[44px] text-xs font-bold shadow-xs cursor-pointer"
                    >
                      <LogIn className="h-3.5 w-3.5 shrink-0" />
                      <span>{t.loginSignUp}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        setView('partner-join');
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 min-h-[44px] text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Briefcase className="h-3.5 w-3.5 text-brand-600 shrink-0" />
                      <span>{language === 'hi' ? 'पार्टनर बनें' : 'Partner with Us'}</span>
                    </button>

                    <div className="border-t border-slate-100 my-1" />

                    <button
                      type="button"
                      onClick={toggleLanguage}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 min-h-[44px] text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Languages className="h-3.5 w-3.5 text-brand-600 shrink-0" />
                        <span>{language === 'hi' ? 'भाषा बदलें' : 'Language'}</span>
                      </span>
                      <span className="rounded-lg bg-brand-50 border border-brand-200 px-2 py-0.5 text-[10px] font-extrabold text-brand-700">
                        {language === 'hi' ? 'हिंदी / EN' : 'EN / हिंदी'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
