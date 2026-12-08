import React, { useState, useRef, useMemo, useEffect } from 'react';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  User,
  Loader2,
  Lock,
  Briefcase,
  AlertCircle,
  Building,
  Landmark,
  BadgeCheck,
  Clock,
  Power,
  Sparkles,
  ArrowRight,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLanguage } from '../context/LanguageContext';
import { DEORIA_CUSTOMER_AREAS, SERVICES, SERVICE_LABELS } from '../data/mockData';
import { compressImage } from '../lib/imageCompressor';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  updateUserProfileDetails,
  saveSession,
} from '../services/authService';
import {
  getTokenLedgerSummary,
  isValidHelperUpiId,
  saveHelperUpiId,
  SIGNUP_FREE_LEADS,
} from '../services/tokenLedgerService';
import AadhaarVerificationCard from './AadhaarVerificationCard';
import type { ServiceId } from '../types';

export default function ProfilePage() {
  const {
    currentUser,
    setCurrentUser,
    workers,
    addWorker,
    updateWorker,
    toggleWorkerOnline,
    setView,
    showToast,
    openAuthModal,
  } = useApp();
  const { language } = useLanguage();
  const isHi = language === 'hi';

  const safeWorkers = useMemo(() => (Array.isArray(workers) ? workers : []), [workers]);
  const matchedHelper = useMemo(
    () =>
      currentUser
        ? safeWorkers.find((w) => currentUser.id && w?.user_id === currentUser.id)
        : undefined,
    [safeWorkers, currentUser]
  );
  const [hasDbHelperRecord, setHasDbHelperRecord] = useState(false);
  const isHelperMode =
    currentUser?.role === 'worker' ||
    (currentUser?.role as string) === 'helper' ||
    Boolean(matchedHelper) ||
    hasDbHelperRecord;

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Helper to extract clean 10-digit phone number without dummy fallbacks
  const parseClean10Phone = (raw?: string | null): string => {
    if (!raw) return '';
    const digits = raw.replace(/\D/g, '');
    const ten = digits.length > 10 ? digits.slice(-10) : digits;
    return ten === '9876543210' ? '' : ten;
  };

  // Helper to clean initial area (do NOT default to "Deoria (All Areas)")
  const parseCleanArea = (rawArea?: string | null): string => {
    if (!rawArea || rawArea === 'Deoria (All Areas)') return '';
    return rawArea.trim();
  };

  // Form states initialized from currentUser
  const [fullName, setFullName] = useState(currentUser?.fullName || '');
  const [phone, setPhone] = useState(parseClean10Phone(currentUser?.phone));
  const [, setCity] = useState(currentUser?.city || 'Deoria');
  const [area, setArea] = useState(parseCleanArea(currentUser?.area || matchedHelper?.area));
  const [helperService, setHelperService] = useState<string>(
    currentUser?.service || matchedHelper?.service || 'cleaner'
  );
  const [upiId, setUpiId] = useState<string>(currentUser?.upi_id || matchedHelper?.upi_id || '');
  const [kycStatus, setKycStatus] = useState<string>(
    matchedHelper?.verification_status || currentUser?.kyc?.status || 'unsubmitted'
  );
  const [aadhaarLast4, setAadhaarLast4] = useState<string>(
    matchedHelper?.aadhaar_last4 || currentUser?.kyc?.aadhaarLastFour || ''
  );
  const [helperOnline, setHelperOnline] = useState<boolean>(matchedHelper?.online ?? true);
  const [tokenBalance, setTokenBalance] = useState<number>(0);
  const [showKycForm, setShowKycForm] = useState<boolean>(false);
  const [onboardingService, setOnboardingService] = useState<string>('cleaner');
  const [isActivatingHelper, setIsActivatingHelper] = useState<boolean>(false);

  // Loading states
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState(false);

  // Resync local form state if currentUser?.id switches without remounting
  useEffect(() => {
    setHasDbHelperRecord(false);
    setFullName(currentUser?.fullName || '');
    setPhone(parseClean10Phone(currentUser?.phone));
    setCity(currentUser?.city || 'Deoria');
    setArea(parseCleanArea(currentUser?.area || matchedHelper?.area));
    setHelperService(currentUser?.service || matchedHelper?.service || 'cleaner');
    setUpiId(currentUser?.upi_id || matchedHelper?.upi_id || '');
    setKycStatus(matchedHelper?.verification_status || currentUser?.kyc?.status || 'unsubmitted');
    setAadhaarLast4(matchedHelper?.aadhaar_last4 || currentUser?.kyc?.aadhaarLastFour || '');
    setHelperOnline(matchedHelper?.online ?? true);
  }, [currentUser?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Actively fetch real saved profile from Supabase on mount
  useEffect(() => {
    const activeUserId = currentUser?.id;
    if (!activeUserId) return;
    let isMounted = true;

    async function loadFreshProfile() {
      try {
        if (isSupabaseConfigured && supabase) {
          const { data, error } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', activeUserId)
            .maybeSingle();

          if (data && !error && isMounted) {
            if (data.full_name) setFullName(data.full_name);
            const clean10 = parseClean10Phone(data.phone);
            setPhone(clean10);
            if (data.city) setCity(data.city);
            const cleanLoc = parseCleanArea(data.area);
            setArea(cleanLoc);
            if (data.upi_id) setUpiId(data.upi_id);

            let helperRowData: Record<string, unknown> | null = null;
            const { data: hRow } = await supabase
              .from('helpers')
              .select('*')
              .eq('user_id', activeUserId)
              .maybeSingle();
            helperRowData = hRow as Record<string, unknown> | null;
            if (hRow && isMounted) {
              setHasDbHelperRecord(true);
              if (hRow.service_category) setHelperService(hRow.service_category);
              if (hRow.primary_area) setArea(parseCleanArea(hRow.primary_area) || cleanLoc);
              if (hRow.upi_id) setUpiId(hRow.upi_id);
              if (hRow.verification_status) setKycStatus(hRow.verification_status);
              if (hRow.aadhaar_last4) setAadhaarLast4(hRow.aadhaar_last4);
              if (typeof hRow.is_online === 'boolean') setHelperOnline(hRow.is_online);
            }

            // Sync app context so navbar and other views have real data
            setCurrentUser((prev) => {
              if (!prev) return prev;
              const updated = {
                ...prev,
                fullName: data.full_name || prev.fullName,
                phone: data.phone || prev.phone,
                city: data.city || prev.city,
                area: (helperRowData?.primary_area as string | undefined) || data.area || prev.area,
                avatarUrl: data.avatar_url || prev.avatarUrl,
                upi_id: (helperRowData?.upi_id as string | undefined) || data.upi_id || prev.upi_id,
                service: ((helperRowData?.service_category as ServiceId | undefined) || prev.service),
                kyc: helperRowData
                  ? {
                      aadhaarLastFour: (helperRowData.aadhaar_last4 as string | undefined) || prev.kyc?.aadhaarLastFour || '',
                      status:
                        ((helperRowData.verification_status as 'unverified' | 'pending' | 'verified' | 'rejected') ||
                        (helperRowData.is_verified ? 'verified' : 'unverified')),
                    }
                  : prev.kyc,
              };
              saveSession(updated);
              return updated;
            });
          }
        }
      } catch (err) {
        console.warn('Could not fetch fresh profile in ProfilePage:', err);
      }
    }

    loadFreshProfile();
    return () => {
      isMounted = false;
    };
  }, [currentUser?.id, setCurrentUser]);

  // Keep helper online status and ledger-backed token balance synced inside unified Profile
  useEffect(() => {
    const activeUserId = currentUser?.id;
    if (!activeUserId || !isHelperMode) return;
    let active = true;
    const helperKey = matchedHelper?.id || activeUserId;
    if (matchedHelper && typeof matchedHelper.online === 'boolean') {
      setHelperOnline(matchedHelper.online);
    }
    getTokenLedgerSummary(helperKey, activeUserId)
      .then((summary) => {
        if (active) setTokenBalance(Number(summary?.balance ?? 0));
      })
      .catch(() => {
        if (active) setTokenBalance(0);
      });
    return () => {
      active = false;
    };
  }, [currentUser?.id, isHelperMode, matchedHelper]);

  // Compute initials
  const userInitial = useMemo(() => {
    const name = fullName.trim() || currentUser?.fullName?.trim() || currentUser?.email || 'U';
    return name.charAt(0).toUpperCase();
  }, [fullName, currentUser]);

  // If not logged in, show prompt
  if (!currentUser) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="card p-8 shadow-card border border-slate-100 rounded-3xl">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
            <User className="h-8 w-8" />
          </div>
          <h2 className="text-xl font-bold text-slate-900">
            {isHi ? 'कृपया पहले साइन इन करें' : 'Please Sign In First'}
          </h2>
          <p className="mt-2 text-sm text-slate-500">
            {isHi
              ? 'अपना प्रोफ़ाइल देखने और संपादित करने के लिए साइन इन करें।'
              : 'Sign in to view and edit your profile details, phone number, and preferences.'}
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <button
              onClick={() => openAuthModal('customer', 'login')}
              className="btn-primary px-6 py-2.5 text-sm font-bold rounded-xl"
            >
              {isHi ? 'साइन इन करें' : 'Sign In'}
            </button>
            <button
              onClick={() => setView('home')}
              className="btn-ghost px-5 py-2.5 text-sm font-semibold rounded-xl"
            >
              {isHi ? 'होम पर जाएं' : 'Back to Home'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Handle Photo File Pick & Compression to 256x256 JPEG @ 0.75
  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast(isHi ? 'कृपया एक वैध फोटो चुनें' : 'Please select a valid image file', 'error');
      return;
    }

    try {
      setIsUploadingPhoto(true);

      // 1. Client-Side HTML5 Canvas Crop & Auto-Compression to 256x256px JPEG @ 0.75
      const compressedFile = await compressImage(file, {
        maxWidth: 256,
        maxHeight: 256,
        quality: 0.75,
        mimeType: 'image/jpeg',
        cropSquare: true,
      });

      let avatarUrl = '';

      // 2. Upload to Supabase Storage 'avatars' bucket
      if (isSupabaseConfigured && supabase) {
        const filePath = `${currentUser.id}/avatar_${Date.now()}.jpg`;
        const { error: uploadError } = await supabase.storage
          .from('avatars')
          .upload(filePath, compressedFile, {
            upsert: true,
            contentType: 'image/jpeg',
          });

        if (uploadError) {
          console.warn('Avatar upload failed, falling back to data URL:', uploadError.message);
          avatarUrl = await new Promise<string>((res) => {
            const reader = new FileReader();
            reader.onload = () => res(reader.result as string);
            reader.readAsDataURL(compressedFile);
          });
        } else {
          const { data: urlData } = supabase.storage.from('avatars').getPublicUrl(filePath);
          avatarUrl = urlData.publicUrl;
        }

        // 3. Save avatar URL into public.profiles
        await updateUserProfileDetails(
          currentUser.id,
          { avatarUrl },
          currentUser.role
        );
      } else {
        // Fallback for offline / demo mode
        avatarUrl = await new Promise<string>((res) => {
          const reader = new FileReader();
          reader.onload = () => res(reader.result as string);
          reader.readAsDataURL(compressedFile);
        });
      }

      // 4. Update local user state & persist session
      const updatedUser = {
        ...currentUser,
        avatarUrl,
      };
      setCurrentUser(updatedUser);
      saveSession(updatedUser);

      showToast(
        isHi ? 'प्रोफ़ाइल फोटो सफलतापूर्वक अपडेट हुई!' : 'Profile photo updated successfully!',
        'success'
      );
    } catch (err: unknown) {
      console.error('Error updating avatar:', err);
      showToast(err instanceof Error ? err.message : 'Failed to update profile photo', 'error');
    } finally {
      setIsUploadingPhoto(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  // Handle Form Submission
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(false);

    const cleanName = fullName.trim();
    const cleanPhoneDigits = phone.trim().replace(/\D/g, '');

    if (!cleanName || cleanName.length < 2) {
      setFormError(isHi ? 'कृपया अपना पूरा नाम दर्ज करें।' : 'Please enter your valid full name.');
      return;
    }

    if (cleanPhoneDigits && (cleanPhoneDigits.length !== 10 || !/^[6-9]\d{9}$/.test(cleanPhoneDigits))) {
      setFormError(
        isHi
          ? 'कृपया एक मान्य 10-अंकों का भारतीय मोबाइल नंबर दर्ज करें।'
          : 'Please enter a valid 10-digit Indian mobile number.'
      );
      return;
    }

    const savedPhone = cleanPhoneDigits ? `+91 ${cleanPhoneDigits}` : '';
    const cleanArea = area.trim();
    const cleanUpi = upiId.trim();

    if (isHelperMode && cleanUpi && !isValidHelperUpiId(cleanUpi)) {
      setFormError(
        isHi
          ? 'मान्य UPI ID दर्ज करें (जैसे yourname@okaxis या 9876543210@ybl)।'
          : 'Please enter a valid UPI ID (e.g. yourname@okaxis or 9876543210@ybl).'
      );
      return;
    }

    try {
      setIsSaving(true);

      // 1. Update in Supabase profiles & sync to helpers if role is worker/helper
      await updateUserProfileDetails(
        currentUser.id,
        {
          fullName: cleanName,
          phone: savedPhone,
          city: 'Deoria',
          area: cleanArea || DEORIA_CUSTOMER_AREAS[0],
          ...(isHelperMode ? { service: helperService as ServiceId, upi_id: cleanUpi } : {}),
        },
        currentUser.role
      );

      if (isHelperMode) {
        await saveHelperUpiId(matchedHelper?.id || '', currentUser.id, cleanUpi);
        if (matchedHelper) {
          updateWorker({
            ...matchedHelper,
            name: cleanName,
            phone: savedPhone,
            service: helperService as ServiceId,
            service_category: helperService,
            area: cleanArea || DEORIA_CUSTOMER_AREAS[0],
            primary_area: cleanArea || DEORIA_CUSTOMER_AREAS[0],
            upi_id: cleanUpi || undefined,
          });
        }
      }

      // 2. Update local state
      const updatedUser = {
        ...currentUser,
        fullName: cleanName,
        phone: savedPhone,
        city: 'Deoria',
        area: cleanArea || DEORIA_CUSTOMER_AREAS[0],
        ...(isHelperMode ? { service: helperService as ServiceId, upi_id: cleanUpi } : {}),
      };
      setCurrentUser(updatedUser);
      saveSession(updatedUser);

      setFormSuccess(true);
      showToast(
        isHi ? 'प्रोफ़ाइल सफलतापूर्वक अपडेट की गई!' : 'Profile updated successfully!',
        'success'
      );
      setTimeout(() => setFormSuccess(false), 3500);
    } catch (err: unknown) {
      console.error('Error saving profile:', err);
      setFormError(err instanceof Error ? err.message : 'Failed to update profile. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleBack = () => {
    setView('home');
  };

  const handleToggleHelperOnline = async () => {
    const nextOnline = !helperOnline;
    setHelperOnline(nextOnline);
    if (matchedHelper?.id) {
      toggleWorkerOnline(matchedHelper.id);
    } else if (isSupabaseConfigured && supabase && currentUser?.id) {
      await supabase
        .from('helpers')
        .update({ is_online: nextOnline, updated_at: new Date().toISOString() })
        .eq('user_id', currentUser.id);
    }
    showToast(
      nextOnline ? 'You are now Online for Deoria job alerts' : 'You are now Offline',
      'info'
    );
  };

  const handleActivateHelperFromProfile = async () => {
    if (!currentUser) return;
    const cleanPhoneDigits = phone.trim().replace(/\D/g, '');
    const resolvedPhone = cleanPhoneDigits ? `+91 ${cleanPhoneDigits}` : currentUser.phone || '';
    const resolvedArea = area.trim() || DEORIA_CUSTOMER_AREAS[0];

    setIsActivatingHelper(true);
    try {
      if (isSupabaseConfigured && supabase && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(currentUser.id)) {
        await supabase
          .from('profiles')
          .update({ role: 'worker', updated_at: new Date().toISOString() })
          .eq('id', currentUser.id);
      }

      const newHelperId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `w_live_${Date.now()}`;

      addWorker({
        id: newHelperId,
        user_id: currentUser.id,
        name: fullName.trim() || currentUser.fullName || 'Service Partner',
        phone: resolvedPhone,
        upi_id: upiId.trim() || undefined,
        service: onboardingService as ServiceId,
        service_category: onboardingService,
        city: 'Deoria',
        area: resolvedArea,
        primary_area: resolvedArea,
        serviceable_areas:
          resolvedArea.toLowerCase() === 'deoria (all areas)'
            ? ['Deoria (All Areas)']
            : Array.from(new Set([resolvedArea, 'Deoria (All Areas)'])),
        pricePerVisit: 200,
        online: true,
        is_online: true,
        verified: false,
        is_verified: false,
        verification_status: 'unsubmitted',
        rating: 5.0,
        jobs: 0,
        avatarColor: 'bg-emerald-600',
        isRealPartner: true,
      });

      const updatedUser = {
        ...currentUser,
        role: 'worker' as const,
        service: onboardingService as ServiceId,
        area: resolvedArea,
        city: 'Deoria',
      };
      setCurrentUser(updatedUser);
      saveSession(updatedUser);
      setHelperService(onboardingService);
      setHasDbHelperRecord(true);
      setShowKycForm(true);
      showToast('Helper workspace activated! Complete your Aadhaar KYC below.', 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Could not activate helper profile', 'error');
    } finally {
      setIsActivatingHelper(false);
    }
  };

  const isHelperAadhaarVerified =
    kycStatus === 'verified' ||
    matchedHelper?.verified === true ||
    currentUser?.kyc?.status === 'verified';

  return (
    <div className="min-h-screen bg-slate-50/60 pb-20 pt-4">
      <div className="mx-auto max-w-2xl px-4 sm:px-6">
        {/* Navigation & Header */}
        <div className="mb-6 flex items-center justify-between">
          <button
            onClick={handleBack}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 shadow-xs hover:bg-slate-50 active:scale-95 transition-all"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{isHi ? 'वापस जाएं' : 'Back'}</span>
          </button>

          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 border border-brand-200 px-3 py-1 text-xs font-bold text-brand-700">
            {isHelperMode ? (
              <>
                <Briefcase className="h-3.5 w-3.5" />
                <span>Helper Mode • Service Partner</span>
              </>
            ) : (
              <>
                <User className="h-3.5 w-3.5" />
                <span>Verified Customer</span>
              </>
            )}
          </span>
        </div>

        {/* Profile Card */}
        <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-soft">
          {/* Top Decorative Blue Gradient Banner */}
          <div className="h-24 sm:h-28 bg-gradient-to-r from-brand-600 via-brand-700 to-indigo-800 relative">
            <div className="absolute inset-0 opacity-10 bg-[radial-gradient(#fff_1px,transparent_1px)] [background-size:16px_16px]" />
          </div>

          <div className="px-6 pb-6 pt-0">
            {/* Avatar & Photo Upload Widget */}
            <div className="relative -mt-12 sm:-mt-14 mb-4">
              <div className="relative inline-block">
                <div className="relative h-24 w-24 sm:h-28 sm:w-28 rounded-full border-4 border-white bg-white shadow-md overflow-hidden flex items-center justify-center">
                  {currentUser.avatarUrl ? (
                    <img
                      src={currentUser.avatarUrl}
                      alt={fullName || 'Avatar'}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="h-full w-full bg-gradient-to-tr from-brand-500 to-brand-700 text-white font-black text-3xl sm:text-4xl flex items-center justify-center select-none">
                      {userInitial}
                    </div>
                  )}

                  {/* Uploading Overlay */}
                  {isUploadingPhoto && (
                    <div className="absolute inset-0 bg-black/60 backdrop-blur-xs flex flex-col items-center justify-center text-white">
                      <Loader2 className="h-6 w-6 animate-spin text-white mb-1" />
                      <span className="text-[10px] font-bold">Uploading...</span>
                    </div>
                  )}
                </div>

                {/* Camera upload button */}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploadingPhoto}
                  className="absolute bottom-0 right-0 rounded-full border-2 border-white bg-brand-600 p-2 text-white shadow-md hover:bg-brand-700 active:scale-95 transition-all disabled:opacity-50"
                  title="Upload profile photo (auto-compressed to 256x256)"
                >
                  <Camera className="h-4 w-4" />
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/jpg"
                  onChange={handlePhotoSelect}
                  className="hidden"
                />
              </div>
            </div>

            {/* User Info Header: Role-specific Helper vs Customer summary */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-6 mb-6 border-b border-slate-100">
              <div className="min-w-0">
                <h1 className="text-xl sm:text-2xl font-black text-slate-900 leading-tight flex items-center gap-1.5">
                  <span className="truncate">{fullName || currentUser.fullName || (isHelperMode ? 'Helper Profile' : 'User Profile')}</span>
                  {isHelperMode && isHelperAadhaarVerified && (
                    <BadgeCheck className="h-5 w-5 text-emerald-600 shrink-0" />
                  )}
                </h1>
                <p className="text-xs text-slate-500 font-mono mt-0.5 truncate">
                  {isHelperMode
                    ? `${SERVICE_LABELS[helperService as keyof typeof SERVICE_LABELS] || helperService} • ${area || 'Deoria'} • ${phone ? `+91 ${phone}` : 'Deoria Partner'}`
                    : currentUser.email || (phone ? `+91 ${phone}` : 'Verified Account')}
                </p>
              </div>

              {isHelperMode ? (
                <button
                  type="button"
                  onClick={() => setView('worker')}
                  className={`inline-flex items-center gap-1.5 self-start sm:self-auto text-xs font-bold px-3 py-1.5 rounded-full border shadow-xs shrink-0 cursor-pointer ${
                    isHelperAadhaarVerified
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : kycStatus === 'pending'
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                  }`}
                >
                  {isHelperAadhaarVerified ? (
                    <>
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      <span>Aadhaar Verified{aadhaarLast4 ? ` (••${aadhaarLast4})` : ''}</span>
                    </>
                  ) : kycStatus === 'pending' ? (
                    <>
                      <Clock className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                      <span>KYC Pending Review</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="h-3.5 w-3.5 text-brand-600 shrink-0" />
                      <span>Complete Aadhaar KYC</span>
                    </>
                  )}
                </button>
              ) : (
                <div className="inline-flex items-center gap-1.5 self-start sm:self-auto text-xs text-emerald-700 font-semibold bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200 shadow-xs shrink-0">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                  <span>Phone & Identity Protected</span>
                </div>
              )}
            </div>

            {isHelperMode && (
              <div className="mb-6 grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/50 p-4 text-xs">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Service Category</span>
                  <p className="mt-0.5 font-extrabold text-slate-900">
                    {SERVICE_LABELS[helperService as keyof typeof SERVICE_LABELS] || helperService}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Deoria Locality</span>
                  <p className="mt-0.5 font-extrabold text-slate-900">{area || 'Deoria'}, Deoria</p>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Direct Payout UPI</span>
                  <p className="mt-0.5 font-mono font-bold text-slate-900 truncate">
                    {upiId || 'Not set — add below'}
                  </p>
                </div>
              </div>
            )}

            {/* Error / Success Alerts */}
            {formError && (
              <div className="mb-4 flex items-center gap-2 rounded-2xl bg-red-50 p-3.5 text-xs font-semibold text-red-700 border border-red-200">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {formSuccess && (
              <div className="mb-4 flex items-center gap-2 rounded-2xl bg-emerald-50 p-3.5 text-xs font-semibold text-emerald-700 border border-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{isHi ? 'प्रोफ़ाइल विवरण सहेजा गया!' : 'Profile details saved successfully!'}</span>
              </div>
            )}

            {/* Profile Edit Form */}
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Full Name */}
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    {isHi ? 'पूरा नाम' : 'Full Name'} <span className="text-brand-600">*</span>
                  </label>
                  <div className="relative">
                    <User className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={isHi ? 'उदा. आलोक मौर्य' : 'e.g. Alok Maurya'}
                      required
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-10 pr-3.5 py-2.5 text-xs sm:text-sm font-semibold text-slate-900 focus:border-brand-500 focus:bg-white focus:outline-hidden transition-all shadow-inner-xs"
                    />
                  </div>
                </div>

                {/* 10-Digit Mobile Number */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    {isHi ? '10-अंकों का मोबाइल नंबर' : '10-Digit Mobile Number'} <span className="text-brand-600">*</span>
                  </label>
                  <div className="relative">
                    <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <div className="absolute left-9 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 select-none">
                      +91
                    </div>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => {
                        const val = e.target.value.replace(/\D/g, '').slice(0, 10);
                        setPhone(val);
                      }}
                      placeholder={isHi ? '10-अंकों का मोबाइल नंबर दर्ज करें' : 'Enter 10-digit mobile number'}
                      maxLength={10}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-16 pr-3.5 py-2.5 text-xs sm:text-sm font-semibold text-slate-900 focus:border-brand-500 focus:bg-white focus:outline-hidden transition-all shadow-inner-xs"
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {isHi ? 'बुकिंग व OTP कॉल के लिए उपयोग किया जाता है' : 'Used for booking coordination & direct call updates'}
                  </p>
                </div>

                {/* Email Address (Read-Only) */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center justify-between">
                    <span>{isHi ? 'ईमेल पता' : 'Email Address'}</span>
                    <span className="text-[10px] font-bold text-slate-400 flex items-center gap-1">
                      <Lock className="h-2.5 w-2.5" /> Read-only
                    </span>
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="email"
                      value={currentUser.email || 'No email attached'}
                      disabled
                      className="w-full rounded-xl border border-slate-200 bg-slate-100/70 pl-10 pr-3.5 py-2.5 text-xs sm:text-sm font-mono text-slate-500 cursor-not-allowed select-none"
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {isHi ? 'सुरक्षा कारणों से ईमेल लॉक है' : 'Managed by Supabase Authentication'}
                  </p>
                </div>

                {/* City (Locked to Deoria) */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      {isHi ? 'शहर' : 'City'}
                    </label>
                    <span className="text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded font-bold">
                      Active Hub
                    </span>
                  </div>
                  <div className="relative">
                    <Building className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="text"
                      readOnly
                      value="Deoria"
                      className="w-full rounded-xl border border-slate-200 bg-slate-100 pl-10 pr-3.5 py-2.5 text-xs sm:text-sm font-bold text-slate-700 cursor-not-allowed shadow-inner-xs"
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {isHi ? 'मुख्य परिचालन केंद्र: देवरिया' : 'Primary active hub: Deoria'}
                  </p>
                </div>

                {/* Area / Locality: Clean Dropdown */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    {isHi ? 'इलाका / मोहल्ला' : 'Area / Locality'}
                  </label>
                  <div className="relative">
                    <MapPin className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <select
                      value={area || DEORIA_CUSTOMER_AREAS[0]}
                      onChange={(e) => setArea(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 py-2.5 text-xs sm:text-sm font-semibold text-slate-900 focus:border-brand-500 focus:outline-hidden transition-all shadow-inner-xs cursor-pointer"
                    >
                      {DEORIA_CUSTOMER_AREAS.map((loc) => (
                        <option key={loc} value={loc}>
                          {loc}
                        </option>
                      ))}
                    </select>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {isHelperMode
                      ? isHi
                        ? 'इस इलाके के लिए आपको अधिक बुकिंग प्राथमिकता मिलेगी'
                        : 'Your primary Deoria locality for matching nearby customer requests'
                      : isHi
                      ? 'निकटतम सेवा सहायता के लिए'
                      : 'Used to dispatch verified helpers in your exact locality'}
                  </p>
                </div>

                {isHelperMode && (
                  <>
                    {/* Helper Service Category */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        {isHi ? 'सेवा श्रेणी' : 'Service Category'}
                      </label>
                      <div className="relative">
                        <Briefcase className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                        <select
                          value={helperService}
                          onChange={(e) => setHelperService(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 py-2.5 text-xs sm:text-sm font-semibold text-slate-900 focus:border-brand-500 focus:outline-hidden transition-all shadow-inner-xs cursor-pointer"
                        >
                          {SERVICES.map((svc) => (
                            <option key={svc.id} value={svc.id}>
                              {svc.title}
                            </option>
                          ))}
                        </select>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {isHi ? 'आपकी मुख्य सेवा श्रेणी' : 'Category shown to Deoria customers'}
                      </p>
                    </div>

                    {/* Editable Personal UPI ID */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        {isHi ? 'सीधे भुगतान के लिए UPI ID' : 'Personal UPI ID (Direct Payouts)'}
                      </label>
                      <div className="relative">
                        <Landmark className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                        <input
                          type="text"
                          value={upiId}
                          onChange={(e) => setUpiId(e.target.value.replace(/\s+/g, ''))}
                          placeholder="e.g. yourname@okaxis or 9876543210@ybl"
                          className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 py-2.5 text-xs sm:text-sm font-mono font-semibold text-slate-900 focus:border-brand-500 focus:outline-hidden transition-all shadow-inner-xs"
                        />
                      </div>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {isHi
                          ? 'काम स्वीकार करने के बाद ही ग्राहक को दिखता है'
                          : 'Kept private until you accept a booking'}
                      </p>
                    </div>
                  </>
                )}
              </div>

              {/* Security & Guarantee Note */}
              <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4 mt-6">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="h-5 w-5 text-brand-600 shrink-0 mt-0.5" />
                  <div className="text-xs text-slate-600 leading-relaxed">
                    <p className="font-bold text-slate-800">
                      {isHelperMode
                        ? isHi
                          ? 'पार्टनर KYC और सीधा भुगतान सुरक्षा'
                          : 'Helper KYC & Direct Payout Protection'
                        : isHi
                        ? 'मददमित्र सुरक्षा वादा'
                        : 'MadadMitra Privacy & Security'}
                    </p>
                    <p className="mt-0.5 text-slate-500">
                      {isHelperMode
                        ? isHi
                          ? 'आपके आधार दस्तावेज़ निजी बकेट में सुरक्षित रहते हैं और आपकी UPI ID केवल बुकिंग स्वीकार करने के बाद ग्राहक को दिखती है।'
                          : 'Your KYC documents are stored in a private bucket and your UPI ID is revealed only after you accept a booking. Customers pay 100% of the service charge directly to you.'
                        : isHi
                        ? 'आपका फोन नंबर और व्यक्तिगत जानकारी केवल सक्रिय सेवा कॉल के लिए सुरक्षित रखी जाती है। हम कोई भी अनचाहे प्रचार कॉल नहीं करते।'
                        : 'Your personal information and contact number are strictly used for booking fulfillment. We never sell your data or place unsolicited spam calls.'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleBack}
                  className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-50 active:scale-95 transition-all"
                >
                  {isHi ? 'रद्द करें' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="btn-primary inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-xs sm:text-sm font-bold shadow-soft active:scale-95 transition-all disabled:opacity-50"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{isHi ? 'सहेजा जा रहा है...' : 'Saving Changes...'}</span>
                    </>
                  ) : (
                    <span>{isHi ? 'विवरण सहेजें' : 'Save Changes'}</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* SECTION 2: HELPER WORKSPACE SECTION (Shown automatically for helpers) */}
        {isHelperMode ? (
          <div className="mt-6 space-y-5">
            <div className="rounded-3xl border border-emerald-200 bg-white p-5 sm:p-6 shadow-soft space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <span className="badge bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-black uppercase">
                    Helper Workspace
                  </span>
                  <h2 className="font-display text-lg sm:text-xl font-black text-slate-900 mt-1">
                    Availability, Tokens, UPI &amp; KYC
                  </h2>
                  <p className="text-xs text-slate-500">
                    Manage your Deoria helper settings directly here — no mode switching needed.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setView('worker')}
                  className="btn-secondary py-2 px-3.5 text-xs font-bold inline-flex items-center gap-1.5 self-start sm:self-center cursor-pointer"
                >
                  <span>Live Job Alerts &amp; OTPs</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* 4-Card Workspace Overview */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {/* Online / Offline Availability */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 flex items-center justify-between gap-3">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Availability
                    </span>
                    <p className="font-bold text-slate-900 text-sm mt-0.5 flex items-center gap-1.5">
                      <span
                        className={`h-2 w-2 rounded-full ${helperOnline ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`}
                      />
                      <span>{helperOnline ? 'Online for Jobs' : 'Offline'}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleToggleHelperOnline}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-all cursor-pointer ${
                      helperOnline
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        : 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                    }`}
                  >
                    <Power className="h-3.5 w-3.5" />
                    <span>{helperOnline ? 'Go Offline' : 'Go Online'}</span>
                  </button>
                </div>

                {/* Lead Acceptance Credits Balance */}
                <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 flex items-center justify-between gap-3">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 flex items-center gap-1">
                      <Sparkles className="h-3 w-3" /> Acceptance Credits
                    </span>
                    <p className="font-display text-xl font-black text-slate-950 mt-0.5">
                      {tokenBalance} <span className="text-xs font-bold text-amber-800">Credits</span>
                    </p>
                    <p className="text-[11px] text-amber-900 mt-0.5">
                      0% commission • {SIGNUP_FREE_LEADS} Free Acceptance Credits on signup • 1 Credit = 1 Accepted Job
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setView('partner-pass')}
                    className="btn bg-amber-400 hover:bg-amber-300 text-slate-950 py-2 px-3 text-xs font-black rounded-xl shrink-0 cursor-pointer"
                  >
                    Partner Pass
                  </button>
                </div>

                {/* Personal UPI Summary */}
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Personal UPI ID
                  </span>
                  <p className="font-mono text-xs sm:text-sm font-bold text-slate-900 mt-1 truncate">
                    {upiId || 'Not set — enter UPI ID in form above'}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Revealed to customers only after you accept a booking.
                  </p>
                </div>

                {/* KYC Verification Status + Toggle */}
                <div className="rounded-2xl border border-slate-200 bg-white p-4 flex items-center justify-between gap-3">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      KYC Verification
                    </span>
                    <p className="font-bold text-sm mt-1 text-slate-900">
                      {isHelperAadhaarVerified
                        ? `Aadhaar Verified${aadhaarLast4 ? ` (••${aadhaarLast4})` : ''}`
                        : kycStatus === 'pending'
                        ? 'Under Deoria KYC Review'
                        : kycStatus === 'rejected'
                        ? 'KYC Rejected — Re-upload'
                        : 'Not Submitted Yet'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowKycForm((v) => !v)}
                    className="btn-ghost py-2 px-3 text-xs font-bold border border-slate-200 rounded-xl inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <span>{showKycForm ? 'Hide KYC' : isHelperAadhaarVerified ? 'View KYC' : 'Upload KYC'}</span>
                    {showKycForm ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              {/* Inline Collapsible Aadhaar KYC Card inside Unified Profile */}
              {showKycForm && (
                <div className="pt-2">
                  <AadhaarVerificationCard
                    userId={currentUser.id}
                    helperName={fullName || currentUser.fullName}
                    helperPhone={phone ? `+91 ${phone}` : currentUser.phone || ''}
                    language={language}
                  />
                </div>
              )}
            </div>
          </div>
        ) : (
          /* SECTION 3: PARTNER / HELPER ONBOARDING CARD (Shown when user is not yet a helper) */
          <div className="mt-6 rounded-3xl border border-brand-200 bg-white p-5 sm:p-6 shadow-soft space-y-4">
            <div className="flex items-start gap-3">
              <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-700 border border-brand-200">
                <Briefcase className="h-5 w-5" />
              </div>
              <div>
                <span className="badge bg-amber-100 text-amber-900 text-[10px] font-black uppercase">
                  Deoria Local Helper Network
                </span>
                <h2 className="font-display text-lg font-black text-slate-900 mt-1">
                  Want to Earn on MadadMitra? Activate Your Helper Profile
                </h2>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                  0% commission. ₹10 per accepted job. Get 5 free leads on signup and receive direct household payouts in Deoria.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <select
                value={onboardingService}
                onChange={(e) => setOnboardingService(e.target.value)}
                aria-label="Select helper service category"
                className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-slate-900 focus:border-brand-500 focus:bg-white focus:outline-hidden"
              >
                {SERVICES.map((svc) => (
                  <option key={svc.id} value={svc.id}>
                    {svc.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={isActivatingHelper}
                onClick={handleActivateHelperFromProfile}
                className="btn-primary px-5 py-2.5 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>{isActivatingHelper ? 'Activating...' : 'Activate Helper & Complete KYC'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
