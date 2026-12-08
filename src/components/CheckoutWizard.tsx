import { useState, useEffect } from 'react';
import {
    MapPin,
    ArrowLeft,
    CheckCircle2,
    PlusCircle,
    Calendar,
    ShieldCheck,
    Lock,
    Sparkles,
    Clock,
    LogIn,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SERVICE_LABELS, DEORIA_CUSTOMER_AREAS } from '../data/mockData';
import { initiateAutoDispatch } from '../services/dispatchService';
import { insertBookingToSupabase } from '../services/bookingService';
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
import BookingFeePaymentModal from './BookingFeePaymentModal';
import {
    CHECKOUT_TIME_SLOTS,
    getFirstAvailableTimeSlot,
    getLocalDateString,
    isTimeSlotPassed,
    validateDeoriaLandmark,
} from '../utils/formatters';
import type { MealPlanConfig, Worker, ServiceId, UserProfile } from '../types';

const NEUTRAL_AREA = 'Deoria (All Areas)';

interface Props {
    worker: Worker;
    plan: 'daily' | 'weekly' | 'monthly';
    onClose: () => void;
}

function resolveProfileArea(user: UserProfile | null): string {
    if (!user || !user.area) return NEUTRAL_AREA;
    const clean = user.area.trim();
    if (!clean || clean.toLowerCase().includes('all areas') || clean.toLowerCase() === 'deoria') {
        return NEUTRAL_AREA;
    }
    const matched = DEORIA_CUSTOMER_AREAS.find(
        (a) => a.toLowerCase() === clean.toLowerCase() || clean.toLowerCase().includes(a.toLowerCase())
    );
    return matched || NEUTRAL_AREA;
}

export default function CheckoutWizard({ worker, plan, onClose }: Props) {
    const { addBooking, updateBooking, cancelBooking, refreshBookings, decrementFreeBooking, currentUser, workers, bookings, setView, openAuthModal, showToast } = useApp();

    // Customization
    const [selectedHours, setSelectedHours] = useState(1);
    const [extraGuests, setExtraGuests] = useState(false);
    const [extraUtensils, setExtraUtensils] = useState(false);
    const [isEmergency, setIsEmergency] = useState(false);
    const [mealPlan] = useState<MealPlanConfig | undefined>(undefined);
    const [promoInput, setPromoInput] = useState<string>(() => getPendingPromoCode() || '');
    const [appliedPromoCode, setAppliedPromoCode] = useState<string | null>(null);
    const [promoMessage, setPromoMessage] = useState<string>('');
    const [promoError, setPromoError] = useState<string>('');

    const emergencyAllowed = worker.service === 'cleaner';

    useEffect(() => {
        if (!emergencyAllowed && isEmergency) {
            setIsEmergency(false);
        }
    }, [emergencyAllowed, isEmergency]);

    // Schedule (IST/local safe)
    const todayLocalDate = getLocalDateString();
    const [selectedDate, setSelectedDate] = useState(todayLocalDate);
    const [selectedTime, setSelectedTime] = useState(
        () => getFirstAvailableTimeSlot(todayLocalDate) || CHECKOUT_TIME_SLOTS[0]
    );

    // Location (Auto-filled from profile.area ONLY when signed in; neutral otherwise)
    const [bookingCity] = useState('Deoria');
    const [bookingArea, setBookingArea] = useState<string>(() => resolveProfileArea(currentUser));
    const [areaError, setAreaError] = useState('');
    const [landmark, setLandmark] = useState('');
    const [locationError, setLocationError] = useState('');

    useEffect(() => {
        if (currentUser) {
            const pArea = resolveProfileArea(currentUser);
            if (pArea !== NEUTRAL_AREA) {
                setBookingArea((prev) => (prev === NEUTRAL_AREA ? pArea : prev));
            }
            const pending = getPendingPromoCode();
            if (pending === LAUNCH_PROMO_CODE && !appliedPromoCode && !hasUsedLaunchPromo(currentUser.id, bookings)) {
                setPromoInput(LAUNCH_PROMO_CODE);
                setAppliedPromoCode(LAUNCH_PROMO_CODE);
                setPromoMessage(`Applied ${LAUNCH_PROMO_CODE}: ₹0 Booking Fee Today!`);
                setPromoError('');
            } else if (appliedPromoCode === LAUNCH_PROMO_CODE && hasUsedLaunchPromo(currentUser.id, bookings)) {
                setAppliedPromoCode(null);
                setPromoMessage('');
                setPromoError(`${LAUNCH_PROMO_CODE} has already been used on this account.`);
            }
        } else {
            setBookingArea(NEUTRAL_AREA);
            setAppliedPromoCode(null);
            setPromoMessage('');
        }
    }, [currentUser, appliedPromoCode, bookings]);

    const fullAddress = `Deoria, ${bookingArea}${landmark.trim() ? ` — ${landmark.trim()}` : ''}`;

    // Payment & Booking Submission
    const [showBookingFeeGate, setShowBookingFeeGate] = useState(false);
    const [isPaymentProcessing, setIsPaymentProcessing] = useState(false);
    const [paymentSuccess, setPaymentSuccess] = useState(false);
    const [generatedOtps, setGeneratedOtps] = useState<{ start: string; end: string }>({ start: '4821', end: '9134' });
    const [dispatchStatus, setDispatchStatus] = useState<'searching_helper' | 'manual_needed'>('searching_helper');

    // Dynamic Price calculation (Split-Payment Tiered Model)
    const basePrice = plan === 'daily'
        ? (worker.pricePerVisit * selectedHours)
        : plan === 'weekly'
            ? (worker.pricePerVisit * 6)
            : (worker.dailyRate || worker.pricePerVisit * 0.8) * 26;

    let addonsCost = 0;
    if (extraGuests) addonsCost += 100;
    if (extraUtensils) addonsCost += 50;

    const serviceAmount = Math.round(basePrice + addonsCost);
    const isMonthlyPackage = plan === 'monthly';
    const basePlatformFee = getPlatformFee(serviceAmount, emergencyAllowed && isEmergency, isMonthlyPackage);
    const isPromoApplied =
        appliedPromoCode === LAUNCH_PROMO_CODE &&
        Boolean(currentUser?.id) &&
        !hasUsedLaunchPromo(currentUser?.id, bookings);
    const platformFee = isPromoApplied ? 0 : basePlatformFee;
    const totalFee = serviceAmount + platformFee;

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

    const finalizeConfirmedBooking = async (startOtp: string, endOtp: string) => {
        if (!currentUser?.id) return;
        const bookingCode = `MM-${Math.floor(100000 + Math.random() * 900000)}`;
        const bookingTimeLabel = plan === 'daily' ? `${selectedTime} (${selectedHours} hr)` : `${plan.toUpperCase()} Plan`;
        const resolvedPaymentStatus = isPromoApplied ? ('promo_waived' as const) : ('booking_fee_paid' as const);

        if (isPromoApplied) {
            const { redeemed } = await checkPromoRedemptionInDb(currentUser.id, LAUNCH_PROMO_CODE, bookings);
            if (redeemed) {
                setAppliedPromoCode(null);
                setPromoMessage('');
                const errMsg = `${LAUNCH_PROMO_CODE} has already been used on this account.`;
                setPromoError(errMsg);
                showToast(errMsg, 'error');
                setIsPaymentProcessing(false);
                return;
            }
        } else if (!IS_PAYMENT_GATEWAY_LIVE) {
            setShowBookingFeeGate(false);
            setIsPaymentProcessing(false);
            return;
        }

        const insertRes = await insertBookingToSupabase({
            customerId: currentUser.id,
            serviceName: SERVICE_LABELS[worker.service] || worker.service,
            serviceId: worker.service as ServiceId,
            area: bookingArea,
            landmark: landmark.trim(),
            amount: serviceAmount,
            platformFee,
            city: 'Deoria',
        });

        if (!insertRes.success || !insertRes.booking) {
            const errMsg = insertRes.error || 'Could not save booking. Please try again.';
            setPromoError(errMsg);
            showToast(errMsg, 'error');
            setShowBookingFeeGate(false);
            setIsPaymentProcessing(false);
            return;
        }

        const bookingId = insertRes.booking.id;

        if (isPromoApplied) {
            const redemptionRes = await recordPromoRedemptionInDb({
                userId: currentUser.id,
                promoCode: LAUNCH_PROMO_CODE,
                bookingId,
            });
            if (!redemptionRes.success) {
                cancelBooking(bookingId);
                setAppliedPromoCode(null);
                setPromoMessage('');
                const errMsg = redemptionRes.error || `${LAUNCH_PROMO_CODE} has already been used on this account.`;
                setPromoError(errMsg);
                showToast(errMsg, 'error');
                setShowBookingFeeGate(false);
                setIsPaymentProcessing(false);
                return;
            }
        }

        const baseBooking = {
            ...insertRes.booking,
            bookingCode: bookingCode,
            customerId: currentUser?.id,
            customerName: currentUser?.fullName || 'Valued Customer',
            customerPhone: currentUser?.phone || '',
            workerName: 'Assigning Helper...',
            workerId: '',
            workerPhone: '',
            preferred_helper_id: worker.id,
            current_offer_helper_id: worker.id,
            offer_expires_at: new Date(Date.now() + 2 * 60 * 1000).toISOString(),
            attempt_count: 1,
            rejected_helper_ids: [] as string[],
            service: worker.service as ServiceId,
            date: selectedDate,
            time: bookingTimeLabel,
            status: insertRes.booking.status || ('pending' as const),
            paymentStatus: resolvedPaymentStatus,
            fee: platformFee,
            platform_fee: platformFee,
            amount: serviceAmount,
            totalAmount: totalFee,
            isUrgentSOS: emergencyAllowed && isEmergency,
            city: 'Deoria',
            area: bookingArea,
            landmark: landmark.trim(),
            address: fullAddress,
            mealPlan: mealPlan,
            startJobOtp: startOtp,
            endJobOtp: endOtp,
            notes: isPromoApplied ? `₹0 Booking Fee Today (${LAUNCH_PROMO_CODE})` : undefined,
        };

        addBooking(baseBooking);
        await refreshBookings();

        try {
            // Best-effort helper dispatch matching after booking row is saved
            const dispatchRes = await initiateAutoDispatch({
                bookingId,
                serviceCategory: worker.service,
                customerArea: bookingArea,
                city: 'Deoria',
                landmark: landmark.trim(),
                customerId: currentUser?.id,
                customerName: currentUser?.fullName,
                customerPhone: currentUser?.phone,
                address: fullAddress,
                amount: serviceAmount,
                platformFee,
                totalAmount: totalFee,
                paymentStatus: resolvedPaymentStatus,
                isEmergency: emergencyAllowed && isEmergency,
                isMonthlyPackage,
                bookingDate: selectedDate,
                bookingTime: bookingTimeLabel,
                startJobOtp: startOtp,
                endJobOtp: endOtp,
                localWorkers: workers,
                preferredHelperId: worker.id,
            });

            setDispatchStatus(dispatchRes.status);
            updateBooking({
                ...baseBooking,
                current_offer_helper_id: dispatchRes.current_offer_helper_id,
                offer_expires_at: dispatchRes.offer_expires_at,
                attempt_count: dispatchRes.attempt_count,
                rejected_helper_ids: dispatchRes.rejected_helper_ids,
            });
        } catch (err) {
            console.warn('Background auto-dispatch error:', err);
        }

        decrementFreeBooking();
        setShowBookingFeeGate(false);
        setIsPaymentProcessing(false);
        setPaymentSuccess(true);
    };

    const handleConfirmBooking = async () => {
        if (!currentUser) {
            showToast('Please sign in or register to confirm your booking.', 'info');
            openAuthModal('customer', 'login');
            return;
        }
        if (!bookingArea.trim() || bookingArea === NEUTRAL_AREA) {
            setAreaError('Please select a specific Deoria colony / area (cannot leave on Select Colony).');
            return;
        }
        const landmarkErrMsg = validateDeoriaLandmark(landmark, bookingArea);
        if (landmarkErrMsg) {
            setLocationError(landmarkErrMsg);
            return;
        }
        setAreaError('');
        setLocationError('');
        if (platformFee === 0 && isPromoApplied) {
            await handleOnlineFeePaymentSuccess();
            return;
        }
        // Open Online Booking Fee Payment Modal before creating booking or dispatching
        setShowBookingFeeGate(true);
    };

    const handleOnlineFeePaymentSuccess = async () => {
        setIsPaymentProcessing(true);
        const startOtp = Math.floor(1000 + Math.random() * 9000).toString();
        const endOtp = Math.floor(1000 + Math.random() * 9000).toString();
        setGeneratedOtps({ start: startOtp, end: endOtp });
        await finalizeConfirmedBooking(startOtp, endOtp);
    };

    if (paymentSuccess) {
        return (
            <div className="max-w-xl mx-auto px-4 py-10 text-center animate-fade-in">
                <div className="relative mx-auto h-20 w-20 flex items-center justify-center mb-6">
                    <div className="absolute inset-0 rounded-full bg-emerald-500/20 animate-ping" />
                    <div className="grid h-16 w-16 place-items-center rounded-2xl bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 relative z-10">
                        <CheckCircle2 className="h-8 w-8" />
                    </div>
                </div>

                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-black uppercase tracking-wider mb-3">
                    <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Booking Placed</span>
                </div>

                <h1 className="font-display text-2xl sm:text-3xl font-black text-slate-950 mb-2">
                    Booking Placed! Helper Assignment Pending
                </h1>
                <p className="text-slate-600 text-xs sm:text-sm max-w-md mx-auto mb-5 leading-relaxed">
                    We are assigning a verified helper for your booking. You will see their details here and in &apos;My Bookings&apos; as soon as they accept.
                </p>

                {worker && dispatchStatus === 'searching_helper' && (
                    <div className="mb-6 inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold shadow-xs">
                        <Clock className="h-4 w-4 text-emerald-600 shrink-0" />
                        <span>✓ Preferred Helper Request Dispatched: <strong className="font-extrabold">{worker.name}</strong> (Attempt #1 — 2-Min Window)</span>
                    </div>
                )}

                {/* OTP Security Verification Box */}
                <div className="rounded-2xl bg-gradient-to-br from-slate-900 to-brand-950 p-6 text-white text-left shadow-xl mb-6">
                    <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-4">
                        <div className="flex items-center gap-2">
                            <Lock className="h-5 w-5 text-amber-400" />
                            <span className="font-bold text-sm tracking-wide">Madad OTP Security Codes</span>
                        </div>
                        <span className="text-[11px] bg-emerald-500/20 text-emerald-300 px-2.5 py-0.5 rounded-full border border-emerald-500/30">
                            सुरक्षित सेवा
                        </span>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div className="bg-white/10 p-3.5 rounded-xl border border-white/10">
                            <p className="text-[10px] uppercase tracking-wider text-slate-300 font-bold">1. Start OTP (काम शुरू)</p>
                            <p className="font-mono text-3xl font-black text-amber-300 mt-1">{generatedOtps.start}</p>
                            <p className="text-[10px] text-slate-400 mt-1">Share when helper arrives at door</p>
                        </div>
                        <div className="bg-white/10 p-3.5 rounded-xl border border-white/10">
                            <p className="text-[10px] uppercase tracking-wider text-slate-300 font-bold">2. End OTP (काम समाप्त)</p>
                            <p className="font-mono text-3xl font-black text-emerald-300 mt-1">{generatedOtps.end}</p>
                            <p className="text-[10px] text-slate-400 mt-1">Share only after inspecting final work</p>
                        </div>
                    </div>
                </div>

                <div className="card p-5 bg-slate-50 border border-slate-200 text-left space-y-2.5 mb-6 text-xs sm:text-sm">
                    <p><strong>Date &amp; Time:</strong> {selectedDate} at {selectedTime}</p>
                    <p><strong>Address:</strong> {fullAddress}</p>
                    <div className="border-t border-slate-200 pt-2.5 space-y-1.5 text-xs">
                        <div className="flex justify-between">
                            <span className="text-slate-600">Service Charge (Pay Helper After Work — 0% cut):</span>
                            <span className="font-bold text-slate-900">₹{serviceAmount}</span>
                        </div>
                        <div className="flex justify-between">
                            <span className="text-brand-700">MadadMitra Booking Fee:</span>
                            <span className="font-bold text-brand-700">₹{platformFee}</span>
                        </div>
                        <div className="flex justify-between font-black text-sm text-slate-950 pt-1 border-t border-slate-200">
                            <span>Total Estimated Payable:</span>
                            <span>₹{totalFee}</span>
                        </div>
                    </div>
                    <div className="p-3 bg-emerald-50 rounded-xl text-emerald-800 text-xs border border-emerald-200 flex items-center gap-2">
                        <ShieldCheck className="h-4 w-4 shrink-0" />
                        <span>Protected by <strong>48-Hour Re-work Guarantee</strong> + Aadhaar-verified dispatch.</span>
                    </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                    <button
                        onClick={() => {
                            onClose();
                            setView('bookings');
                        }}
                        className="btn bg-brand-600 hover:bg-brand-500 text-white font-bold py-3.5 px-6 rounded-xl flex items-center justify-center gap-2 shadow-soft flex-1 active:scale-95 transition-transform"
                    >
                        <span>View My Bookings</span>
                    </button>
                    <button
                        onClick={() => {
                            const text = encodeURIComponent(
                                `*MadadMitra Booking Placed!*\n` +
                                `• Preferred Helper: ${worker.name} (${SERVICE_LABELS[worker.service]})\n` +
                                `• Date & Time: ${selectedDate} at ${selectedTime}\n` +
                                `• Start OTP: ${generatedOtps.start}\n` +
                                `• Total Bill: ₹${totalFee}\n` +
                                `Address: ${fullAddress}`
                            );
                            window.open(`https://api.whatsapp.com/send?text=${text}`, '_blank', 'noopener,noreferrer');
                        }}
                        className="btn bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3.5 px-6 rounded-xl flex items-center justify-center gap-2 shadow-soft flex-1 active:scale-95 transition-transform"
                    >
                        <span>📲 WhatsApp Summary</span>
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="flex flex-col flex-1 min-h-0 max-h-[92dvh] max-w-2xl mx-auto w-full overflow-hidden animate-fade-in">
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 pt-4 sm:pt-6 pb-4">
                {/* Header */}
                <div className="flex items-center gap-3 mb-4">
                <button
                    type="button"
                    onClick={onClose}
                    className="p-2 rounded-full hover:bg-slate-100 transition-colors text-slate-600 cursor-pointer"
                    aria-label="Close checkout"
                >
                    <ArrowLeft className="h-5 w-5" />
                </button>
                <div className="flex-1">
                    <h2 className="font-display text-lg sm:text-xl font-extrabold text-slate-900">
                        Booking Checkout — {SERVICE_LABELS[worker.service]}
                    </h2>
                    <p className="text-xs text-slate-500">Confirm your address & schedule to dispatch Attempt #1</p>
                </div>
            </div>

            {/* Preferred Helper Banner at Top */}
            {worker && (
                <div className="mb-4 flex items-center gap-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs sm:text-sm text-emerald-950 font-bold shadow-xs">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    <span>
                        ✓ Preferred Helper Request Submitted: <strong className="font-black">{worker.name}</strong>
                    </span>
                </div>
            )}

            {/* Login Gate Notice when signed out */}
            {!currentUser && (
                <div className="mb-5 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 text-xs text-amber-950">
                        <LogIn className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                        <div>
                            <p className="font-extrabold">Sign in required before confirming booking</p>
                            <p className="text-[11px] text-amber-800 mt-0.5">
                                Sign in or register so your booking and OTP security codes are linked to your account.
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

            <div className="space-y-5">
                {/* 1. SERVICE LOCATION IN DEORIA (PROFILE-ONLY AUTO-FILL + MANDATORY LANDMARK) */}
                <div className="card p-4 sm:p-5 border border-slate-200/80 space-y-4 bg-white">
                    <div>
                        <h3 className="font-display text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-1.5">
                            <MapPin className="h-4 w-4 text-brand-600" />
                            <span>Service Address in Deoria</span>
                        </h3>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                            {currentUser?.area
                                ? 'Auto-filled from your profile. Confirm your locality and enter your exact landmark.'
                                : 'Select your Deoria colony and enter your exact landmark.'}
                        </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                            <label className="text-xs font-bold text-slate-700 flex items-center justify-between">
                                <span>City</span>
                                <span className="text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded font-bold">
                                    Fixed Hub
                                </span>
                            </label>
                            <input
                                type="text"
                                readOnly
                                value={bookingCity}
                                className="input mt-1 text-xs bg-slate-100 text-slate-700 font-bold cursor-not-allowed border-slate-200"
                            />
                        </div>
                        <div>
                            <label className="text-xs font-bold text-slate-700">Area / Locality *</label>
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
                                {DEORIA_CUSTOMER_AREAS.map((a) => (
                                    <option key={a} value={a}>
                                        {a}
                                    </option>
                                ))}
                            </select>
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
                                if (locationError) setLocationError('');
                            }}
                            className={`input w-full text-sm p-3 ${locationError ? 'border-rose-500 ring-2 ring-rose-500/20' : ''}`}
                            placeholder="Near Hanuman Mandir, Gali No. 2, House #45"
                        />
                        {locationError && (
                            <p className="text-xs text-rose-600 font-bold">{locationError}</p>
                        )}
                        <p className="text-[11px] text-slate-400">
                            🔒 For privacy &amp; safety, your house landmark is revealed to the helper only after they accept.
                        </p>
                    </div>
                </div>

                {/* 2. SCHEDULE & SERVICE CONFIGURATION */}
                <div className="card p-4 sm:p-5 border border-slate-200/80 space-y-4 bg-white">
                    <h3 className="font-display text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-1.5">
                        <Calendar className="h-4 w-4 text-brand-600" />
                        <span>Schedule &amp; Service Options</span>
                    </h3>

                    {plan === 'daily' && (
                        <div className="space-y-2">
                            <label className="text-xs font-bold text-slate-700">Estimated Duration</label>
                            <div className="grid grid-cols-3 gap-2.5">
                                {[1, 2, 3].map((hr) => (
                                    <button
                                        key={hr}
                                        type="button"
                                        onClick={() => setSelectedHours(hr)}
                                        className={`p-2.5 rounded-xl border text-center transition-all cursor-pointer ${
                                            selectedHours === hr
                                                ? 'border-brand-600 bg-brand-50/50 text-brand-900 font-bold ring-2 ring-brand-500/20'
                                                : 'border-slate-200 text-slate-600 hover:border-slate-300'
                                        }`}
                                    >
                                        <p className="text-xs font-bold">{hr} Hour{hr > 1 ? 's' : ''}</p>
                                        <p className="text-[11px] text-slate-400 mt-0.5">₹{worker.pricePerVisit * hr}</p>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                            <label className="text-xs font-bold text-slate-700">Visit Date</label>
                            <input
                                type="date"
                                value={selectedDate}
                                min={todayLocalDate}
                                onChange={(e) => {
                                    const nextDate = e.target.value || todayLocalDate;
                                    const safeDate = nextDate < todayLocalDate ? todayLocalDate : nextDate;
                                    setSelectedDate(safeDate);
                                    if (isTimeSlotPassed(selectedTime, safeDate)) {
                                        const nextSlot = getFirstAvailableTimeSlot(safeDate);
                                        if (nextSlot) setSelectedTime(nextSlot);
                                    }
                                }}
                                className="input mt-1 text-xs"
                            />
                        </div>
                        <div>
                            <label className="text-xs font-bold text-slate-700">Preferred Arrival Slot</label>
                            <select
                                value={selectedTime}
                                onChange={(e) => setSelectedTime(e.target.value)}
                                className="input mt-1 text-xs bg-white font-semibold cursor-pointer"
                            >
                                {CHECKOUT_TIME_SLOTS.map((slot) => {
                                    const passed = isTimeSlotPassed(slot, selectedDate);
                                    return (
                                        <option key={slot} value={slot} disabled={passed}>
                                            {slot}{passed ? ' (Passed)' : ''}
                                        </option>
                                    );
                                })}
                            </select>
                        </div>
                    </div>

                    {/* Optional Add-ons */}
                    <div className="space-y-2 pt-1">
                        <label className="text-xs font-bold text-slate-700">Optional Add-on Assistance</label>
                        <div className="grid grid-cols-1 gap-2">
                            <label className="flex items-center justify-between p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer">
                                <div className="flex items-center gap-2.5">
                                    <input
                                        type="checkbox"
                                        checked={extraGuests}
                                        onChange={(e) => setExtraGuests(e.target.checked)}
                                        className="rounded text-brand-600 focus:ring-brand-500 h-4 w-4"
                                    />
                                    <div>
                                        <p className="text-xs font-bold text-slate-800">Additional Heavy Fixture / Room (+₹100)</p>
                                        <p className="text-[10px] text-slate-400">Extra switches, taps, or deep scrubbing</p>
                                    </div>
                                </div>
                                <PlusCircle className="h-4 w-4 text-slate-400 shrink-0" />
                            </label>

                            <label className="flex items-center justify-between p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer">
                                <div className="flex items-center gap-2.5">
                                    <input
                                        type="checkbox"
                                        checked={extraUtensils}
                                        onChange={(e) => setExtraUtensils(e.target.checked)}
                                        className="rounded text-brand-600 focus:ring-brand-500 h-4 w-4"
                                    />
                                    <div>
                                        <p className="text-xs font-bold text-slate-800">Post-Work Site Cleanup (+₹50)</p>
                                        <p className="text-[10px] text-slate-400">Clean dust, debris, and leftover materials</p>
                                    </div>
                                </div>
                                <PlusCircle className="h-4 w-4 text-slate-400 shrink-0" />
                            </label>

                            {emergencyAllowed && (
                                <label className="flex items-center justify-between p-2.5 rounded-xl border border-amber-200 bg-amber-50/40 hover:bg-amber-50 cursor-pointer">
                                    <div className="flex items-center gap-2.5">
                                        <input
                                            type="checkbox"
                                            checked={isEmergency}
                                            onChange={(e) => setIsEmergency(e.target.checked)}
                                            className="rounded text-amber-600 focus:ring-amber-500 h-4 w-4"
                                        />
                                        <div>
                                            <p className="text-xs font-bold text-amber-950">🚨 Priority Dispatch (+₹30 Fee)</p>
                                            <p className="text-[10px] text-amber-800">Available for House Maid &amp; Cleaning in Deoria</p>
                                        </div>
                                    </div>
                                    <PlusCircle className="h-4 w-4 text-amber-600 shrink-0" />
                                </label>
                            )}
                        </div>
                    </div>
                </div>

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
                    {promoMessage && <p className="text-[11px] font-bold text-emerald-700">{promoMessage}</p>}
                    {promoError && <p className="text-[11px] font-bold text-rose-600">{promoError}</p>}
                </div>

                {/* 3. SINGLE CLEAR SPLIT-PAYMENT SUMMARY */}
                <div className="card p-4 sm:p-5 border border-slate-200/80 space-y-3 bg-slate-50">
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
                            <span className="font-black text-slate-950 text-base shrink-0">₹{serviceAmount}</span>
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-sm font-black text-slate-950 px-1">
                            <span>Total Estimated Payable</span>
                            <span className="text-brand-700 text-lg">₹{totalFee}</span>
                        </div>
                    </div>
                </div>
            </div>
            </div>

            {/* Sticky Mobile-Safe Footer CTA */}
            <div className="z-20 px-4 sm:px-6 pt-3 pb-[calc(0.9rem+env(safe-area-inset-bottom,0px))] bg-white/95 backdrop-blur-md border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
                <button
                    type="button"
                    onClick={onClose}
                    className="btn-secondary py-3 px-4 sm:px-5 text-xs font-bold shrink-0"
                >
                    Cancel
                </button>
                <button
                    type="button"
                    onClick={handleConfirmBooking}
                    disabled={isPaymentProcessing}
                    className={`btn flex-1 py-3.5 px-4 sm:px-6 text-xs sm:text-sm font-extrabold shadow-lg flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-transform rounded-xl ${
                        currentUser
                            ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                            : 'bg-brand-600 hover:bg-brand-500 text-white'
                    }`}
                >
                    {isPaymentProcessing ? (
                        <span>Confirming &amp; Dispatching...</span>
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

            <BookingFeePaymentModal
                open={showBookingFeeGate}
                onClose={() => setShowBookingFeeGate(false)}
                platformFee={platformFee}
                servicesTotal={serviceAmount}
                serviceTitle={SERVICE_LABELS[worker.service]}
                customerName={currentUser?.fullName}
                customerPhone={currentUser?.phone}
                onPaymentSuccess={handleOnlineFeePaymentSuccess}
            />
        </div>
    );
}
