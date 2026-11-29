import { useState, useEffect } from 'react';
import {
  ShieldCheck,
  ArrowRight,
  User,
  CheckCircle2,
  Lock,
  Briefcase,
  Mail,
  MapPin,
  RefreshCw,
  AlertCircle,
  Clock,
  Sparkles,
} from 'lucide-react';
import Modal from './Modal';
import {
  sendEmailOtp,
  verifyEmailOtp,
  fetchUserProfileFromSupabase,
  saveUserProfileToSupabase,
  saveSession,
} from '../services/authService';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { ensureValidUuid, mapHelperRowToWorker } from '../services/helperService';
import { useLanguage } from '../context/LanguageContext';
import { useApp } from '../context/AppContext';
import { SERVICE_LABELS, type ServiceId, type Worker } from '../data/mockData';
import type { UserProfile, UserRole } from '../types';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoginSuccess: (profile: UserProfile) => void;
  defaultRole?: UserRole;
  defaultWorkerMode?: 'login' | 'signup';
  cities: string[];
}

export default function AuthModal({
  isOpen,
  onClose,
  onLoginSuccess,
  defaultRole = 'customer',
  defaultWorkerMode = 'login',
  cities,
}: AuthModalProps) {
  const { language } = useLanguage();
  const isHi = language === 'hi';
  const { addWorker, city: appLocation } = useApp();

  const initialRole: UserRole = defaultRole === 'admin' ? 'customer' : defaultRole;
  const [role, setRole] = useState<UserRole>(initialRole);
  const [mode, setMode] = useState<'login' | 'signup'>(defaultWorkerMode || 'login');
  const [step, setStep] = useState<'form' | 'otp' | 'complete_profile'>('form');

  // Input states
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState(cities[0] || 'Deoria');
  const [area, setArea] = useState('Raghav Nagar');
  const [otp, setOtp] = useState('');

  // Helper-specific fields
  const [service, setService] = useState<ServiceId>('cook');
  const [rate, setRate] = useState<number>(250);
  const [experienceYears, setExperienceYears] = useState<number>(3);

  // Status & Timer states
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [countdown, setCountdown] = useState<number>(30);
  const [authenticatedUser, setAuthenticatedUser] = useState<any>(null);

  // Sync state whenever modal opens or defaults change
  useEffect(() => {
    if (isOpen) {
      setRole(defaultRole === 'admin' ? 'customer' : defaultRole);
      setMode(defaultWorkerMode || 'login');
      setStep('form');
      setErrorMsg('');
      setInfoMsg('');
      setOtp('');
      const defaultArea = appLocation?.replace(/\(coming soon\)/i, '').trim() || 'Raghav Nagar';
      setArea(defaultArea);
    }
  }, [isOpen, defaultRole, defaultWorkerMode, appLocation]);

  // Live 30-second countdown for OTP resend
  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (step === 'otp' && countdown > 0) {
      timer = setInterval(() => {
        setCountdown((prev) => Math.max(0, prev - 1));
      }, 1000);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [step, countdown]);

  if (!isOpen) return null;

  // ── Step 1: Send OTP Handler ──────────────────────────────────────────────
  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg(isHi ? 'कृपया एक मान्य ईमेल पता दर्ज करें' : 'Please enter a valid email address');
      return;
    }

    // In Register mode, validate name, phone, area
    if (mode === 'signup') {
      if (!fullName.trim()) {
        setErrorMsg(isHi ? 'कृपया अपना पूरा नाम दर्ज करें' : 'Please enter your full name');
        return;
      }

      const cleanPhone = phone.replace(/\D/g, '');
      if (cleanPhone.length !== 10) {
        setErrorMsg(
          isHi
            ? 'कृपया मान्य 10-अंकों का मोबाइल नंबर दर्ज करें'
            : 'Please enter a valid 10-digit mobile number'
        );
        return;
      }

      if (!area.trim()) {
        setErrorMsg(isHi ? 'कृपया अपना इलाका/क्षेत्र दर्ज करें' : 'Please enter your area or colony');
        return;
      }
    }

    setLoading(true);
    const res = await sendEmailOtp(cleanEmail, mode === 'signup');
    setLoading(false);

    if (res.success) {
      setInfoMsg(res.message);
      if (res.mockOtp) {
        setOtp(res.mockOtp);
      }
      setStep('otp');
      setCountdown(30);
    } else {
      // If user attempted "Sign In" but account does not exist
      if (res.userNotFound) {
        setMode('signup');
        setErrorMsg(
          isHi
            ? 'इस ईमेल से कोई खाता नहीं मिला। कृपया नया खाता बनाने के लिए अपना नाम व मोबाइल नंबर दर्ज करें।'
            : 'No existing account found with this email. Please fill in your name and phone to register.'
        );
      } else {
        setErrorMsg(res.message);
      }
    }
  };

  // ── Resend OTP Handler with 30s Countdown ─────────────────────────────────
  const handleResendOtp = async () => {
    if (countdown > 0 || loading) return;
    setErrorMsg('');
    setInfoMsg('');
    setLoading(true);
    const cleanEmail = email.trim().toLowerCase();
    const res = await sendEmailOtp(cleanEmail, mode === 'signup');
    setLoading(false);

    if (res.success) {
      setInfoMsg(`New 6-digit code sent to ${cleanEmail}`);
      if (res.mockOtp) setOtp(res.mockOtp);
      setCountdown(30);
    } else {
      setErrorMsg(res.message);
    }
  };

  // ── Step 2: Verify OTP Handler & Profile Auto-Fetch / Save ────────────────
  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    const cleanOtp = otp.trim();
    if (cleanOtp.length < 6) {
      setErrorMsg(isHi ? 'कृपया 6-अंकों का OTP दर्ज करें' : 'Please enter the complete 6-digit OTP code');
      return;
    }

    setLoading(true);
    const cleanEmail = email.trim().toLowerCase();
    const res = await verifyEmailOtp(cleanEmail, cleanOtp);

    if (!res.success) {
      setLoading(false);
      setErrorMsg(res.message);
      return;
    }

    const verifiedUser = res.user;
    const userId = verifiedUser?.id;

    // 1. Query public.profiles to check if returning user
    let existingProfile: UserProfile | null = null;
    if (userId && !userId.startsWith('usr_')) {
      existingProfile = await fetchUserProfileFromSupabase(userId);
    }

    // 2. Returning User Flow
    if (existingProfile) {
      // If returning user is a helper, restore helper record from public.helpers
      if (existingProfile.role === 'worker' || role === 'worker') {
        try {
          const { data: helperRow } = await supabase
            .from('helpers')
            .select('*')
            .or(`user_id.eq.${userId},phone.eq.${existingProfile.phone}`)
            .maybeSingle();

          if (helperRow) {
            const mappedWorker = mapHelperRowToWorker(helperRow);
            addWorker(mappedWorker);
          }
        } catch (hErr) {
          console.warn('Helper profile auto-restore note:', hErr);
        }
      }

      setLoading(false);
      saveSession(existingProfile);
      onLoginSuccess(existingProfile);
      onClose();
      return;
    }

    // 3. New User Flow (Profile was already provided in signup form)
    const cleanPhoneDigits = phone.replace(/\D/g, '');
    if (fullName.trim() && cleanPhoneDigits.length === 10) {
      const cleanPhone = `+91 ${cleanPhoneDigits}`;
      const selectedArea = area.trim() || 'Deoria (All Areas)';

      const newProfile: UserProfile = {
        id: userId || `usr_${Date.now()}`,
        email: cleanEmail,
        fullName: fullName.trim(),
        phone: cleanPhone,
        role: role,
        city: city || 'Deoria',
        area: selectedArea,
        createdAt: new Date().toISOString(),
      };

      await saveUserProfileToSupabase(newProfile);

      // If registered as Helper, create row in public.helpers with default unsubmitted KYC
      if (role === 'worker') {
        const helperId = ensureValidUuid();
        const primaryArea = selectedArea;
        const serviceableAreas = [primaryArea, 'Deoria (All Areas)'];
        const validUserId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)
          ? userId
          : null;

        const helperPayload = {
          id: helperId,
          user_id: validUserId,
          full_name: fullName.trim(),
          phone: cleanPhone,
          service_category: service,
          primary_area: primaryArea,
          serviceable_areas: serviceableAreas,
          price_per_visit: rate || 250,
          experience_years: experienceYears || 3,
          is_online: true,
          is_verified: false,
          verification_status: 'unsubmitted' as const,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };

        if (isSupabaseConfigured && supabase) {
          try {
            await supabase.from('helpers').upsert(helperPayload);
          } catch (hErr) {
            console.warn('Helper signup database insert note:', hErr);
          }
        }

        const newWorker: Worker = {
          id: helperId,
          user_id: validUserId || undefined,
          name: fullName.trim(),
          phone: cleanPhone,
          service: service,
          service_category: service,
          rating: 5.0,
          jobs: 0,
          city: city || 'Deoria',
          area: primaryArea,
          primary_area: primaryArea,
          serviceable_areas: serviceableAreas,
          online: true,
          is_online: true,
          pricePerVisit: rate || 250,
          avatarColor: 'bg-brand-600',
          verified: false,
          is_verified: false,
          verification_status: 'unsubmitted',
          isRealPartner: true,
          experienceYears: experienceYears || 3,
          badgeTag: isHi ? 'सत्यापन प्रतीक्षित' : 'KYC Pending Review',
          about: `${SERVICE_LABELS[service]} in ${city}. Pending KYC verification with Aadhaar.`,
        };
        addWorker(newWorker);
      }

      setLoading(false);
      saveSession(newProfile);
      onLoginSuccess(newProfile);
      onClose();
      return;
    }

    // 4. Edge case: User signed in with an email that has no profile yet
    setAuthenticatedUser(verifiedUser);
    setLoading(false);
    setStep('complete_profile');
    setInfoMsg(
      isHi
        ? 'ईमेल सत्यापित हो गया! कृपया अपना नाम व फ़ोन नंबर दर्ज करके प्रोफ़ाइल पूरी करें।'
        : 'Email verified! Please enter your name and mobile number to complete your profile.'
    );
  };

  // ── Step 3: Complete Profile Handler ──────────────────────────────────────
  const handleCompleteProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      setErrorMsg(isHi ? 'कृपया अपना पूरा नाम दर्ज करें' : 'Please enter your full name');
      return;
    }
    const cleanPhoneDigits = phone.replace(/\D/g, '');
    if (cleanPhoneDigits.length !== 10) {
      setErrorMsg(isHi ? 'कृपया 10-अंकों का मोबाइल नंबर दर्ज करें' : 'Please enter a valid 10-digit mobile number');
      return;
    }

    setLoading(true);
    const userId = authenticatedUser?.id || `usr_${Date.now()}`;
    const cleanPhone = `+91 ${cleanPhoneDigits}`;
    const selectedArea = area.trim() || 'Deoria (All Areas)';

    const newProfile: UserProfile = {
      id: userId,
      email: email.trim().toLowerCase(),
      fullName: fullName.trim(),
      phone: cleanPhone,
      role: role,
      city: city || 'Deoria',
      area: selectedArea,
      createdAt: new Date().toISOString(),
    };

    await saveUserProfileToSupabase(newProfile);

    if (role === 'worker') {
      const helperId = ensureValidUuid();
      const validUserId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)
        ? userId
        : null;

      const helperPayload = {
        id: helperId,
        user_id: validUserId,
        full_name: fullName.trim(),
        phone: cleanPhone,
        service_category: service,
        primary_area: selectedArea,
        serviceable_areas: [selectedArea, 'Deoria (All Areas)'],
        price_per_visit: rate || 250,
        experience_years: experienceYears || 3,
        is_online: true,
        is_verified: false,
        verification_status: 'unsubmitted' as const,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      if (isSupabaseConfigured && supabase) {
        try {
          await supabase.from('helpers').upsert(helperPayload);
        } catch (hErr) {
          console.warn('Complete profile helper upsert note:', hErr);
        }
      }

      const newWorker: Worker = {
        id: helperId,
        user_id: validUserId || undefined,
        name: fullName.trim(),
        phone: cleanPhone,
        service: service,
        service_category: service,
        rating: 5.0,
        jobs: 0,
        city: city || 'Deoria',
        area: selectedArea,
        primary_area: selectedArea,
        serviceable_areas: [selectedArea, 'Deoria (All Areas)'],
        online: true,
        is_online: true,
        pricePerVisit: rate || 250,
        avatarColor: 'bg-brand-600',
        verified: false,
        is_verified: false,
        verification_status: 'unsubmitted',
        isRealPartner: true,
        experienceYears: experienceYears || 3,
        badgeTag: isHi ? 'सत्यापन प्रतीक्षित' : 'KYC Pending Review',
        about: `${SERVICE_LABELS[service]} in ${city}. Pending KYC verification with Aadhaar.`,
      };
      addWorker(newWorker);
    }

    setLoading(false);
    saveSession(newProfile);
    onLoginSuccess(newProfile);
    onClose();
  };

  const modalTitle =
    role === 'worker'
      ? mode === 'signup'
        ? isHi ? 'हेल्पर / साथी पंजीकरण' : 'Helper / Partner Registration'
        : isHi ? 'हेल्पर / साथी लॉगिन' : 'Helper / Partner Sign In'
      : mode === 'signup'
      ? isHi ? 'ग्राहक पंजीकरण' : 'Customer Registration'
      : isHi ? 'ग्राहक लॉगिन' : 'Customer Sign In';

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={modalTitle}>
      <div>
        {/* Header Branding */}
        <div className="text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-600 shadow-soft">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h3 className="mt-2.5 font-display text-xl sm:text-2xl font-extrabold text-slate-900">
            {isHi ? 'मददमित्र में आपका स्वागत है' : 'Welcome to MadadMitra'}
          </h3>
          <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
            {role === 'worker'
              ? isHi
                ? 'ईमेल OTP से सुरक्षित लॉगिन व दैनिक बुकिंग प्राप्त करें'
                : 'Secure Email OTP authentication for Service Partners'
              : isHi
              ? 'सत्यापित घरेलू सहायकों के लिए त्वरित ईमेल OTP लॉगिन'
              : 'Direct household service bookings with instant Email OTP'}
          </p>
        </div>

        {/* 1. TOP ROLE TABS (Customer vs Helper) */}
        {step === 'form' && (
          <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                setRole('customer');
                setErrorMsg('');
                setInfoMsg('');
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition-all ${
                role === 'customer'
                  ? 'bg-white text-slate-900 shadow-sm font-extrabold'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <User className="h-4 w-4" />
              <span>{isHi ? 'ग्राहक (Customer)' : 'Customer'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRole('worker');
                setErrorMsg('');
                setInfoMsg('');
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition-all ${
                role === 'worker'
                  ? 'bg-white text-slate-900 shadow-sm font-extrabold'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <Briefcase className="h-4 w-4" />
              <span>{isHi ? 'हेल्पर / साथी (Helper)' : 'Helper'}</span>
            </button>
          </div>
        )}

        {/* 2. CLEAN SIGN IN VS REGISTER SUB-TOGGLE */}
        {step === 'form' && (
          <div className="mt-2.5 flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg('');
                setInfoMsg('');
              }}
              className={`flex-1 py-1.5 rounded-lg transition-all text-center ${
                mode === 'login'
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-200/60'
              }`}
            >
              {isHi ? 'साइन इन (पुराने उपयोगकर्ता)' : 'Sign In (Returning User)'}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setErrorMsg('');
                setInfoMsg('');
              }}
              className={`flex-1 py-1.5 rounded-lg transition-all text-center ${
                mode === 'signup'
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-200/60'
              }`}
            >
              {isHi ? 'पंजीकरण (नया खाता)' : 'Register (New User)'}
            </button>
          </div>
        )}

        {/* Alerts & Notifications */}
        {errorMsg && (
          <div className="mt-3 flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 p-2.5 text-xs text-red-700 font-medium">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-500" />
            <span>{errorMsg}</span>
          </div>
        )}
        {infoMsg && (
          <div className="mt-3 flex items-start gap-2 rounded-xl bg-brand-50 border border-brand-200 p-2.5 text-xs text-brand-700 font-medium">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-brand-600" />
            <span>{infoMsg}</span>
          </div>
        )}

        {/* ── STEP 1: INPUT FORM ────────────────────────────────────────── */}
        {step === 'form' && (
          <form onSubmit={handleSendOtp} className="mt-3.5 space-y-3 text-left">
            {/* REGISTER MODE ONLY: Full Name */}
            {mode === 'signup' && (
              <div>
                <label className="text-xs font-bold text-slate-700">
                  {isHi ? 'पूरा नाम *' : 'Full Name *'}
                </label>
                <div className="relative mt-1">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    required
                    placeholder={
                      role === 'worker'
                        ? isHi ? 'आधार के अनुसार पूरा नाम' : 'Full Name (as per ID)'
                        : isHi ? 'आपका पूरा नाम' : 'e.g. Rahul Sharma'
                    }
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="input pl-10 text-xs sm:text-sm"
                  />
                </div>
              </div>
            )}

            {/* EMAIL ADDRESS (Used for Real Supabase Email OTP in both modes) */}
            <div>
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700">
                  {isHi ? 'ईमेल पता (OTP के लिए) *' : 'Email Address (for 6-digit OTP) *'}
                </label>
                {mode === 'login' && (
                  <span className="text-[10px] text-slate-400 font-medium">
                    {isHi ? 'केवल पंजीकृत ईमेल' : 'Registered email only'}
                  </span>
                )}
              </div>
              <div className="relative mt-1">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  required
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="input pl-10 text-xs sm:text-sm font-medium"
                />
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                {mode === 'login'
                  ? isHi
                    ? 'हम आपके ईमेल पर 6-अंकों का लॉगिन कोड भेजेंगे।'
                    : "We'll send a 6-digit login code to your inbox."
                  : isHi
                  ? 'सत्यापन के लिए 6-अंकों का ओटीपी इस ईमेल पर भेजा जाएगा।'
                  : "We'll send a 6-digit verification code to this email."}
              </p>
            </div>

            {/* REGISTER MODE ONLY: 10-Digit Mobile Number */}
            {mode === 'signup' && (
              <div>
                <label className="text-xs font-bold text-slate-700">
                  {isHi ? '10-अंकों का मोबाइल नंबर *' : '10-Digit Mobile Number (for customer/helper calls) *'}
                </label>
                <div className="relative mt-1 flex">
                  <span className="inline-flex items-center rounded-l-xl border border-r-0 border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-600">
                    +91
                  </span>
                  <input
                    type="tel"
                    maxLength={10}
                    required
                    placeholder="9876543210"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                    className="w-full rounded-r-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 outline-none transition focus:border-brand-500 font-mono"
                  />
                </div>
              </div>
            )}

            {/* REGISTER MODE ONLY: City & Area */}
            {mode === 'signup' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700">
                    {isHi ? 'शहर (City)' : 'City'}
                  </label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="input mt-1 text-xs bg-white"
                  >
                    {cities.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700">
                    {isHi ? 'इलाका / कॉलोनी *' : 'Area / Locality *'}
                  </label>
                  <div className="relative mt-1">
                    <MapPin className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      required
                      placeholder="e.g. Raghav Nagar / Civil Lines"
                      value={area}
                      onChange={(e) => setArea(e.target.value)}
                      className="input pl-8 text-xs"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* REGISTER HELPER SPECIFIC: Skill & Experience */}
            {role === 'worker' && mode === 'signup' && (
              <div className="rounded-xl border border-brand-200 bg-brand-50/40 p-3 space-y-3">
                <span className="text-[11px] font-extrabold text-brand-900 uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                  Service Category & Rates
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="text-[11px] font-bold text-slate-700">Primary Skill</label>
                    <select
                      value={service}
                      onChange={(e) => setService(e.target.value as ServiceId)}
                      className="input mt-1 text-xs bg-white"
                    >
                      <option value="cook">Home Cook (रसोइया)</option>
                      <option value="cleaner">Cleaner (सफाईकर्मी)</option>
                      <option value="electrician">Electrician (बिजली)</option>
                      <option value="plumber">Plumber (प्लंबर)</option>
                      <option value="carpenter">Carpenter (बढ़ई)</option>
                      <option value="painter">Painter (पेंटर)</option>
                      <option value="all-rounder">All-Rounder (सहायक)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-700">Experience (Yrs)</label>
                    <input
                      type="number"
                      required
                      min={0}
                      max={40}
                      value={experienceYears}
                      onChange={(e) => setExperienceYears(Number(e.target.value))}
                      className="input mt-1 text-xs font-bold bg-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-700">Rate / Visit (₹)</label>
                    <input
                      type="number"
                      required
                      min={100}
                      max={1500}
                      value={rate}
                      onChange={(e) => setRate(Number(e.target.value))}
                      className="input mt-1 text-xs font-bold text-brand-700 bg-white"
                    />
                  </div>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full mt-4 flex items-center justify-center gap-2 py-3 text-xs sm:text-sm font-bold shadow-soft"
            >
              {loading ? (
                <span className="flex items-center gap-2">
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  <span>{isHi ? 'ओटीपी भेजा जा रहा है...' : 'Sending Email OTP...'}</span>
                </span>
              ) : (
                <>
                  <span>
                    {mode === 'login'
                      ? isHi ? 'लॉगिन कोड प्राप्त करें' : 'Send Login Code'
                      : isHi ? 'सत्यापन कोड प्राप्त करें' : 'Send Verification Code'}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        )}

        {/* ── STEP 2: ENTER OTP & 30-SECOND COUNTDOWN ───────────────────── */}
        {step === 'otp' && (
          <form onSubmit={handleVerifyOtp} className="mt-4 space-y-4 text-left">
            <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600 flex items-center justify-between border border-slate-200">
              <div className="flex items-center gap-2 overflow-hidden">
                <Mail className="h-4 w-4 text-slate-500 shrink-0" />
                <div className="truncate">
                  <span className="text-slate-400">Code sent to: </span>
                  <strong className="text-slate-900 font-mono">{email}</strong>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStep('form')}
                className="font-bold text-brand-600 hover:underline text-xs shrink-0 ml-2"
              >
                (Change)
              </button>
            </div>

            {/* DEMO TEST NOTICE (Fallback for local / offline verification) */}
            <div className="rounded-xl border border-emerald-300 bg-emerald-50/60 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-emerald-900 font-medium">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Test Code: <strong className="font-mono font-bold bg-white px-1.5 py-0.5 rounded border border-emerald-300 text-emerald-800">123456</strong></span>
                </div>
                <button
                  type="button"
                  onClick={() => setOtp('123456')}
                  className="text-[11px] font-bold text-emerald-700 bg-white border border-emerald-300 hover:bg-emerald-100 px-2 py-0.5 rounded shadow-xs"
                >
                  Auto-Fill 123456
                </button>
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700">
                {isHi ? '6-अंकों का ईमेल OTP दर्ज करें' : 'Enter 6-Digit Email OTP'}
              </label>
              <div className="relative mt-1">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  autoFocus
                  placeholder="123456"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="input pl-10 text-center font-mono text-xl font-extrabold tracking-widest bg-white"
                />
              </div>
            </div>

            {/* 30-Second Live Resend Timer */}
            <div className="flex items-center justify-between text-xs pt-1">
              <div className="flex items-center gap-1.5 text-slate-500">
                <Clock className="h-3.5 w-3.5" />
                {countdown > 0 ? (
                  <span>Resend code in <strong>{countdown}s</strong></span>
                ) : (
                  <span className="text-emerald-700 font-semibold">Didn't receive code?</span>
                )}
              </div>
              <button
                type="button"
                onClick={handleResendOtp}
                disabled={countdown > 0 || loading}
                className={`font-bold transition-colors ${
                  countdown > 0 || loading
                    ? 'text-slate-400 cursor-not-allowed'
                    : 'text-brand-600 hover:text-brand-700 underline'
                }`}
              >
                {loading ? 'Resending...' : 'Resend Code'}
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full py-3 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-soft"
            >
              {loading ? (
                <span className="flex items-center gap-2">
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  <span>{isHi ? 'सत्यापित किया जा रहा है...' : 'Verifying Code...'}</span>
                </span>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    {mode === 'signup'
                      ? isHi ? 'सत्यापित करें और खाता बनाएं' : 'Verify & Complete Registration'
                      : isHi ? 'सत्यापित करें और लॉगिन करें' : 'Verify & Sign In'}
                  </span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setStep('form')}
              className="btn-ghost w-full py-2 text-xs font-bold text-slate-500 hover:text-slate-800"
            >
              ← Back to Edit Details
            </button>
          </form>
        )}

        {/* ── STEP 3: COMPLETE PROFILE (If signed in with fresh email) ──── */}
        {step === 'complete_profile' && (
          <form onSubmit={handleCompleteProfile} className="mt-4 space-y-3.5 text-left">
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 font-medium leading-relaxed">
              <strong>Email Verified!</strong> Since this is your first time logging in with this email, please provide your name and phone number to complete your profile.
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700">Full Name *</label>
              <div className="relative mt-1">
                <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  required
                  placeholder="Your Full Name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="input pl-10 text-xs sm:text-sm"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700">10-Digit Mobile Number *</label>
              <div className="relative mt-1 flex">
                <span className="inline-flex items-center rounded-l-xl border border-r-0 border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-600">
                  +91
                </span>
                <input
                  type="tel"
                  maxLength={10}
                  required
                  placeholder="9876543210"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                  className="w-full rounded-r-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 outline-none transition focus:border-brand-500 font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-700">City</label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="input mt-1 text-xs bg-white"
                >
                  {cities.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700">Area / Colony</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Raghav Nagar / Civil Lines"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  className="input mt-1 text-xs"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full mt-4 py-3 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-soft"
            >
              {loading ? (
                <span>Saving Profile...</span>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Save & Continue</span>
                </>
              )}
            </button>
          </form>
        )}

        <div className="mt-5 border-t border-slate-100 pt-3">
          <p className="text-[11px] text-slate-400 flex items-center justify-center gap-1.5">
            <Lock className="h-3 w-3 text-slate-400" />
            <span>Secure Supabase Email OTP Authentication</span>
          </p>
        </div>
      </div>
    </Modal>
  );
}
