import { useState, useEffect } from 'react';
import {
  X,
  Plus,
  Minus,
  MapPin,
  ShieldCheck,
  Zap,
  Sparkles,
  Store,
  Lock,
  LogIn,
  Calendar,
  Clock,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DEORIA_CUSTOMER_AREAS } from '../data/mockData';
import {
  getPlatformFee,
  IS_PAYMENT_GATEWAY_LIVE,
  LAUNCH_PROMO_CODE,
  evaluatePromoCode,
  checkPromoRedemptionInDb,
  recordPromoRedemptionInDb,
  getPendingPromoCode,
  hasUsedLaunchPromo,
} from '../services/pricingService';
import { initiateAutoDispatch, type DispatchInitiationResult } from '../services/dispatchService';
import { insertBookingToSupabase } from '../services/bookingService';
import { parseAreaAndCity } from '../services/availabilityService';
import {
  CHECKOUT_TIME_SLOTS,
  generateSecureOtp,
  getFirstAvailableTimeSlot,
  getLocalDateString,
  isTimeSlotPassed,
  toTitleCase,
  validateDeoriaLandmark,
} from '../utils/formatters';
import BookingFeePaymentModal from './BookingFeePaymentModal';
import type { Booking, HardwarePartItem, ServiceId, ServiceItemSKU, UserProfile, Worker } from '../types';

export type PlanFrequency = 'one_time' | 'weekly' | 'monthly';

export interface AdjustedCartSku extends ServiceItemSKU {
  displayPrice: number;
  unitSuffix: string;
  displayBadge?: string;
}

export interface ConfirmedRateCardDispatch {
  dispatchResult: DispatchInitiationResult;
  servicesTotal: number;
  platformFee: number;
  totalAmount: number;
  areaName: string;
  landmark: string;
  address: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  serviceId: ServiceId;
  serviceTitle: string;
  isSubscriptionCategory: boolean;
  planFrequency: PlanFrequency;
  onChangeFrequency: (freq: PlanFrequency) => void;
  skus: AdjustedCartSku[];
  selectedSkus: Record<string, number>;
  onAddSku: (id: string) => void;
  onRemoveSku: (id: string) => void;
  parts: HardwarePartItem[];
  selectedParts: Record<string, number>;
  onAddPart: (id: string) => void;
  onRemovePart: (id: string) => void;
  preferredHelper?: Worker | null;
  onClearPreferredHelper?: () => void;
  onDispatchConfirmed: (result: ConfirmedRateCardDispatch) => void;
}

const NEUTRAL_AREA = 'Deoria (All Areas)';

function resolveProfileArea(
  user: UserProfile | null,
  selectedLocationArea: string,
  isDeoriaScope: boolean
): string {
  if (!isDeoriaScope) {
    return selectedLocationArea && !selectedLocationArea.toLowerCase().includes('all areas')
      ? selectedLocationArea
      : '';
  }

  const cleanHeaderArea = selectedLocationArea.trim();
  if (
    cleanHeaderArea &&
    !cleanHeaderArea.toLowerCase().includes('all areas') &&
    cleanHeaderArea.toLowerCase() !== 'deoria'
  ) {
    const headerMatch = DEORIA_CUSTOMER_AREAS.find(
      (a) =>
        a.toLowerCase() === cleanHeaderArea.toLowerCase() ||
        cleanHeaderArea.toLowerCase().includes(a.toLowerCase())
    );
    if (headerMatch) return headerMatch;
  }

  if (!user || !user.area) return NEUTRAL_AREA;
  const clean = user.area.trim();
  if (!clean || clean.toLowerCase().includes('all areas') || clean.toLowerCase() === 'deoria') {
    return NEUTRAL_AREA;
  }
  const found = DEORIA_CUSTOMER_AREAS.find(
    (a) => a.toLowerCase() === clean.toLowerCase() || clean.toLowerCase().includes(a.toLowerCase())
  );
  return found || NEUTRAL_AREA;
}

const FREQUENCY_LABELS: Record<PlanFrequency, string> = {
  one_time: 'One-Time',
  weekly: 'Weekly',
  monthly: 'Monthly Package',
};

export default function RateCardCheckoutModal({
  open,
  onClose,
  serviceId,
  serviceTitle,
  isSubscriptionCategory,
  planFrequency,
  onChangeFrequency,
  skus,
  selectedSkus,
  onAddSku,
  onRemoveSku,
  parts,
  selectedParts,
  onAddPart,
  onRemovePart,
  preferredHelper,
  onClearPreferredHelper,
  onDispatchConfirmed,
}: Props) {
  const { city, currentUser, workers, bookings, addBooking, cancelBooking, refreshBookings, openAuthModal, showToast } = useApp();

  const parsedLocation = parseAreaAndCity(city);
  const selectedHubCity = parsedLocation.city || 'Deoria';
  const isDeoriaScope = parsedLocation.isDeoriaScope;
  const selectedLocationArea = parsedLocation.area || NEUTRAL_AREA;

  const todayLocalDate = getLocalDateString();
  const [bookingArea, setBookingArea] = useState<string>(() =>
    resolveProfileArea(currentUser, selectedLocationArea, isDeoriaScope)
  );
  const [landmark, setLandmark] = useState('');
  const [bookingDate, setBookingDate] = useState<string>(todayLocalDate);
  const [selectedTime, setSelectedTime] = useState<string>(
    () => getFirstAvailableTimeSlot(todayLocalDate) || CHECKOUT_TIME_SLOTS[0]
  );
  const [areaError, setAreaError] = useState('');
  const [landmarkError, setLandmarkError] = useState('');
  const [isEmergency, setIsEmergency] = useState(false);
  const [promoInput, setPromoInput] = useState<string>(() => getPendingPromoCode() || '');
  const [appliedPromoCode, setAppliedPromoCode] = useState<string | null>(null);
  const [promoMessage, setPromoMessage] = useState<string>('');
  const [promoError, setPromoError] = useState<string>('');
  const [showBookingFeeGate, setShowBookingFeeGate] = useState(false);
  const [isConfirmingZeroFee, setIsConfirmingZeroFee] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const emergencyAllowed = serviceId === 'cleaner';

  useEffect(() => {
    if (!emergencyAllowed && isEmergency) {
      setIsEmergency(false);
    }
  }, [emergencyAllowed, isEmergency]);

  // Sync with header location / profile.area; reset to neutral when logged out in Deoria
  useEffect(() => {
    let active = true;
    const resolvedArea = resolveProfileArea(currentUser, selectedLocationArea, isDeoriaScope);
    if (!isDeoriaScope) {
      setBookingArea(resolvedArea);
    } else if (currentUser) {
      if (resolvedArea !== NEUTRAL_AREA) {
        setBookingArea((prev) => (prev === NEUTRAL_AREA ? resolvedArea : prev));
      }
    } else {
      setBookingArea(resolvedArea);
    }

    if (currentUser) {
      // Check public.promo_redemptions in Supabase before auto-applying MADADDO
      const pending = getPendingPromoCode();
      checkPromoRedemptionInDb(currentUser.id, LAUNCH_PROMO_CODE, bookings).then(({ redeemed }) => {
        if (!active) return;
        if (redeemed) {
          if (pending === LAUNCH_PROMO_CODE || appliedPromoCode === LAUNCH_PROMO_CODE) {
            setAppliedPromoCode(null);
            setPromoMessage('');
            setPromoError(`${LAUNCH_PROMO_CODE} has already been used on this account.`);
          }
        } else if (pending === LAUNCH_PROMO_CODE && !appliedPromoCode) {
          setPromoInput(LAUNCH_PROMO_CODE);
          setAppliedPromoCode(LAUNCH_PROMO_CODE);
          setPromoMessage(`Applied ${LAUNCH_PROMO_CODE}: ₹0 Booking Fee Today!`);
          setPromoError('');
        }
      });
    } else {
      setAppliedPromoCode(null);
      setPromoMessage('');
    }
    return () => {
      active = false;
    };
  }, [currentUser, appliedPromoCode, bookings, selectedLocationArea, isDeoriaScope]);

  if (!open) return null;

  const isMonthlyPackage = isSubscriptionCategory && planFrequency === 'monthly';

  const addedSkuItems = skus
    .map((sku) => {
      const rawQty = selectedSkus[sku.id] || 0;
      const clampedQty = isMonthlyPackage ? (rawQty > 0 ? 1 : 0) : Math.min(10, rawQty);
      return { sku, qty: clampedQty };
    })
    .filter((x) => x.qty > 0);

  const addedPartItems = parts
    .map((part) => ({ part, qty: Math.min(10, selectedParts[part.id] || 0) }))
    .filter((x) => x.qty > 0);

  const totalItems =
    addedSkuItems.reduce((sum, x) => sum + x.qty, 0) +
    addedPartItems.reduce((sum, x) => sum + x.qty, 0);

  const skusSubtotal = addedSkuItems.reduce((sum, x) => sum + x.sku.displayPrice * x.qty, 0);
  const partsSubtotal = addedPartItems.reduce((sum, x) => sum + x.part.mrp * x.qty, 0);
  const servicesTotal = skusSubtotal + partsSubtotal;

  const basePlatformFee =
    totalItems > 0
      ? getPlatformFee(servicesTotal, emergencyAllowed && isEmergency, isMonthlyPackage)
      : 0;
  const isPromoApplied =
    appliedPromoCode === LAUNCH_PROMO_CODE &&
    Boolean(currentUser?.id) &&
    !hasUsedLaunchPromo(currentUser?.id, bookings);
  const platformFee = isPromoApplied ? 0 : basePlatformFee;
  const totalAmount = servicesTotal + platformFee;

  const resolvedBookingArea = bookingArea.trim() || selectedHubCity;
  const fullAddress = `${selectedHubCity}, ${resolvedBookingArea}${landmark.trim() ? ` — ${landmark.trim()}` : ''}`;

  const handleApplyPromo = async (codeOverride?: string) => {
    const targetCode = typeof codeOverride === 'string' ? codeOverride : promoInput;
    if (typeof codeOverride === 'string') setPromoInput(codeOverride);

    const res = evaluatePromoCode(targetCode, basePlatformFee, currentUser?.id, bookings);
    if (!res.valid || !res.code) {
      setAppliedPromoCode(null);
      setPromoMessage('');
      setPromoError(res.message);
      return;
    }

    // Verify in Supabase public.promo_redemptions (user_id, promo_code)
    const { redeemed } = await checkPromoRedemptionInDb(currentUser?.id, res.code, bookings);
    if (redeemed) {
      setAppliedPromoCode(null);
      setPromoMessage('');
      setPromoError(`${LAUNCH_PROMO_CODE} has already been used on this account.`);
      return;
    }

    setAppliedPromoCode(res.code);
    setPromoMessage(res.message);
    setPromoError('');
  };

  // Step 1: Enforce sign-in gate, validate area & landmark, then either confirm ₹0 directly (MADADDO) or open gated payment modal
  const handleProceedToBookingFeePayment = async () => {
    if (!currentUser) {
      showToast('Please sign in or register to confirm your booking.', 'info');
      openAuthModal('customer', 'login');
      return;
    }

    if (totalItems === 0) {
      setSubmitError('Please keep at least one service or part in your cart.');
      return;
    }

    if (!bookingArea.trim() || (isDeoriaScope && bookingArea === NEUTRAL_AREA)) {
      setAreaError(
        isDeoriaScope
          ? 'Please select a specific Deoria colony / area (cannot leave on Select Colony).'
          : `Please enter your locality / area in ${selectedHubCity}.`
      );
      return;
    }

    const landmarkErrMsg = validateDeoriaLandmark(landmark, bookingArea, selectedHubCity);
    if (landmarkErrMsg) {
      setLandmarkError(landmarkErrMsg);
      return;
    }

    const firstAvailableForDate = getFirstAvailableTimeSlot(bookingDate);
    if (!isEmergency && bookingDate === todayLocalDate && !firstAvailableForDate) {
      setSubmitError('All daytime slots for today have passed. Please select tomorrow’s date (or Priority Dispatch for House Maid & Cleaning).');
      return;
    }

    if (!isEmergency && isTimeSlotPassed(selectedTime, bookingDate)) {
      setSubmitError('Selected time slot has already passed. Please choose an upcoming time slot.');
      return;
    }

    setAreaError('');
    setLandmarkError('');
    setSubmitError('');

    if (platformFee === 0 && isPromoApplied) {
      setIsConfirmingZeroFee(true);
      try {
        await handleBookingFeePaymentSuccess(`PROMO_${LAUNCH_PROMO_CODE}_FREE`);
      } finally {
        setIsConfirmingZeroFee(false);
      }
      return;
    }

    setShowBookingFeeGate(true);
  };

  // Step 2: Confirm ₹0 MADADDO (with unique_user_promo DB enforcement) OR verified paid booking fee
  const handleBookingFeePaymentSuccess = async (paymentRef: string) => {
    if (!currentUser?.id) return;

    const resolvedPaymentStatus = isPromoApplied ? ('promo_waived' as const) : ('booking_fee_paid' as const);

    if (isPromoApplied) {
      const { redeemed } = await checkPromoRedemptionInDb(currentUser.id, LAUNCH_PROMO_CODE, bookings);
      if (redeemed) {
        setAppliedPromoCode(null);
        setPromoMessage('');
        const errMsg = `${LAUNCH_PROMO_CODE} has already been used on this account.`;
        setPromoError(errMsg);
        setSubmitError(errMsg);
        showToast(errMsg, 'error');
        setShowBookingFeeGate(false);
        return;
      }
    } else if (!IS_PAYMENT_GATEWAY_LIVE) {
      const errMsg = 'Online Payment Gateway Activation in Progress. Use MADADDO on your first eligible booking or contact +91 7905418332 on WhatsApp.';
      setSubmitError(errMsg);
      showToast(errMsg, 'error');
      setShowBookingFeeGate(false);
      return;
    }

    // 1. Insert booking cleanly into public.bookings with valid schema columns
    const insertRes = await insertBookingToSupabase({
      customerId: currentUser.id,
      serviceName: serviceTitle,
      serviceId,
      area: resolvedBookingArea,
      landmark: landmark.trim(),
      amount: servicesTotal,
      platformFee,
      city: selectedHubCity,
    });

    if (!insertRes.success || !insertRes.booking) {
      const errMsg = insertRes.error || 'Could not place booking. Please try again.';
      setSubmitError(errMsg);
      showToast(errMsg, 'error');
      setShowBookingFeeGate(false);
      return;
    }

    const savedBooking = insertRes.booking;

    if (isPromoApplied) {
      const redemptionRes = await recordPromoRedemptionInDb({
        userId: currentUser.id,
        promoCode: LAUNCH_PROMO_CODE,
        bookingId: savedBooking.id,
      });
      if (!redemptionRes.success) {
        cancelBooking(savedBooking.id);
        setAppliedPromoCode(null);
        setPromoMessage('');
        const errMsg = redemptionRes.error || `${LAUNCH_PROMO_CODE} has already been used on this account.`;
        setPromoError(errMsg);
        setSubmitError(errMsg);
        showToast(errMsg, 'error');
        setShowBookingFeeGate(false);
        return;
      }
    }

    const startOtp = generateSecureOtp();
    const endOtp = generateSecureOtp();

    const itemizedNotes = [
      ...addedSkuItems.map((x) => `${x.sku.title} ×${x.qty} (${FREQUENCY_LABELS[planFrequency]})`),
      ...addedPartItems.map((x) => `${x.part.name} ×${x.qty}`),
      ...(preferredHelper ? [`Preferred Helper: ${toTitleCase(preferredHelper.name)}`] : []),
      isPromoApplied
        ? `₹0 Booking Fee Today (${LAUNCH_PROMO_CODE})`
        : `Booking Fee Paid Online (${paymentRef})`,
    ].join(' | ');

    // Best-effort helper auto-dispatch matching (never blocks saved booking if dispatch table columns differ)
    let dispatchRes: DispatchInitiationResult = {
      bookingId: savedBooking.id,
      status: 'searching_helper',
      current_offer_helper_id: null,
      assigned_helper: null,
      offer_expires_at: null,
      attempt_count: 1,
      rejected_helper_ids: [],
    };
    try {
      dispatchRes = await initiateAutoDispatch({
        bookingId: savedBooking.id,
        serviceCategory: serviceId,
        customerArea: resolvedBookingArea,
        city: selectedHubCity,
        landmark: landmark.trim(),
        customerId: currentUser.id,
        customerName: currentUser.fullName,
        customerPhone: currentUser.phone,
        address: fullAddress,
        amount: servicesTotal,
        platformFee,
        totalAmount,
        paymentStatus: resolvedPaymentStatus,
        isEmergency,
        isMonthlyPackage,
        bookingDate: bookingDate || todayLocalDate,
        bookingTime: isEmergency ? 'Priority Dispatch' : selectedTime,
        startJobOtp: startOtp,
        endJobOtp: endOtp,
        localWorkers: workers,
        preferredHelperId: preferredHelper?.id,
      });
    } catch (dispatchErr) {
      console.warn('Auto-dispatch match fallback (booking already saved):', dispatchErr);
    }

    const newBooking: Booking = {
      ...savedBooking,
      workerName: preferredHelper
        ? `Assigning ${toTitleCase(preferredHelper.name)}...`
        : savedBooking.workerName || 'Assigning Verified Helper...',
      preferred_helper_id: preferredHelper?.id || null,
      service: serviceId,
      date: bookingDate === todayLocalDate ? 'Today' : bookingDate,
      time: isEmergency ? 'Priority Dispatch' : selectedTime,
      status: savedBooking.status || 'pending',
      paymentStatus: resolvedPaymentStatus,
      fee: platformFee,
      platform_fee: platformFee,
      amount: servicesTotal,
      totalAmount,
      isUrgentSOS: isEmergency,
      city: selectedHubCity,
      area: resolvedBookingArea,
      landmark: landmark.trim(),
      address: fullAddress,
      notes: itemizedNotes,
      current_offer_helper_id: dispatchRes.current_offer_helper_id,
      offer_expires_at: dispatchRes.offer_expires_at,
      attempt_count: dispatchRes.attempt_count,
      rejected_helper_ids: dispatchRes.rejected_helper_ids,
      startJobOtp: startOtp,
      endJobOtp: endOtp,
    };

    addBooking(newBooking);
    await refreshBookings();
    setShowBookingFeeGate(false);

    onDispatchConfirmed({
      dispatchResult: dispatchRes,
      servicesTotal,
      platformFee,
      totalAmount,
      areaName: bookingArea,
      landmark: landmark.trim(),
      address: fullAddress,
    });
  };

  return (
    <>
      <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
        <div className="relative w-full max-w-2xl rounded-t-3xl sm:rounded-3xl bg-white border border-slate-200 shadow-elevated text-slate-900 max-h-[92dvh] flex flex-col overflow-hidden">
          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-7 space-y-5">
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 border border-brand-200 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-brand-700">
                  <Sparkles className="h-3 w-3 text-brand-600" />
                  <span>Step 1 • Checkout &amp; Bill Breakup</span>
                </span>
                <h2 className="font-display text-xl sm:text-2xl font-black text-slate-950 mt-1">
                  {serviceTitle} — Review &amp; Confirm
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Confirm your items and Deoria address, then pay only ₹{platformFee} online to dispatch.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="h-9 w-9 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 transition-colors shrink-0 cursor-pointer"
                aria-label="Close checkout"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Preferred Helper Pill */}
            {preferredHelper && (
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="inline-flex items-center gap-1 font-extrabold text-emerald-900 truncate">
                    ✓ Preferred Helper Selected: {toTitleCase(preferredHelper.name)}
                  </span>
                  <span className="hidden sm:inline text-[11px] text-emerald-700 shrink-0">
                    • {toTitleCase(preferredHelper.area, 'Deoria')}
                  </span>
                </div>
                {onClearPreferredHelper && (
                  <button
                    type="button"
                    onClick={onClearPreferredHelper}
                    className="text-[11px] font-bold text-emerald-800 hover:text-emerald-950 underline shrink-0 cursor-pointer"
                  >
                    Change
                  </button>
                )}
              </div>
            )}

            {/* Login Gate Notice when signed out */}
            {!currentUser && (
              <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-xs text-amber-950">
                  <LogIn className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-extrabold">Sign in required before confirming booking</p>
                    <p className="text-[11px] text-amber-800 mt-0.5">
                      Sign in or register so your booking is linked to your account and OTP security codes are saved.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openAuthModal('customer', 'login')}
                  className="btn bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black px-3.5 py-2 rounded-xl shrink-0 cursor-pointer"
                >
                  Sign In / Register
                </button>
              </div>
            )}

            {totalItems === 0 ? (
              <div className="py-12 text-center space-y-3">
                <p className="text-sm font-bold text-slate-700">Your service cart is empty.</p>
                <button
                  type="button"
                  onClick={onClose}
                  className="btn-primary py-2.5 px-6 text-xs font-bold rounded-xl"
                >
                  Back to Rate Card
                </button>
              </div>
            ) : (
              <>
                {/* Frequency Selector (if Cook/Cleaner) or Badge */}
                {isSubscriptionCategory ? (
                  <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div>
                      <span className="text-xs font-bold text-slate-700 block">Service Plan Frequency:</span>
                      <span className="text-[11px] text-slate-500">
                        {isMonthlyPackage
                          ? 'Monthly Package covers 25 days (1 package per service)'
                          : 'Select 1 to 10 visits or switch to Monthly Package'}
                      </span>
                    </div>
                    <div className="flex gap-1.5 shrink-0">
                      {(['one_time', 'weekly', 'monthly'] as PlanFrequency[]).map((freq) => (
                        <button
                          key={freq}
                          type="button"
                          onClick={() => onChangeFrequency(freq)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                            planFrequency === freq
                              ? 'bg-brand-600 text-white shadow-xs'
                              : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300'
                          }`}
                        >
                          {freq === 'one_time' ? 'One-Time' : freq === 'weekly' ? 'Weekly' : 'Monthly'}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between text-xs px-1">
                    <span className="font-bold text-slate-500 uppercase tracking-wider">Selected Services</span>
                    <span className="badge bg-slate-100 text-slate-700 font-bold">
                      {FREQUENCY_LABELS[planFrequency]} (Max 10 visits)
                    </span>
                  </div>
                )}

                {/* 1. SELECTED ITEMS WITH QUANTITY CONTROLS */}
                <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100 bg-white overflow-hidden">
                  {addedSkuItems.map(({ sku, qty }) => (
                    <div key={sku.id} className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-slate-900 text-xs sm:text-sm break-words leading-snug">{sku.title}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5 break-words">
                          ₹{sku.displayPrice} {sku.unitSuffix || '/ visit'} • {FREQUENCY_LABELS[planFrequency]}
                        </p>
                      </div>
                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                        {isMonthlyPackage ? (
                          <div className="flex items-center gap-2">
                            <span className="badge bg-brand-50 text-brand-800 border border-brand-200 text-[11px] font-bold px-2.5 py-1">
                              1 Monthly Pkg
                            </span>
                            <button
                              type="button"
                              onClick={() => onRemoveSku(sku.id)}
                              className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 bg-brand-50 border border-brand-200 p-1 rounded-xl">
                            <button
                              type="button"
                              onClick={() => onRemoveSku(sku.id)}
                              className="h-7 w-7 rounded-lg bg-white text-brand-700 font-bold flex items-center justify-center hover:bg-brand-100 shadow-2xs cursor-pointer"
                              aria-label={`Decrease ${sku.title}`}
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="font-extrabold text-brand-900 text-xs px-1.5 select-none">
                              {qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => onAddSku(sku.id)}
                              disabled={qty >= 10}
                              className="h-7 w-7 rounded-lg bg-brand-600 text-white font-bold flex items-center justify-center hover:bg-brand-700 disabled:opacity-40 disabled:cursor-not-allowed shadow-2xs cursor-pointer"
                              aria-label={`Increase ${sku.title}`}
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                        <span className="font-extrabold text-slate-900 text-sm w-16 text-right">
                          ₹{sku.displayPrice * qty}
                        </span>
                      </div>
                    </div>
                  ))}

                  {addedPartItems.map(({ part, qty }) => (
                    <div key={part.id} className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 bg-amber-50/20">
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-slate-900 text-xs sm:text-sm flex items-start sm:items-center gap-1.5 leading-snug">
                          <Store className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
                          <span className="break-words">{part.name}</span>
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5 break-words">
                          ₹{part.mrp} Store MRP • {part.hardwareStoreShop}
                        </p>
                      </div>
                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                        <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-300 p-1 rounded-xl">
                          <button
                            type="button"
                            onClick={() => onRemovePart(part.id)}
                            className="h-7 w-7 rounded-lg bg-white text-slate-900 font-bold flex items-center justify-center hover:bg-amber-100 shadow-2xs cursor-pointer"
                            aria-label={`Decrease ${part.name}`}
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="font-extrabold text-slate-900 text-xs px-1.5 select-none">{qty}</span>
                          <button
                            type="button"
                            onClick={() => onAddPart(part.id)}
                            disabled={qty >= 10}
                            className="h-7 w-7 rounded-lg bg-amber-400 text-slate-950 font-bold flex items-center justify-center hover:bg-amber-300 disabled:opacity-40 disabled:cursor-not-allowed shadow-2xs cursor-pointer"
                            aria-label={`Increase ${part.name}`}
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <span className="font-extrabold text-slate-900 text-sm w-16 text-right">
                          ₹{part.mrp * qty}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Optional Priority Emergency Toggle (House Maid & Cleaning Only) */}
                {emergencyAllowed && (
                  <label className="flex items-center justify-between p-3.5 rounded-2xl border border-amber-200 bg-amber-50/50 hover:bg-amber-50 cursor-pointer">
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={isEmergency}
                        onChange={(e) => setIsEmergency(e.target.checked)}
                        className="rounded text-amber-600 focus:ring-amber-500 h-4 w-4"
                      />
                      <div>
                        <p className="text-xs font-extrabold text-amber-950">
                          🚨 Priority Dispatch (+₹30 Fee)
                        </p>
                        <p className="text-[11px] text-amber-800">
                          Available for House Maid &amp; Cleaning in Deoria
                        </p>
                      </div>
                    </div>
                    <Zap className="h-4 w-4 text-amber-600 shrink-0" />
                  </label>
                )}

                {/* Launch Promo Code (MADADDO) */}
                <div className="rounded-2xl border border-violet-200 bg-violet-50/40 p-3.5 sm:p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-violet-950 flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-violet-600 shrink-0" />
                      <span>Promo Code (First Booking ₹0 Fee)</span>
                    </span>
                    {!isPromoApplied && (!currentUser || !hasUsedLaunchPromo(currentUser.id, bookings)) && (
                      <button
                        type="button"
                        onClick={() => handleApplyPromo(LAUNCH_PROMO_CODE)}
                        className="text-[11px] font-black text-violet-700 bg-white border border-violet-300 hover:bg-violet-100 px-2.5 py-1 rounded-lg cursor-pointer"
                      >
                        Apply {LAUNCH_PROMO_CODE}
                      </button>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={promoInput}
                      onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                      placeholder="Enter code (e.g. MADADDO)"
                      className="input flex-1 text-xs font-bold uppercase bg-white py-2 px-3"
                    />
                    {isPromoApplied ? (
                      <button
                        type="button"
                        onClick={() => {
                          setAppliedPromoCode(null);
                          setPromoMessage('');
                          setPromoError('');
                        }}
                        className="btn bg-white border border-slate-300 text-slate-700 text-xs font-bold px-3 py-2 rounded-xl shrink-0 cursor-pointer"
                      >
                        Remove
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleApplyPromo()}
                        className="btn bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold px-4 py-2 rounded-xl shrink-0 cursor-pointer"
                      >
                        Apply
                      </button>
                    )}
                  </div>
                  {promoMessage && (
                    <p className="text-[11px] font-bold text-emerald-700">{promoMessage}</p>
                  )}
                  {promoError && (
                    <p className="text-[11px] font-bold text-rose-600">{promoError}</p>
                  )}
                </div>

                {/* 2. SINGLE CLEAR SPLIT-PAYMENT BREAKDOWN */}
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 sm:p-5 space-y-3">
                  <h3 className="font-display text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                    <span>Split-Payment Summary</span>
                  </h3>

                  <div className="space-y-3 text-xs">
                    <div className="flex items-start justify-between gap-3 rounded-xl bg-white border border-brand-200 p-3">
                      <div>
                        <p className="font-extrabold text-brand-900">
                          {isPromoApplied
                            ? `₹0 Booking Fee Today (${LAUNCH_PROMO_CODE})`
                            : 'Pay now (Suraksha & Platform Fee)'}
                        </p>
                        <p className="text-[11px] text-slate-600 mt-0.5">
                          {isPromoApplied
                            ? 'First-booking launch promo applied • 48-Hr Re-work Guarantee included'
                            : `via UPI / QR${emergencyAllowed && isEmergency ? ' • incl. +₹30 Priority Emergency' : ''} • 48-Hr Re-work Guarantee`}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        {isPromoApplied && (
                          <span className="text-[11px] text-slate-400 line-through mr-1.5">₹{basePlatformFee}</span>
                        )}
                        <span className="font-black text-brand-700 text-base">₹{platformFee}</span>
                      </div>
                    </div>

                    <div className="flex items-start justify-between gap-3 rounded-xl bg-white border border-emerald-200 p-3">
                      <div>
                        <p className="font-extrabold text-slate-900">
                          Pay after work (Direct to Helper — 0% commission)
                        </p>
                        <p className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                          Cash or Helper UPI after service completion
                        </p>
                      </div>
                      <span className="font-black text-slate-950 text-base shrink-0">₹{servicesTotal}</span>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-sm font-black text-slate-950 px-1">
                      <span>Total Estimated Payable</span>
                      <span className="text-brand-700 text-lg">₹{totalAmount}</span>
                    </div>
                  </div>
                </div>

                {/* 3. ADDRESS, AREA & MANDATORY LANDMARK */}
                <div className="rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4 bg-white">
                  <h3 className="font-display text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                    <MapPin className="h-4 w-4 text-brand-600" />
                    <span>Service Location in {selectedHubCity}</span>
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="text-xs font-bold text-slate-700 flex items-center justify-between">
                        <span>City</span>
                        <span className="text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded font-bold">
                          {isDeoriaScope ? 'Active Hub' : 'Selected City'}
                        </span>
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={selectedHubCity}
                        className="input mt-1 text-xs bg-slate-100 text-slate-700 font-bold cursor-not-allowed border-slate-200"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-700">Area / Locality *</label>
                      {isDeoriaScope ? (
                        <select
                          value={bookingArea}
                          onChange={(e) => {
                            setBookingArea(e.target.value);
                            if (areaError) setAreaError('');
                          }}
                          className={`input mt-1 text-xs bg-white font-semibold cursor-pointer ${
                            areaError ? 'border-rose-500 ring-2 ring-rose-500/20' : ''
                          }`}
                        >
                          <option value={NEUTRAL_AREA}>Deoria (All Areas) — Select Colony</option>
                          {DEORIA_CUSTOMER_AREAS.map((area) => (
                            <option key={area} value={area}>
                              {area}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={bookingArea}
                          onChange={(e) => {
                            setBookingArea(e.target.value);
                            if (areaError) setAreaError('');
                          }}
                          placeholder={`Locality / Sector in ${selectedHubCity}`}
                          className={`input mt-1 text-xs bg-white font-semibold ${
                            areaError ? 'border-rose-500 ring-2 ring-rose-500/20' : ''
                          }`}
                        />
                      )}
                      {areaError && (
                        <p className="text-xs text-rose-600 font-bold mt-1">{areaError}</p>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5 break-words">
                      <MapPin className="h-3.5 w-3.5 text-brand-600 shrink-0" />
                      <span>House No., Gali &amp; Nearby Landmark *</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={landmark}
                      onChange={(e) => {
                        setLandmark(e.target.value);
                        if (landmarkError) setLandmarkError('');
                      }}
                      className={`input w-full text-sm p-3 ${landmarkError ? 'border-rose-500 ring-2 ring-rose-500/20' : ''}`}
                      placeholder="Near Hanuman Mandir, Gali No. 2, House #45"
                    />
                    {landmarkError && (
                      <p className="text-xs text-rose-600 font-bold">{landmarkError}</p>
                    )}
                  </div>
                </div>

                {/* 4. VISIT DATE & TIME SLOT (LOCAL IST TIME) */}
                <div className="rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3.5 bg-white">
                  <h3 className="font-display text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                    <Calendar className="h-4 w-4 text-brand-600" />
                    <span>Visit Date &amp; Preferred Time Slot</span>
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="text-xs font-bold text-slate-700">Visit Date *</label>
                      <input
                        type="date"
                        value={bookingDate}
                        min={todayLocalDate}
                        onChange={(e) => {
                          const nextDate = e.target.value || todayLocalDate;
                          const safeDate = nextDate < todayLocalDate ? todayLocalDate : nextDate;
                          setBookingDate(safeDate);
                          if (isTimeSlotPassed(selectedTime, safeDate)) {
                            const nextSlot = getFirstAvailableTimeSlot(safeDate);
                            if (nextSlot) setSelectedTime(nextSlot);
                          }
                          if (submitError) setSubmitError('');
                        }}
                        className="input mt-1 text-xs font-semibold bg-white"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-brand-600" />
                        <span>Preferred Arrival Slot</span>
                      </label>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {CHECKOUT_TIME_SLOTS.map((slot) => {
                          const passed = isTimeSlotPassed(slot, bookingDate);
                          const isSelected = selectedTime === slot && !passed;
                          return (
                            <button
                              key={slot}
                              type="button"
                              disabled={passed}
                              onClick={() => {
                                setSelectedTime(slot);
                                if (submitError) setSubmitError('');
                              }}
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all whitespace-nowrap ${
                                passed
                                  ? 'bg-slate-100 text-slate-400 border-slate-200 line-through cursor-not-allowed opacity-60'
                                  : isSelected
                                  ? 'bg-brand-600 text-white border-brand-600 shadow-xs cursor-pointer'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-brand-300 cursor-pointer'
                              }`}
                            >
                              {slot}
                            </button>
                          );
                        })}
                      </div>
                      {bookingDate === todayLocalDate && !getFirstAvailableTimeSlot(todayLocalDate) && (
                        <p className="text-[11px] text-amber-700 font-semibold mt-1.5">
                          Standard daytime slots for today have passed — choose tomorrow’s date above.
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Early-Launch Reassurance Note */}
                <p className="text-[11px] text-slate-500 bg-slate-100/80 border border-slate-200 rounded-xl px-3.5 py-2.5 leading-relaxed">
                  🕒 Early launch in {selectedHubCity}: matching with an available helper may take a few minutes.
                </p>

                {submitError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold">
                    {submitError}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Sticky Mobile-Safe Footer CTA */}
          {totalItems > 0 && (
            <div className="sticky bottom-0 z-20 px-5 sm:px-7 pt-3 pb-[calc(0.9rem+env(safe-area-inset-bottom,0px))] bg-white/95 backdrop-blur-md border-t border-slate-200 flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="btn-secondary py-3 px-4 sm:px-5 text-xs font-bold shrink-0"
              >
                Back
              </button>
              <button
                type="button"
                onClick={handleProceedToBookingFeePayment}
                disabled={isConfirmingZeroFee}
                className={`btn flex-1 py-3.5 px-4 sm:px-6 text-xs sm:text-sm font-black rounded-xl shadow-lg flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-transform ${
                  currentUser
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    : 'bg-brand-600 hover:bg-brand-500 text-white'
                }`}
              >
                {isConfirmingZeroFee ? (
                  <span>Confirming ₹0 Booking...</span>
                ) : currentUser ? (
                  isPromoApplied ? (
                    <>
                      <Sparkles className="h-4 w-4 shrink-0" />
                      <span>Confirm ₹0 Booking &amp; Dispatch Now</span>
                    </>
                  ) : (
                    <>
                      <Lock className="h-4 w-4 shrink-0" />
                      <span>Dispatch Now (Pay ₹{platformFee} Fee)</span>
                    </>
                  )
                ) : (
                  <>
                    <LogIn className="h-4 w-4 shrink-0" />
                    <span>Sign In / Register to Dispatch</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ONLINE BOOKING FEE PAYMENT GATE MODAL */}
      <BookingFeePaymentModal
        open={showBookingFeeGate}
        onClose={() => setShowBookingFeeGate(false)}
        platformFee={platformFee}
        servicesTotal={servicesTotal}
        serviceTitle={serviceTitle}
        customerName={currentUser?.fullName}
        customerPhone={currentUser?.phone}
        onPaymentSuccess={handleBookingFeePaymentSuccess}
      />
    </>
  );
}
