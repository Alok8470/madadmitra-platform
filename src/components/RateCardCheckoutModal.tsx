import { useState } from 'react';
import {
  X,
  Plus,
  Minus,
  MapPin,
  ShieldCheck,
  Smartphone,
  CreditCard,
  Zap,
  Sparkles,
  Store,
  Lock,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DEORIA_CUSTOMER_AREAS, type ServiceSku } from '../data/mockData';
import { getPlatformFee } from '../services/pricingService';
import { initiateAutoDispatch, type DispatchInitiationResult } from '../services/dispatchService';
import BookingFeePaymentModal from './BookingFeePaymentModal';
import type { Booking, HardwarePartItem, ServiceId } from '../types';

export type PlanFrequency = 'one_time' | 'weekly' | 'monthly';

export interface AdjustedCartSku extends ServiceSku {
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
  paymentChoice: 'split_upi_cash' | 'full_upi';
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
  onDispatchConfirmed: (result: ConfirmedRateCardDispatch) => void;
}

function resolveInitialArea(profileArea?: string, activeCityFilter?: string): string {
  for (const raw of [profileArea, activeCityFilter]) {
    if (!raw) continue;
    const clean = raw.trim();
    if (!clean || clean.toLowerCase().includes('all areas') || clean.toLowerCase() === 'deoria') {
      continue;
    }
    const found = DEORIA_CUSTOMER_AREAS.find(
      (a) => a.toLowerCase() === clean.toLowerCase() || clean.toLowerCase().includes(a.toLowerCase())
    );
    if (found) return found;
  }
  return DEORIA_CUSTOMER_AREAS[0];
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
  onDispatchConfirmed,
}: Props) {
  const { currentUser, city, workers, addBooking } = useApp();

  const [bookingArea, setBookingArea] = useState<string>(() =>
    resolveInitialArea(currentUser?.area, city)
  );
  const [landmark, setLandmark] = useState('');
  const [landmarkError, setLandmarkError] = useState('');
  const [isEmergency, setIsEmergency] = useState(false);
  const [paymentChoice, setPaymentChoice] = useState<'split_upi_cash' | 'full_upi'>('split_upi_cash');
  const [showBookingFeeGate, setShowBookingFeeGate] = useState(false);
  const [submitError, setSubmitError] = useState('');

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

  const platformFee = totalItems > 0 ? getPlatformFee(servicesTotal, isEmergency, isMonthlyPackage) : 0;
  const totalAmount = servicesTotal + platformFee;

  const fullAddress = `Deoria, ${bookingArea}${landmark.trim() ? ` — ${landmark.trim()}` : ''}`;

  // Step 1: Validate area & landmark, then open Online Booking Fee Payment Modal (do NOT create booking yet)
  const handleProceedToBookingFeePayment = () => {
    if (totalItems === 0) {
      setSubmitError('Please keep at least one service or part in your cart.');
      return;
    }
    if (!bookingArea.trim()) {
      setSubmitError('Please select your Area / Locality in Deoria.');
      return;
    }
    if (!landmark.trim()) {
      setLandmarkError('Please enter your House No., Gali & Nearby Landmark before dispatching.');
      return;
    }

    setLandmarkError('');
    setSubmitError('');
    setShowBookingFeeGate(true);
  };

  // Step 2: Only after Online Booking Fee Payment completes -> insert into public.bookings and dispatch
  const handleBookingFeePaymentSuccess = async (paymentRef: string) => {
    const startOtp = Math.floor(1000 + Math.random() * 9000).toString();
    const endOtp = Math.floor(1000 + Math.random() * 9000).toString();
    const bookingId = `b${Date.now()}`;
    const bookingCode = `MM-${Math.floor(100000 + Math.random() * 900000)}`;

    const itemizedNotes = [
      ...addedSkuItems.map((x) => `${x.sku.title} ×${x.qty} (${FREQUENCY_LABELS[planFrequency]})`),
      ...addedPartItems.map((x) => `${x.part.name} ×${x.qty}`),
      `Booking Fee Paid Online (${paymentRef})`,
    ].join(' | ');

    const dispatchRes = await initiateAutoDispatch({
      bookingId,
      serviceCategory: serviceId,
      customerArea: bookingArea,
      city: 'Deoria',
      landmark: landmark.trim(),
      customerId: currentUser?.id,
      customerName: currentUser?.fullName,
      customerPhone: currentUser?.phone,
      address: fullAddress,
      amount: servicesTotal,
      platformFee,
      totalAmount,
      paymentStatus: 'booking_fee_paid',
      isEmergency,
      isMonthlyPackage,
      bookingDate: new Date().toISOString().slice(0, 10),
      bookingTime: isEmergency ? '30-Min Emergency Dispatch' : 'Immediate Express Dispatch',
      startJobOtp: startOtp,
      endJobOtp: endOtp,
      localWorkers: workers,
    });

    const newBooking: Booking = {
      id: dispatchRes.bookingId,
      bookingCode,
      customerId: currentUser?.id,
      customerName: currentUser?.fullName || 'Valued Customer',
      customerPhone: currentUser?.phone || '',
      workerName: 'Assigning Helper...',
      workerId: '',
      workerPhone: '',
      service: serviceId,
      date: 'Today',
      time: isEmergency ? '30-Min Emergency Dispatch' : 'Immediate Express Dispatch',
      status: dispatchRes.status,
      paymentStatus: 'booking_fee_paid',
      fee: platformFee,
      platform_fee: platformFee,
      amount: servicesTotal,
      totalAmount,
      isUrgentSOS: isEmergency,
      city: 'Deoria',
      area: bookingArea,
      landmark: landmark.trim(),
      address: fullAddress,
      notes: itemizedNotes,
      assigned_helper_id: null,
      current_offer_helper_id: dispatchRes.current_offer_helper_id,
      offer_expires_at: dispatchRes.offer_expires_at,
      attempt_count: dispatchRes.attempt_count,
      rejected_helper_ids: dispatchRes.rejected_helper_ids,
      startJobOtp: startOtp,
      endJobOtp: endOtp,
    };

    addBooking(newBooking);
    setShowBookingFeeGate(false);

    onDispatchConfirmed({
      dispatchResult: dispatchRes,
      servicesTotal,
      platformFee,
      totalAmount,
      areaName: bookingArea,
      landmark: landmark.trim(),
      address: fullAddress,
      paymentChoice,
    });
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto animate-fade-in">
        <div className="relative w-full max-w-2xl rounded-3xl bg-white border border-slate-200 shadow-elevated p-5 sm:p-7 text-slate-900 my-4 max-h-[92vh] overflow-y-auto">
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
                Confirm your items, service area &amp; landmark, then pay only the ₹{platformFee} Suraksha fee online to dispatch.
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
            <div className="mt-5 space-y-5">
              {/* Frequency Selector (if Cook/Cleaner) or Badge */}
              {isSubscriptionCategory ? (
                <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div>
                    <span className="text-xs font-bold text-slate-700 block">Service Plan Frequency:</span>
                    <span className="text-[11px] text-slate-500">
                      {isMonthlyPackage
                        ? 'Monthly Package locks in 25 days coverage (1 package per service)'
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
                  <div key={sku.id} className="p-3.5 sm:p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-slate-900 text-xs sm:text-sm truncate">{sku.title}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        ₹{sku.displayPrice} {sku.unitSuffix || '/ visit'} • {FREQUENCY_LABELS[planFrequency]}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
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
                  <div key={part.id} className="p-3.5 sm:p-4 flex items-center justify-between gap-3 bg-amber-50/20">
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-slate-900 text-xs sm:text-sm truncate flex items-center gap-1.5">
                        <Store className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                        <span className="truncate">{part.name}</span>
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        ₹{part.mrp} Store MRP • {part.hardwareStoreShop}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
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

              {/* Optional 30-Min Emergency Toggle */}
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
                      🚨 30-Min Emergency Dispatch (+₹30 Priority Fee)
                    </p>
                    <p className="text-[11px] text-amber-800">
                      High-priority immediate dispatch to nearest verified partner
                    </p>
                  </div>
                </div>
                <Zap className="h-4 w-4 text-amber-600 shrink-0" />
              </label>

              {/* 2. PAYMENT SUMMARY CARD */}
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 sm:p-5 space-y-3">
                <h3 className="font-display text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  <span>Payment Summary</span>
                </h3>

                <div className="space-y-2.5 text-xs">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-bold text-slate-900">
                        Services Subtotal (Pay to Helper After Work — Cash / Helper UPI)
                      </p>
                      <p className="text-[11px] text-emerald-700 font-semibold italic mt-0.5">
                        0% helper commission
                      </p>
                    </div>
                    <span className="font-extrabold text-slate-950 text-sm shrink-0">₹{servicesTotal}</span>
                  </div>

                  <div className="flex items-start justify-between gap-3 pt-2 border-t border-slate-200/70">
                    <div>
                      <p className="font-bold text-brand-800">
                        MadadMitra Suraksha &amp; Platform Fee (Pay Online Now)
                      </p>
                      <p className="text-[11px] text-slate-500 italic mt-0.5">
                        Tiered ₹29–₹199 fee{isEmergency ? ' (+₹30 Emergency Dispatch)' : ''} • 48-Hr Re-work Guarantee
                      </p>
                    </div>
                    <span className="font-extrabold text-brand-700 text-sm shrink-0">₹{platformFee}</span>
                  </div>

                  <div className="flex items-center justify-between pt-2.5 border-t-2 border-slate-200 text-sm font-black text-slate-950">
                    <span>Total Estimated Amount</span>
                    <span className="text-brand-600 text-lg">₹{totalAmount}</span>
                  </div>
                </div>
              </div>

              {/* 3. PAYMENT OPTION PREFERENCE */}
              <div className="space-y-2">
                <label className="text-xs font-extrabold text-slate-800 block">
                  Payment Option
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setPaymentChoice('split_upi_cash')}
                    className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex items-start gap-2.5 ${
                      paymentChoice === 'split_upi_cash'
                        ? 'border-brand-600 bg-brand-50/50 ring-2 ring-brand-500/20'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <CreditCard className="h-5 w-5 text-brand-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-extrabold text-slate-900">
                        Pay ₹{platformFee} Suraksha Fee Online + ₹{servicesTotal} to Helper After Work
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Recommended • Direct Cash / Helper UPI after work
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentChoice('full_upi')}
                    className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex items-start gap-2.5 ${
                      paymentChoice === 'full_upi'
                        ? 'border-brand-600 bg-brand-50/50 ring-2 ring-brand-500/20'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <Smartphone className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-extrabold text-slate-900">
                        Pay ₹{platformFee} Booking Fee Now • Pay Helper via UPI
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        0% commission • Instant UPI settle with helper on completion
                      </p>
                    </div>
                  </button>
                </div>
              </div>

              {/* 4. ADDRESS, AREA & MANDATORY LANDMARK */}
              <div className="rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4 bg-white">
                <h3 className="font-display text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 text-brand-600" />
                  <span>Service Location in Deoria</span>
                </h3>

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
                      value="Deoria"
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
                      {DEORIA_CUSTOMER_AREAS.map((area) => (
                        <option key={area} value={area}>
                          {area}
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
                      if (landmarkError) setLandmarkError('');
                    }}
                    className={`input text-sm p-3 ${landmarkError ? 'border-rose-500 ring-2 ring-rose-500/20' : ''}`}
                    placeholder="e.g., Near Hanuman Mandir, Gali No. 2, House #45"
                  />
                  {landmarkError && (
                    <p className="text-xs text-rose-600 font-bold">{landmarkError}</p>
                  )}
                </div>
              </div>

              {submitError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold">
                  {submitError}
                </div>
              )}

              {/* 5. DISPATCH NOW -> OPENS ONLINE BOOKING FEE PAYMENT GATE */}
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="btn-secondary py-3 px-5 text-xs font-bold"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleProceedToBookingFeePayment}
                  className="btn bg-emerald-600 hover:bg-emerald-500 text-white flex-1 py-3.5 px-6 text-sm font-black rounded-xl shadow-lg flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-transform"
                >
                  <Lock className="h-4 w-4" />
                  <span>Dispatch Now (Pay ₹{platformFee} Booking Fee)</span>
                </button>
              </div>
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
