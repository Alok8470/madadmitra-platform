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
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SERVICE_LABELS, DEORIA_CUSTOMER_AREAS } from '../data/mockData';
import { initiatePayment } from '../services/paymentService';
import { initiateAutoDispatch } from '../services/dispatchService';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import type { MealPlanConfig, Worker, ServiceId } from '../types';

const PLATFORM_FEE = 15; // ₹15 Madad Suraksha Fee
const TIME_SLOTS = ['08:00 AM', '10:00 AM', '12:00 PM', '02:00 PM', '04:00 PM', '06:00 PM'];
const STEPS = ['Customize', 'Schedule', 'Location', 'Payment'];

interface Props {
    worker: Worker;
    plan: 'daily' | 'weekly' | 'monthly';
    onClose: () => void;
}

export default function CheckoutWizard({ worker, plan, onClose }: Props) {
    const { addBooking, decrementFreeBooking, currentUser, setView } = useApp();
    const [step, setStep] = useState(0);

    // Step 1: Customization
    const [selectedHours, setSelectedHours] = useState(1);
    const [extraGuests, setExtraGuests] = useState(false);
    const [extraUtensils, setExtraUtensils] = useState(false);
    const [extraNonVeg, setExtraNonVeg] = useState(false);
    const [mealPlan] = useState<MealPlanConfig | undefined>(undefined);

    // Step 2: Schedule
    const [selectedDate, setSelectedDate] = useState(new Date().toISOString().slice(0, 10));
    const [selectedTime, setSelectedTime] = useState(TIME_SLOTS[0]);

    // Step 3: Location (Auto-Filled from Profile + Mandatory Landmark)
    const initialArea = currentUser?.area || worker.area || DEORIA_CUSTOMER_AREAS[0];
    const [bookingCity] = useState('Deoria');
    const [bookingArea, setBookingArea] = useState(initialArea);
    const [landmark, setLandmark] = useState('');
    const [locationError, setLocationError] = useState('');

    const fullAddress = `Deoria, ${bookingArea}${landmark.trim() ? ` — ${landmark.trim()}` : ''}`;

    // Step 4: Payment
    const [isPaymentProcessing, setIsPaymentProcessing] = useState(false);
    const [paymentSuccess, setPaymentSuccess] = useState(false);
    const [paymentError, setPaymentError] = useState('');
    const [generatedOtps, setGeneratedOtps] = useState<{ start: string; end: string }>({ start: '4821', end: '9134' });

    // Dynamic Price calculation
    const basePrice = plan === 'daily'
        ? (worker.pricePerVisit * selectedHours)
        : plan === 'weekly'
            ? (worker.pricePerVisit * 6)
            : (worker.dailyRate || worker.pricePerVisit * 0.8) * 26;

    let addonsCost = 0;
    if (extraGuests) addonsCost += 100;
    if (extraUtensils) addonsCost += 50;
    if (extraNonVeg) addonsCost += 150;

    const totalFee = Math.round(basePrice + addonsCost + PLATFORM_FEE);

    const handleNext = () => {
        if (step === 2) {
            if (!landmark.trim()) {
                setLocationError('Please provide your House No., Gali & Nearby Landmark to proceed.');
                return;
            }
            setLocationError('');
        }
        if (step < STEPS.length - 1) setStep(step + 1);
    };

    const handleBack = () => {
        if (step > 0) setStep(step - 1);
        else onClose();
    };

    const handleConfirmPayment = (method: string) => {
        setIsPaymentProcessing(true);
        setPaymentError('');

        // Generate 4-digit OTPs
        const startOtp = Math.floor(1000 + Math.random() * 9000).toString();
        const endOtp = Math.floor(1000 + Math.random() * 9000).toString();
        setGeneratedOtps({ start: startOtp, end: endOtp });

        initiatePayment({
            amountRupees: totalFee,
            customerName: currentUser?.fullName || 'Valued Customer',
            customerPhone: currentUser?.phone || '',
            description: `MadadMitra - ${worker.name} (${SERVICE_LABELS[worker.service]})`,
            notes: { workerId: worker.id, date: selectedDate, time: selectedTime, method: method },
            onSuccess: () => {
                setIsPaymentProcessing(false);
                const bookingId = `b${Date.now()}`;
                const bookingCode = `MM-${Math.floor(100000 + Math.random() * 900000)}`;

                addBooking({
                    id: bookingId,
                    bookingCode: bookingCode,
                    customerId: currentUser?.id,
                    customerName: currentUser?.fullName || 'Valued Customer',
                    customerPhone: currentUser?.phone || '',
                    workerName: 'Assigning Helper...',
                    workerId: '',
                    workerPhone: '',
                    preferred_helper_id: worker.id,
                    service: worker.service as ServiceId,
                    date: selectedDate,
                    time: plan === 'daily' ? `${selectedTime} (${selectedHours} hr)` : `${plan.toUpperCase()} Plan`,
                    status: 'searching_helper',
                    paymentStatus: 'paid_online',
                    fee: PLATFORM_FEE,
                    totalAmount: totalFee,
                    city: 'Deoria',
                    area: bookingArea,
                    landmark: landmark.trim(),
                    address: fullAddress,
                    mealPlan: mealPlan,
                    startJobOtp: startOtp,
                    endJobOtp: endOtp,
                });

                // Trigger silent background auto-dispatch with 2-minute accept window for preferred helper
                initiateAutoDispatch({
                    bookingId,
                    serviceCategory: worker.service,
                    customerArea: bookingArea,
                    customerName: currentUser?.fullName,
                    customerPhone: currentUser?.phone,
                    address: fullAddress,
                    totalAmount: totalFee,
                    preferredHelperId: worker.id,
                }).catch((err) => {
                    console.warn('Background auto-dispatch error:', err);
                });

                decrementFreeBooking();
                setPaymentSuccess(true);
            },
            onError: (errMsg) => {
                setIsPaymentProcessing(false);
                setPaymentError(errMsg);
            },
        });
    };

    if (paymentSuccess) {
        return (
            <div className="max-w-xl mx-auto px-4 py-12 text-center animate-fade-in">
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
                <p className="text-slate-600 text-xs sm:text-sm max-w-md mx-auto mb-6 leading-relaxed">
                    We are assigning a verified helper for your booking. You will see their details here and in 'My Bookings' as soon as they accept.
                </p>

                {worker && (
                    <div className="mb-6 inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold shadow-xs">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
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
                    <p><strong>Date & Time:</strong> {selectedDate} at {selectedTime}</p>
                    <p><strong>Address:</strong> {fullAddress}</p>
                    <p><strong>Total Bill:</strong> ₹{totalFee}</p>
                    <div className="p-3 bg-emerald-50 rounded-xl text-emerald-800 text-xs border border-emerald-200 flex items-center gap-2">
                        <ShieldCheck className="h-4 w-4 shrink-0" />
                        <span>Protected by <strong>₹1,500 Madad Suraksha Guarantee</strong> + 7-Day Re-work Warranty.</span>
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
        <div className="pb-28 max-w-2xl mx-auto px-3 sm:px-6 py-4 sm:py-6 animate-fade-in w-full max-w-full overflow-x-hidden">
            {/* Header / Stepper */}
            <div className="flex items-center gap-4 mb-8">
                <button onClick={handleBack} className="p-2 rounded-full hover:bg-slate-100 transition-colors text-slate-600">
                    <ArrowLeft className="h-5 w-5" />
                </button>
                <div className="flex-1">
                    <h2 className="font-display text-xl font-extrabold text-slate-900">Secure Checkout</h2>
                    <div className="flex items-center gap-2 mt-2">
                        {STEPS.map((_, idx) => (
                            <div key={idx} className="flex-1 flex items-center gap-1.5">
                                <div className={`h-1.5 flex-1 rounded-full ${idx <= step ? 'bg-brand-600' : 'bg-slate-200'}`} />
                            </div>
                        ))}
                    </div>
                    <div className="flex justify-between text-[10px] font-bold text-slate-400 mt-1 uppercase px-1">
                        {STEPS.map((label, idx) => (
                            <span key={idx} className={idx === step ? 'text-brand-600' : ''}>{label}</span>
                        ))}
                    </div>
                </div>
            </div>

            {/* Preferred Helper Priority Pill */}
            {worker && (
                <div className="mb-4 flex items-center gap-2 rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-900 font-bold shadow-xs">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    <span>✓ Preferred Helper Request Submitted: <strong className="font-extrabold">{worker.name}</strong> (Gets first 2-min priority)</span>
                </div>
            )}

            <div className="card p-6 border-slate-100 shadow-sm min-h-[400px]">
                {/* STEP 0: CUSTOMIZE */}
                {step === 0 && (
                    <div className="space-y-6">
                        <div>
                            <h3 className="font-display text-lg font-bold text-slate-900">Configure Service</h3>
                            <p className="text-xs text-slate-500">Tailor visit duration and extra tasks</p>
                        </div>

                        {plan === 'daily' && (
                            <div className="space-y-3">
                                <label className="text-xs font-bold text-slate-700">Estimated Duration</label>
                                <div className="grid grid-cols-3 gap-3">
                                    {[1, 2, 3].map((hr) => (
                                        <button
                                            key={hr}
                                            onClick={() => setSelectedHours(hr)}
                                            className={`p-3 rounded-xl border text-center transition-all ${
                                                selectedHours === hr
                                                    ? 'border-brand-600 bg-brand-50/50 text-brand-900 font-bold ring-2 ring-brand-500/20'
                                                    : 'border-slate-200 text-slate-600 hover:border-slate-300'
                                            }`}
                                        >
                                            <p className="text-sm font-bold">{hr} Hour{hr > 1 ? 's' : ''}</p>
                                            <p className="text-xs text-slate-400 mt-0.5">₹{worker.pricePerVisit * hr}</p>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}

                        <div className="space-y-3">
                            <label className="text-xs font-bold text-slate-700">Add-on Assistance</label>
                            <div className="space-y-2">
                                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer">
                                    <div className="flex items-center gap-3">
                                        <input
                                            type="checkbox"
                                            checked={extraGuests}
                                            onChange={(e) => setExtraGuests(e.target.checked)}
                                            className="rounded text-brand-600 focus:ring-brand-500 h-4 w-4"
                                        />
                                        <div>
                                            <p className="text-xs font-bold text-slate-800">Additional Heavy Fixture / Room (+₹100)</p>
                                            <p className="text-[11px] text-slate-400">Extra switches, taps, or deep scrubbing</p>
                                        </div>
                                    </div>
                                    <PlusCircle className="h-4 w-4 text-slate-400" />
                                </label>

                                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer">
                                    <div className="flex items-center gap-3">
                                        <input
                                            type="checkbox"
                                            checked={extraUtensils}
                                            onChange={(e) => setExtraUtensils(e.target.checked)}
                                            className="rounded text-brand-600 focus:ring-brand-500 h-4 w-4"
                                        />
                                        <div>
                                            <p className="text-xs font-bold text-slate-800">Post-Work Site Cleanup (+₹50)</p>
                                            <p className="text-[11px] text-slate-400">Clean dust, debris, and leftover wiring/fixtures</p>
                                        </div>
                                    </div>
                                    <PlusCircle className="h-4 w-4 text-slate-400" />
                                </label>

                                <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer">
                                    <div className="flex items-center gap-3">
                                        <input
                                            type="checkbox"
                                            checked={extraNonVeg}
                                            onChange={(e) => setExtraNonVeg(e.target.checked)}
                                            className="rounded text-brand-600 focus:ring-brand-500 h-4 w-4"
                                        />
                                        <div>
                                            <p className="text-xs font-bold text-slate-800">Express Priority Dispatch (+₹150)</p>
                                            <p className="text-[11px] text-slate-400">Guaranteed arrival within 45 minutes</p>
                                        </div>
                                    </div>
                                    <PlusCircle className="h-4 w-4 text-slate-400" />
                                </label>
                            </div>
                        </div>
                    </div>
                )}

                {/* STEP 1: SCHEDULE */}
                {step === 1 && (
                    <div className="space-y-6">
                        <div>
                            <h3 className="font-display text-lg font-bold text-slate-900">Select Date & Time</h3>
                            <p className="text-xs text-slate-500">Choose when you want {worker.name} to arrive</p>
                        </div>

                        <div className="space-y-2">
                            <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                                <Calendar className="h-4 w-4 text-slate-400" /> Visit Date
                            </label>
                            <input
                                type="date"
                                value={selectedDate}
                                min={new Date().toISOString().slice(0, 10)}
                                onChange={(e) => setSelectedDate(e.target.value)}
                                className="input-field py-2 text-sm"
                            />
                        </div>

                        <div className="space-y-2">
                            <label className="text-xs font-bold text-slate-700">Preferred Arrival Slot</label>
                            <div className="grid grid-cols-2 gap-3">
                                {TIME_SLOTS.map((slot) => (
                                    <button
                                        key={slot}
                                        onClick={() => setSelectedTime(slot)}
                                        className={`p-3 rounded-xl border text-center transition-all ${
                                            selectedTime === slot
                                                ? 'border-brand-600 bg-brand-50/50 text-brand-900 font-bold ring-2 ring-brand-500/20'
                                                : 'border-slate-200 text-slate-600 hover:border-slate-300'
                                        }`}
                                    >
                                        <p className="text-xs font-bold">{slot}</p>
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>
                )}

                {/* STEP 2: LOCATION */}
                {step === 2 && (
                    <div className="space-y-6">
                        <div>
                            <h3 className="font-display text-lg font-bold text-slate-900">Service Address in Deoria</h3>
                            <p className="text-xs text-slate-500">Auto-filled from your profile. Confirm your area and enter your landmark.</p>
                        </div>

                        {/* City & Area */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                                    className="input mt-1.5 text-xs bg-slate-100 text-slate-700 font-bold cursor-not-allowed border-slate-200"
                                />
                            </div>
                            <div>
                                <label className="text-xs font-bold text-slate-700">Area / Locality *</label>
                                <select
                                    value={bookingArea}
                                    onChange={(e) => setBookingArea(e.target.value)}
                                    className="input mt-1.5 text-xs bg-white font-medium cursor-pointer"
                                >
                                    {DEORIA_CUSTOMER_AREAS.map((a) => (
                                        <option key={a} value={a}>
                                            {a}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        {/* Mandatory Landmark */}
                        <div className="space-y-2">
                            <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                                <MapPin className="h-4 w-4 text-brand-600" />
                                <span>House No., Gali & Nearby Landmark *</span>
                            </label>
                            <input
                                type="text"
                                required
                                value={landmark}
                                onChange={(e) => {
                                    setLandmark(e.target.value);
                                    if (locationError) setLocationError('');
                                }}
                                className={`input text-sm p-3 ${locationError ? 'border-rose-500 ring-1 ring-rose-500' : ''}`}
                                placeholder="Near Hanuman Mandir, Gali No. 2, House #45"
                            />
                            {locationError && (
                                <p className="text-xs text-rose-600 font-semibold">{locationError}</p>
                            )}
                            <p className="text-[11px] text-slate-400">
                                🔒 For privacy & safety, your house landmark is revealed to {worker.name} only after they accept.
                            </p>
                        </div>
                    </div>
                )}

                {/* STEP 3: PAYMENT & SUMMARY */}
                {step === 3 && (
                    <div className="space-y-6">
                        <div>
                            <h3 className="font-display text-lg font-bold text-slate-900">Price Breakdown & Payment</h3>
                            <p className="text-xs text-slate-500">Transparent pricing with zero hidden commissions</p>
                        </div>

                        <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 space-y-2 text-xs">
                            <div className="flex justify-between text-slate-600">
                                <span>Service Fee ({worker.name})</span>
                                <span className="font-semibold">₹{basePrice}</span>
                            </div>
                            {addonsCost > 0 && (
                                <div className="flex justify-between text-slate-600">
                                    <span>Selected Add-ons</span>
                                    <span className="font-semibold">₹{addonsCost}</span>
                                </div>
                            )}
                            <div className="flex justify-between text-brand-700 font-medium">
                                <span className="flex items-center gap-1">
                                    <ShieldCheck className="h-3.5 w-3.5" /> Madad Suraksha Fee (7-Day Warranty)
                                </span>
                                <span>₹{PLATFORM_FEE}</span>
                            </div>
                            <div className="border-t border-slate-200 pt-2 flex justify-between text-sm font-extrabold text-slate-900">
                                <span>Total Amount</span>
                                <span className="text-brand-600 text-lg">₹{totalFee}</span>
                            </div>
                        </div>

                        {paymentError && (
                            <div className="p-3 bg-rose-50 text-rose-700 text-xs rounded-xl border border-rose-200">
                                {paymentError}
                            </div>
                        )}

                        <div className="space-y-2">
                            <label className="text-xs font-bold text-slate-700">Select Payment Method</label>
                            <div className="grid grid-cols-2 gap-3">
                                <button
                                    onClick={() => handleConfirmPayment('upi')}
                                    disabled={isPaymentProcessing}
                                    className="p-4 rounded-xl border border-slate-200 hover:border-brand-600 hover:bg-brand-50/30 flex flex-col items-center justify-center gap-2 group transition-all"
                                >
                                    <Smartphone className="h-6 w-6 text-emerald-600 group-hover:scale-110 transition-transform" />
                                    <div className="text-center">
                                        <p className="text-xs font-extrabold text-slate-900">Instant UPI</p>
                                        <p className="text-[10px] text-slate-400">GPay, PhonePe, Paytm</p>
                                    </div>
                                </button>

                                <button
                                    onClick={() => handleConfirmPayment('cod')}
                                    disabled={isPaymentProcessing}
                                    className="p-4 rounded-xl border border-slate-200 hover:border-brand-600 hover:bg-brand-50/30 flex flex-col items-center justify-center gap-2 group transition-all"
                                >
                                    <CreditCard className="h-6 w-6 text-brand-600 group-hover:scale-110 transition-transform" />
                                    <div className="text-center">
                                        <p className="text-xs font-extrabold text-slate-900">Pay Helper (COD)</p>
                                        <p className="text-[10px] text-slate-400">Cash / Direct UPI</p>
                                    </div>
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Bottom Navigation */}
                <div className="mt-8 pt-4 border-t border-slate-100 flex items-center justify-between">
                    <button
                        onClick={handleBack}
                        className="btn-secondary py-2.5 px-5 text-xs font-bold"
                    >
                        {step === 0 ? 'Cancel' : 'Back'}
                    </button>

                    {step < STEPS.length - 1 ? (
                        <button
                            onClick={handleNext}
                            className="btn-primary py-2.5 px-6 text-xs font-bold"
                        >
                            Next Step
                        </button>
                    ) : (
                        <button
                            onClick={() => handleConfirmPayment('upi')}
                            disabled={isPaymentProcessing}
                            className="btn-primary py-3 px-8 text-xs font-bold shadow-lg flex items-center gap-2"
                        >
                            {isPaymentProcessing ? 'Securing Booking...' : `Book for ₹${totalFee}`}
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}
