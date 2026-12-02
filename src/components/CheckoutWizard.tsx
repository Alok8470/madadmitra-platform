import { useState } from 'react';
import {
    MapPin,
    ArrowLeft,
    CheckCircle2,
    PlusCircle,
    Calendar,
    CreditCard,
    Smartphone,
    ShieldCheck,
    Lock,
    Sparkles,
    Clock,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SERVICE_LABELS, DEORIA_CUSTOMER_AREAS } from '../data/mockData';
import { initiatePayment } from '../services/paymentService';
import { initiateAutoDispatch } from '../services/dispatchService';
import { getPlatformFee } from '../services/pricingService';
import type { MealPlanConfig, Worker, ServiceId } from '../types';

const TIME_SLOTS = ['08:00 AM', '10:00 AM', '12:00 PM', '02:00 PM', '04:00 PM', '06:00 PM'];

interface Props {
    worker: Worker;
    plan: 'daily' | 'weekly' | 'monthly';
    onClose: () => void;
}

function resolveInitialArea(
    profileArea?: string,
    selectedFilterArea?: string,
    workerArea?: string
): string {
    const candidates = [profileArea, selectedFilterArea, workerArea];
    for (const c of candidates) {
        if (!c) continue;
        const clean = c.trim();
        if (!clean || clean.toLowerCase().includes('all areas') || clean.toLowerCase() === 'deoria') {
            continue;
        }
        const matched = DEORIA_CUSTOMER_AREAS.find(
            (a) => a.toLowerCase() === clean.toLowerCase() || clean.toLowerCase().includes(a.toLowerCase())
        );
        if (matched) return matched;
    }
    return DEORIA_CUSTOMER_AREAS[0];
}

export default function CheckoutWizard({ worker, plan, onClose }: Props) {
    const { addBooking, updateBooking, decrementFreeBooking, currentUser, city, workers, setView } = useApp();

    // Customization
    const [selectedHours, setSelectedHours] = useState(1);
    const [extraGuests, setExtraGuests] = useState(false);
    const [extraUtensils, setExtraUtensils] = useState(false);
    const [isEmergency, setIsEmergency] = useState(false);
    const [mealPlan] = useState<MealPlanConfig | undefined>(undefined);

    // Schedule
    const [selectedDate, setSelectedDate] = useState(new Date().toISOString().slice(0, 10));
    const [selectedTime, setSelectedTime] = useState(TIME_SLOTS[0]);

    // Location (Auto-Filled from Profile/Filter + Mandatory Landmark)
    const initialArea = resolveInitialArea(currentUser?.area, city, worker.primary_area || worker.area);
    const [bookingCity] = useState('Deoria');
    const [bookingArea, setBookingArea] = useState(initialArea);
    const [landmark, setLandmark] = useState('');
    const [locationError, setLocationError] = useState('');

    const fullAddress = `Deoria, ${bookingArea}${landmark.trim() ? ` — ${landmark.trim()}` : ''}`;

    // Payment & Booking Submission
    const [paymentMethod, setPaymentMethod] = useState<'upi' | 'cod'>('cod');
    const [isPaymentProcessing, setIsPaymentProcessing] = useState(false);
    const [paymentSuccess, setPaymentSuccess] = useState(false);
    const [paymentError, setPaymentError] = useState('');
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
    const platformFee = getPlatformFee(serviceAmount, isEmergency, isMonthlyPackage);
    const totalFee = serviceAmount + platformFee;

    const finalizeConfirmedBooking = async (startOtp: string, endOtp: string) => {
        const bookingId = `b${Date.now()}`;
        const bookingCode = `MM-${Math.floor(100000 + Math.random() * 900000)}`;
        const bookingTimeLabel = plan === 'daily' ? `${selectedTime} (${selectedHours} hr)` : `${plan.toUpperCase()} Plan`;

        const baseBooking = {
            id: bookingId,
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
            status: 'searching_helper' as const,
            paymentStatus: (paymentMethod === 'upi' ? 'paid_online' : 'paid_cash_cod') as 'paid_online' | 'paid_cash_cod',
            fee: platformFee,
            platform_fee: platformFee,
            amount: serviceAmount,
            totalAmount: totalFee,
            isUrgentSOS: isEmergency,
            city: 'Deoria',
            area: bookingArea,
            landmark: landmark.trim(),
            address: fullAddress,
            mealPlan: mealPlan,
            startJobOtp: startOtp,
            endJobOtp: endOtp,
        };

        addBooking(baseBooking);

        try {
            // Insert into public.bookings with preferred_helper_id, amount, platform_fee and dispatch Attempt #1 (2-min window)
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
                isEmergency,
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
                status: dispatchRes.status,
                current_offer_helper_id: dispatchRes.current_offer_helper_id,
                offer_expires_at: dispatchRes.offer_expires_at,
                attempt_count: dispatchRes.attempt_count,
                rejected_helper_ids: dispatchRes.rejected_helper_ids,
            });
        } catch (err) {
            console.warn('Background auto-dispatch error:', err);
        }

        decrementFreeBooking();
        setIsPaymentProcessing(false);
        setPaymentSuccess(true);
    };

    const handleConfirmBooking = () => {
        if (!landmark.trim()) {
            setLocationError('Please enter your House No., Gali & Nearby Landmark to confirm booking.');
            return;
        }
        setLocationError('');
        setPaymentError('');
        setIsPaymentProcessing(true);

        const startOtp = Math.floor(1000 + Math.random() * 9000).toString();
        const endOtp = Math.floor(1000 + Math.random() * 9000).toString();
        setGeneratedOtps({ start: startOtp, end: endOtp });

        if (paymentMethod === 'cod') {
            finalizeConfirmedBooking(startOtp, endOtp);
            return;
        }

        initiatePayment({
            amountRupees: totalFee,
            customerName: currentUser?.fullName || 'Valued Customer',
            customerPhone: currentUser?.phone || '',
            description: `MadadMitra - ${worker.name} (${SERVICE_LABELS[worker.service]})`,
            notes: { workerId: worker.id, date: selectedDate, time: selectedTime, method: paymentMethod },
            onSuccess: () => {
                finalizeConfirmedBooking(startOtp, endOtp);
            },
            onError: (errMsg) => {
                setIsPaymentProcessing(false);
                setPaymentError(errMsg);
            },
        });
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
                            <span className="text-brand-700">MadadMitra Platform &amp; Suraksha Fee:</span>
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
                            window.open(`https://api.whatsapp.com/send?text=${text}`, '_blank');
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
        <div className="pb-8 max-w-2xl mx-auto px-4 sm:px-6 py-4 sm:py-6 animate-fade-in w-full max-w-full overflow-x-hidden">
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
                <div className="mb-5 flex items-center gap-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs sm:text-sm text-emerald-950 font-bold shadow-xs">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    <span>
                        ✓ Preferred Helper Request Submitted: <strong className="font-black">{worker.name}</strong>
                    </span>
                </div>
            )}

            <div className="space-y-5">
                {/* 1. SERVICE LOCATION IN DEORIA (AUTO-FILLED + MANDATORY LANDMARK) */}
                <div className="card p-4 sm:p-5 border border-slate-200/80 space-y-4 bg-white">
                    <div>
                        <h3 className="font-display text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-1.5">
                            <MapPin className="h-4 w-4 text-brand-600" />
                            <span>Service Address in Deoria</span>
                        </h3>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                            Auto-filled from your profile. Confirm your locality and enter your exact landmark.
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
                                onChange={(e) => setBookingArea(e.target.value)}
                                className="input mt-1 text-xs bg-white font-semibold cursor-pointer"
                            >
                                {DEORIA_CUSTOMER_AREAS.map((a) => (
                                    <option key={a} value={a}>
                                        {a}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                            <MapPin className="h-3.5 w-3.5 text-brand-600" />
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
                            className={`input text-sm p-3 ${locationError ? 'border-rose-500 ring-2 ring-rose-500/20' : ''}`}
                            placeholder="e.g., Near Hanuman Mandir, Gali No. 2, House #45"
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
                                min={new Date().toISOString().slice(0, 10)}
                                onChange={(e) => setSelectedDate(e.target.value)}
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
                                {TIME_SLOTS.map((slot) => (
                                    <option key={slot} value={slot}>
                                        {slot}
                                    </option>
                                ))}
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

                            <label className="flex items-center justify-between p-2.5 rounded-xl border border-amber-200 bg-amber-50/40 hover:bg-amber-50 cursor-pointer">
                                <div className="flex items-center gap-2.5">
                                    <input
                                        type="checkbox"
                                        checked={isEmergency}
                                        onChange={(e) => setIsEmergency(e.target.checked)}
                                        className="rounded text-amber-600 focus:ring-amber-500 h-4 w-4"
                                    />
                                    <div>
                                        <p className="text-xs font-bold text-amber-950">🚨 30-Min Emergency Booking (+₹30 Priority Fee)</p>
                                        <p className="text-[10px] text-amber-800">Immediate high-priority helper dispatch in 30 mins</p>
                                    </div>
                                </div>
                                <PlusCircle className="h-4 w-4 text-amber-600 shrink-0" />
                            </label>
                        </div>
                    </div>
                </div>

                {/* 3. TRANSPARENT SPLIT-PAYMENT BILL BREAKDOWN & PAYMENT METHOD */}
                <div className="card p-4 sm:p-5 border border-slate-200/80 space-y-4 bg-white">
                    <div>
                        <h3 className="font-display text-sm font-extrabold text-slate-900">Transparent Split-Payment Breakdown</h3>
                        <p className="text-[11px] text-slate-500">100% of the helper&apos;s service charge goes directly to them — 0% commission.</p>
                    </div>

                    <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200/80 space-y-3 text-xs">
                        <div className="flex items-start justify-between gap-3">
                            <div>
                                <p className="font-bold text-slate-900">
                                    Service Charge (Pay Directly to Helper After Work via Cash/UPI)
                                </p>
                                <p className="text-[11px] text-emerald-700 font-semibold italic mt-0.5">
                                    100% goes to helper — 0% commission
                                </p>
                            </div>
                            <span className="font-extrabold text-slate-950 text-sm shrink-0">₹{serviceAmount}</span>
                        </div>

                        <div className="flex items-start justify-between gap-3 pt-2 border-t border-slate-200/70">
                            <div>
                                <p className="font-bold text-brand-800 flex items-center gap-1">
                                    <ShieldCheck className="h-3.5 w-3.5 text-brand-600 shrink-0" />
                                    <span>MadadMitra Platform &amp; Suraksha Fee</span>
                                </p>
                                <p className="text-[11px] text-slate-500 italic mt-0.5">
                                    Includes 48-Hour Re-work Guarantee &amp; Aadhaar-verified dispatch{isEmergency ? ' (incl. +₹30 Emergency Dispatch)' : ''}
                                </p>
                            </div>
                            <span className="font-extrabold text-brand-700 text-sm shrink-0">₹{platformFee}</span>
                        </div>

                        <div className="border-t-2 border-slate-200 pt-2.5 flex items-center justify-between text-sm font-black text-slate-950">
                            <span>Total Estimated Payable</span>
                            <span className="text-brand-600 text-lg">₹{totalFee}</span>
                        </div>
                    </div>

                    <div className="space-y-2">
                        <label className="text-xs font-bold text-slate-700">Payment Method</label>
                        <div className="grid grid-cols-2 gap-3">
                            <button
                                type="button"
                                onClick={() => setPaymentMethod('cod')}
                                className={`p-3 rounded-xl border flex items-center justify-center gap-2 transition-all cursor-pointer ${
                                    paymentMethod === 'cod'
                                        ? 'border-brand-600 bg-brand-50/60 ring-2 ring-brand-500/20'
                                        : 'border-slate-200 hover:border-slate-300'
                                }`}
                            >
                                <CreditCard className="h-5 w-5 text-brand-600 shrink-0" />
                                <div className="text-left">
                                    <p className="text-xs font-extrabold text-slate-900">Pay Helper (COD)</p>
                                    <p className="text-[10px] text-slate-500">Cash / UPI after work</p>
                                </div>
                            </button>

                            <button
                                type="button"
                                onClick={() => setPaymentMethod('upi')}
                                className={`p-3 rounded-xl border flex items-center justify-center gap-2 transition-all cursor-pointer ${
                                    paymentMethod === 'upi'
                                        ? 'border-brand-600 bg-brand-50/60 ring-2 ring-brand-500/20'
                                        : 'border-slate-200 hover:border-slate-300'
                                }`}
                            >
                                <Smartphone className="h-5 w-5 text-emerald-600 shrink-0" />
                                <div className="text-left">
                                    <p className="text-xs font-extrabold text-slate-900">Instant UPI</p>
                                    <p className="text-[10px] text-slate-500">GPay, PhonePe, Paytm</p>
                                </div>
                            </button>
                        </div>
                    </div>

                    {paymentError && (
                        <div className="p-3 bg-rose-50 text-rose-700 text-xs rounded-xl border border-rose-200 font-medium">
                            {paymentError}
                        </div>
                    )}

                    <div className="pt-2 flex items-center justify-between gap-3">
                        <button
                            type="button"
                            onClick={onClose}
                            className="btn-secondary py-3 px-5 text-xs font-bold"
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            onClick={handleConfirmBooking}
                            disabled={isPaymentProcessing}
                            className="btn-primary flex-1 py-3.5 px-6 text-sm font-extrabold shadow-lg flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-transform"
                        >
                            {isPaymentProcessing ? (
                                <span>Confirming &amp; Dispatching...</span>
                            ) : (
                                <>
                                    <CheckCircle2 className="h-4 w-4" />
                                    <span>Confirm Booking (₹{totalFee})</span>
                                </>
                            )}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
