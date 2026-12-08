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
  Eye,
  EyeOff,
  Sparkles,
  Phone,
} from 'lucide-react';
import Modal from './Modal';
import {
  signInWithEmailPassword,
  signUpWithEmailPassword,
  sendPasswordResetEmail,
  fetchUserProfileFromSupabase,
  fetchUserProfileByEmail,
  saveUserProfileToSupabase,
  saveSession,
  clearSession,
} from '../services/authService';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { ensureValidUuid, mapHelperRowToWorker } from '../services/helperService';
import { useLanguage } from '../context/LanguageContext';
import { useApp } from '../context/AppContext';
import { SERVICE_LABELS, DEORIA_CUSTOMER_AREAS, type ServiceId, type Worker } from '../data/mockData';
import type { UserProfile, UserRole } from '../types';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoginSuccess: (profile: UserProfile) => void;
  defaultRole?: UserRole;
  defaultWorkerMode?: 'login' | 'signup';
  cities: string[];
}

/**
 * 10-Second Timeout Guard to prevent infinite loading spinners on network stalls
 */
function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number = 10000,
  timeoutMessage: string = 'Request timed out after 10 seconds. Please try again.'
): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs)
    ),
  ]);
}

export default function AuthModal({
  isOpen,
  onClose,
  onLoginSuccess,
  defaultRole = 'customer',
  defaultWorkerMode = 'login',
}: AuthModalProps) {
  const { language } = useLanguage();
  const isHi = language === 'hi';
  const { addWorker, city: appLocation, showToast, currentUser, setCurrentUser } = useApp();

  const initialRole: UserRole = defaultRole === 'admin' ? 'customer' : defaultRole;
  const [role, setRole] = useState<UserRole>(initialRole);
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot_password'>(defaultWorkerMode || 'login');

  // Input states
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [city] = useState('Deoria');
  const [area, setArea] = useState(DEORIA_CUSTOMER_AREAS[0] || 'Raghav Nagar');

  // Helper-specific fields
  const [service, setService] = useState<ServiceId>('cook');
  const [rate, setRate] = useState<number>(250);
  const [experienceYears, setExperienceYears] = useState<number>(3);

  // Status & Feedback states
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  // Explicit state reset handler when switching roles
  const switchRole = (newRole: UserRole) => {
    setRole(newRole);
    setLoading(false);
    setErrorMsg('');
    setInfoMsg('');
  };

  // Explicit state reset handler when switching modes (Sign In vs Register vs Forgot Password)
  const switchMode = (newMode: 'login' | 'signup' | 'forgot_password') => {
    setMode(newMode);
    setLoading(false);
    setErrorMsg('');
    setInfoMsg('');
  };

  // Explicit state reset handler when closing modal
  const handleModalClose = () => {
    setLoading(false);
    setErrorMsg('');
    setInfoMsg('');
    onClose();
  };

  // Reset state whenever modal opens or defaults change
  useEffect(() => {
    setLoading(false);
    setErrorMsg('');
    setInfoMsg('');
    if (isOpen) {
      setRole(defaultRole === 'admin' ? 'customer' : defaultRole);
      setMode(defaultWorkerMode || 'login');
      setShowPassword(false);
      const defaultArea = appLocation?.replace(/\(coming soon\)/i, '').trim() || 'Raghav Nagar';
      setArea(defaultArea);
    }
  }, [isOpen, defaultRole, defaultWorkerMode, appLocation]);

  if (!isOpen) return null;

  // ── 1. Sign In (Returning User) ──────────────────────────────────────────
  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    const cleanEmail = email.trim().toLowerCase();
    const cleanPassword = password.trim();

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg(isHi ? 'कृपया एक मान्य ईमेल पता दर्ज करें' : 'Please enter a valid email address');
      return;
    }

    if (!cleanPassword) {
      setErrorMsg(isHi ? 'कृपया अपना पासवर्ड दर्ज करें' : 'Please enter your password');
      return;
    }

    setLoading(true);
    try {
      // Automatically sign out previous session if a different user was logged in
      if (isSupabaseConfigured && supabase) {
        try {
          const { data: sessionData } = await supabase.auth.getSession();
          const activeEmail = sessionData?.session?.user?.email?.toLowerCase() || currentUser?.email?.toLowerCase();
          if (activeEmail && activeEmail !== cleanEmail) {
            await supabase.auth.signOut();
            clearSession();
            setCurrentUser(null);
          }
        } catch (err) {
          console.warn('Pre-login session reset note:', err);
        }
      }

      const res = await withTimeout(
        signInWithEmailPassword(cleanEmail, cleanPassword),
        10000,
        isHi
          ? 'लॉगिन में 10 सेकंड से अधिक समय लगा। कृपया पुनः प्रयास करें।'
          : 'Sign in timed out after 10 seconds. Please try again.'
      );

      if (!res.success) {
        setErrorMsg(res.message);
        return;
      }

      const userId = res.user?.id;
      let existingProfile: UserProfile | null = null;

      if (userId && !userId.startsWith('usr_')) {
        try {
          existingProfile = await withTimeout(fetchUserProfileFromSupabase(userId), 4000);
        } catch {
          // non-blocking fallback
        }
      }

      if (!existingProfile) {
        try {
          existingProfile = await withTimeout(fetchUserProfileByEmail(cleanEmail), 4000);
        } catch {
          // non-blocking fallback
        }
      }

      // If profile row doesn't exist yet in Supabase profiles table, generate and persist it
      if (!existingProfile) {
        const metadataName = res.user?.user_metadata?.full_name;
        const resolvedName =
          metadataName && metadataName.toLowerCase() !== 'customer'
            ? metadataName
            : role === 'worker'
            ? 'Service Partner'
            : 'MadadMitra User';

        existingProfile = {
          id: userId || `usr_${Date.now()}`,
          email: cleanEmail,
          fullName: resolvedName,
          phone: res.user?.user_metadata?.phone || '',
          role: role,
          city: city || 'Deoria',
          area: area || 'Deoria (All Areas)',
          createdAt: new Date().toISOString(),
        };
        try {
          await withTimeout(saveUserProfileToSupabase(existingProfile), 4000);
        } catch (saveErr) {
          console.warn('Profile save note:', saveErr);
        }
      } else {
        // If profile was previously saved with generic 'Customer', repair with user metadata full_name
        const metaName = res.user?.user_metadata?.full_name;
        if (
          existingProfile.fullName.toLowerCase() === 'customer' &&
          metaName &&
          metaName.toLowerCase() !== 'customer'
        ) {
          existingProfile.fullName = metaName;
          saveUserProfileToSupabase(existingProfile);
        }
      }

      // If user is a helper, restore helper profile from public.helpers
      if (existingProfile.role === 'worker' || role === 'worker') {
        try {
          const { data: helperRow } = await withTimeout(
            Promise.resolve(
              supabase
                .from('helpers')
                .select('*')
                .eq('user_id', userId)
                .maybeSingle()
            ),
            4000
          );

          if (helperRow) {
            const mappedWorker = mapHelperRowToWorker(helperRow);
            addWorker(mappedWorker);
          }
        } catch (hErr) {
          console.warn('Helper profile auto-restore note:', hErr);
        }
      }

      saveSession(existingProfile);
      showToast(
        isHi ? `स्वागत है, ${existingProfile.fullName}!` : `Welcome back, ${existingProfile.fullName}!`,
        'success'
      );
      onLoginSuccess(existingProfile);
      handleModalClose();
    } catch (err: unknown) {
      console.error('Sign In error:', err);
      const errMsg = err instanceof Error ? err.message : '';
      setErrorMsg(errMsg || (isHi ? 'साइन इन करने में त्रुटि हुई' : 'Sign in failed. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  // ── 2. Register (New User) ───────────────────────────────────────────────
  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    const cleanEmail = email.trim().toLowerCase();
    const cleanPassword = password.trim();

    if (!fullName.trim()) {
      setErrorMsg(isHi ? 'कृपया अपना पूरा नाम दर्ज करें' : 'Please enter your full name');
      return;
    }

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg(isHi ? 'कृपया एक मान्य ईमेल पता दर्ज करें' : 'Please enter a valid email address');
      return;
    }

    if (cleanPassword.length < 6) {
      setErrorMsg(
        isHi
          ? 'पासवर्ड कम से कम 6 अक्षरों का होना चाहिए'
          : 'Password must be at least 6 characters long'
      );
      return;
    }

    const cleanPhoneDigits = phone.replace(/\D/g, '');
    if (cleanPhoneDigits.length !== 10) {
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

    setLoading(true);
    try {
      const cleanPhone = `+91 ${cleanPhoneDigits}`;
      const res = await withTimeout(
        signUpWithEmailPassword(cleanEmail, cleanPassword, fullName.trim(), cleanPhone, role),
        10000,
        isHi
          ? 'पंजीकरण में 10 सेकंड से अधिक समय लगा। कृपया पुनः प्रयास करें।'
          : 'Registration timed out after 10 seconds. Please try again.'
      );

      if (!res.success) {
        setErrorMsg(res.message);
        return;
      }

      const userId = res.user?.id || `usr_${Date.now()}`;
      const selectedArea = area.trim() || 'Deoria (All Areas)';

      const newProfile: UserProfile = {
        id: userId,
        email: cleanEmail,
        fullName: fullName.trim(),
        phone: cleanPhone,
        role: role,
        city: city || 'Deoria',
        area: selectedArea,
        createdAt: new Date().toISOString(),
      };

      // Save profile to Supabase public.profiles
      try {
        await withTimeout(saveUserProfileToSupabase(newProfile), 4000);
      } catch (profErr) {
        console.warn('Profile save note:', profErr);
      }

      // If registered as Helper, create row in public.helpers with default unsubmitted KYC
      if (role === 'worker') {
        const helperId = ensureValidUuid();
        const primaryArea = selectedArea;
        const serviceableAreas =
          primaryArea.toLowerCase() === 'deoria (all areas)'
            ? ['Deoria (All Areas)']
            : Array.from(new Set([primaryArea, 'Deoria (All Areas)']));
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
            await withTimeout(Promise.resolve(supabase.from('helpers').upsert(helperPayload)), 4000);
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

      saveSession(newProfile);
      showToast(
        isHi
          ? `खाता सफलतापूर्वक बन गया! स्वागत है, ${newProfile.fullName}`
          : `Account created successfully! Welcome, ${newProfile.fullName}`,
        'success'
      );
      onLoginSuccess(newProfile);
      handleModalClose();
    } catch (err: unknown) {
      console.error('Sign Up error:', err);
      const errMsg = err instanceof Error ? err.message : '';
      setErrorMsg(errMsg || (isHi ? 'पंजीकरण में त्रुटि हुई' : 'Registration failed. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  // ── 3. Forgot Password Request ───────────────────────────────────────────
  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg(isHi ? 'कृपया एक मान्य ईमेल पता दर्ज करें' : 'Please enter a valid email address');
      return;
    }

    setLoading(true);
    try {
      const res = await withTimeout(
        sendPasswordResetEmail(cleanEmail),
        10000,
        isHi
          ? 'अनुरोध में 10 सेकंड से अधिक समय लगा। कृपया पुनः प्रयास करें।'
          : 'Reset link request timed out after 10 seconds. Please try again.'
      );

      if (res.success) {
        setInfoMsg(res.message);
      } else {
        setErrorMsg(res.message);
      }
    } catch (err: unknown) {
      console.error('Forgot password error:', err);
      const errMsg = err instanceof Error ? err.message : '';
      setErrorMsg(
        errMsg || (isHi ? 'रीसेट लिंक भेजने में त्रुटि हुई' : 'Failed to send reset email. Please try again.')
      );
    } finally {
      setLoading(false);
    }
  };

  const modalTitle =
    mode === 'forgot_password'
      ? isHi ? 'पासवर्ड रीसेट करें' : 'Reset Password'
      : role === 'worker'
      ? mode === 'signup'
        ? isHi ? 'हेल्पर / साथी पंजीकरण' : 'Helper / Partner Registration'
        : isHi ? 'हेल्पर / साथी लॉगिन' : 'Helper / Partner Sign In'
      : mode === 'signup'
      ? isHi ? 'ग्राहक पंजीकरण' : 'Customer Registration'
      : isHi ? 'ग्राहक लॉगिन' : 'Customer Sign In';

  return (
    <Modal isOpen={isOpen} onClose={handleModalClose} title={modalTitle}>
      <div>
        {/* Header Branding */}
        <div className="text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-600 shadow-soft">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h3 className="mt-2.5 font-display text-xl sm:text-2xl font-extrabold text-slate-900">
            {mode === 'forgot_password'
              ? isHi ? 'अपना पासवर्ड रीसेट करें' : 'Reset Your Password'
              : isHi ? 'मददमित्र में आपका स्वागत है' : 'Welcome to MadadMitra'}
          </h3>
          <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
            {mode === 'forgot_password'
              ? isHi
                ? 'अपना पंजीकृत ईमेल दर्ज करें, हम सुरक्षित रीसेट लिंक भेजेंगे'
                : 'Enter your registered email and we will send a secure reset link'
              : role === 'worker'
              ? isHi
                ? 'ईमेल और पासवर्ड से सुरक्षित लॉगिन व दैनिक बुकिंग प्राप्त करें'
                : 'Secure Email & Password authentication for Service Partners'
              : isHi
              ? 'सत्यापित घरेलू सहायकों के लिए त्वरित और सुरक्षित लॉगिन'
              : 'Direct household service bookings with Email & Password'}
          </p>
        </div>

        {/* 1. TOP ROLE TABS (Customer vs Helper) */}
        {mode !== 'forgot_password' && (
          <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => switchRole('customer')}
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
              onClick={() => switchRole('worker')}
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
        {mode !== 'forgot_password' && (
          <div className="mt-2.5 flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`flex-1 py-1.5 rounded-lg transition-all text-center ${
                mode === 'login'
                  ? 'bg-brand-600 text-white shadow-sm font-extrabold'
                  : 'text-slate-600 hover:bg-slate-200/60'
              }`}
            >
              {isHi ? 'साइन इन (पुराने उपयोगकर्ता)' : 'Sign In'}
            </button>
            <button
              type="button"
              onClick={() => switchMode('signup')}
              className={`flex-1 py-1.5 rounded-lg transition-all text-center ${
                mode === 'signup'
                  ? 'bg-brand-600 text-white shadow-sm font-extrabold'
                  : 'text-slate-600 hover:bg-slate-200/60'
              }`}
            >
              {isHi ? 'पंजीकरण (नया खाता)' : 'Register (New Account)'}
            </button>
          </div>
        )}

        {/* Alerts & Notifications */}
        {errorMsg && (
          <div className="mt-3 flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 p-2.5 text-xs text-red-700 font-medium animate-shake">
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

        {/* ── MODE A: SIGN IN ───────────────────────────────────────────── */}
        {mode === 'login' && (
          <form onSubmit={handleSignIn} className="mt-3.5 space-y-3.5 text-left">
            {/* Email Address */}
            <div>
              <label className="text-xs font-bold text-slate-700">
                {isHi ? 'ईमेल पता *' : 'Email Address *'}
              </label>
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
            </div>

            {/* Password */}
            <div>
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700">
                  {isHi ? 'पासवर्ड *' : 'Password *'}
                </label>
                <button
                  type="button"
                  onClick={() => switchMode('forgot_password')}
                  className="text-[11px] font-bold text-brand-600 hover:text-brand-700 hover:underline transition-colors"
                >
                  {isHi ? 'पासवर्ड भूल गए?' : 'Forgot Password?'}
                </button>
              </div>
              <div className="relative mt-1">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="input pl-10 pr-10 text-xs sm:text-sm font-medium"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 focus:outline-none"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full mt-4 flex items-center justify-center gap-2 py-3 text-xs sm:text-sm font-bold shadow-soft"
            >
              {loading ? (
                <span className="flex items-center gap-2">
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  <span>{isHi ? 'साइन इन हो रहा है...' : 'Signing In...'}</span>
                </span>
              ) : (
                <>
                  <span>{isHi ? 'साइन इन करें' : 'Sign In'}</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>

            <div className="text-center pt-2">
              <button
                type="button"
                onClick={() => switchMode('signup')}
                className="text-xs text-slate-500 hover:text-slate-800 font-medium"
              >
                {isHi ? 'खाता नहीं है? ' : "Don't have an account? "}
                <strong className="text-brand-600 hover:underline">
                  {isHi ? 'नया खाता बनाएं' : 'Register Now'}
                </strong>
              </button>
            </div>
          </form>
        )}

        {/* ── MODE B: REGISTER ──────────────────────────────────────────── */}
        {mode === 'signup' && (
          <form onSubmit={handleSignUp} className="mt-3.5 space-y-3 text-left">
            {/* Full Name */}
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

            {/* Email Address */}
            <div>
              <label className="text-xs font-bold text-slate-700">
                {isHi ? 'ईमेल पता *' : 'Email Address *'}
              </label>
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
            </div>

            {/* Password */}
            <div>
              <label className="text-xs font-bold text-slate-700">
                {isHi ? 'पासवर्ड (कम से कम 6 अक्षर) *' : 'Password (min. 6 characters) *'}
              </label>
              <div className="relative mt-1">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="input pl-10 pr-10 text-xs sm:text-sm font-medium"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 focus:outline-none"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {/* 10-Digit Mobile Number */}
            <div>
              <label className="text-xs font-bold text-slate-700">
                {isHi ? '10-अंकों का मोबाइल नंबर *' : '10-Digit Mobile Number (for customer/helper calls) *'}
              </label>
              <div className="relative mt-1 flex">
                <span className="inline-flex items-center rounded-l-xl border border-r-0 border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-600">
                  <Phone className="h-3.5 w-3.5 mr-1 text-slate-400" />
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

            {/* City & Area */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-700 flex items-center justify-between">
                  <span>{isHi ? 'शहर (City)' : 'City'}</span>
                  <span className="text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded font-bold">
                    Active Hub
                  </span>
                </label>
                <div className="relative mt-1">
                  <input
                    type="text"
                    readOnly
                    value="Deoria"
                    className="input text-xs bg-slate-100 text-slate-700 font-bold cursor-not-allowed border-slate-200"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700">
                  {isHi ? 'इलाका / मोहल्ला *' : 'Area / Locality *'}
                </label>
                <div className="relative mt-1">
                  <MapPin className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <select
                    required
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                    className="input pl-8 text-xs bg-white font-medium"
                  >
                    {DEORIA_CUSTOMER_AREAS.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Helper-specific fields: Skill, Experience, Rate */}
            {role === 'worker' && (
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
                  <span>{isHi ? 'खाता बनाया जा रहा है...' : 'Creating Account...'}</span>
                </span>
              ) : (
                <>
                  <span>
                    {isHi ? 'खाता बनाएं' : 'Create Account'}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>

            <div className="text-center pt-2">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="text-xs text-slate-500 hover:text-slate-800 font-medium"
              >
                {isHi ? 'पहले से खाता है? ' : 'Already have an account? '}
                <strong className="text-brand-600 hover:underline">
                  {isHi ? 'साइन इन करें' : 'Sign In'}
                </strong>
              </button>
            </div>
          </form>
        )}

        {/* ── MODE C: FORGOT PASSWORD ───────────────────────────────────── */}
        {mode === 'forgot_password' && (
          <form onSubmit={handleForgotPassword} className="mt-3.5 space-y-3.5 text-left">
            <div>
              <label className="text-xs font-bold text-slate-700">
                {isHi ? 'पंजीकृत ईमेल पता *' : 'Registered Email Address *'}
              </label>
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
                {isHi
                  ? 'हम इस ईमेल पर पासवर्ड रीसेट लिंक भेजेंगे।'
                  : "We'll send a password recovery link to this email."}
              </p>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full mt-4 flex items-center justify-center gap-2 py-3 text-xs sm:text-sm font-bold shadow-soft"
            >
              {loading ? (
                <span className="flex items-center gap-2">
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  <span>{isHi ? 'लिंक भेजा जा रहा है...' : 'Sending Reset Link...'}</span>
                </span>
              ) : (
                <>
                  <span>{isHi ? 'रीसेट लिंक भेजें' : 'Send Reset Link'}</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>

            <div className="text-center pt-2">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="text-xs font-semibold text-slate-600 hover:text-brand-600 transition-colors"
              >
                {isHi ? '← साइन इन पर वापस जाएं' : '← Back to Sign In'}
              </button>
            </div>
          </form>
        )}

        <div className="mt-5 border-t border-slate-100 pt-3">
          <p className="text-[11px] text-slate-400 flex items-center justify-center gap-1.5">
            <Lock className="h-3 w-3 text-slate-400" />
            <span>Secure Supabase Email & Password Authentication</span>
          </p>
        </div>
      </div>
    </Modal>
  );
}
