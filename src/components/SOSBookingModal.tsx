import { useState, useEffect } from 'react';
import { Zap, Clock, CheckCircle2, Bell, Sparkles } from 'lucide-react';
import Modal from './Modal';
import { useApp } from '../context/AppContext';
import { SERVICE_LABELS, type ServiceId } from '../data/mockData';
import { logServiceDemand } from '../services/availabilityService';
import { getPlatformFee, IS_PAYMENT_GATEWAY_LIVE } from '../services/pricingService';

interface SOSBookingModalProps {
  open: boolean;
  onClose: () => void;
}

const UPCOMING_SOS_CATEGORIES: ServiceId[] = ['cook', 'electrician', 'plumber'];

export default function SOSBookingModal({ open, onClose }: SOSBookingModalProps) {
  const { workers, city, addBooking, setView, setSelectedCategory, currentUser, openAuthModal, showToast } = useApp();
  const [selectedService, setSelectedService] = useState<ServiceId>('cleaner');
  const [step, setStep] = useState<'select' | 'dispatched' | 'notified'>('select');
  const [matchedWorker, setMatchedWorker] = useState<string>('');
  const [notifying, setNotifying] = useState(false);

  useEffect(() => {
    if (open) {
      setSelectedService('cleaner');
      setStep('select');
      setMatchedWorker('');
      setNotifying(false);
    }
  }, [open]);

  const cleanLocation = city.replace(/\(coming soon\)/i, '').trim();
  const isEmergencyEligible = selectedService === 'cleaner';

  const availableHelpers = workers.filter(
    (w) =>
      (w.online || w.is_online) &&
      (w.verified || w.is_verified) &&
      (!w.city || w.city.toLowerCase().includes('deoria') || w.city.toLowerCase() === city.toLowerCase()) &&
      (w.service === 'cleaner' || w.service_category === 'cleaner')
  );

  const handleDispatch = () => {
    if (!isEmergencyEligible || availableHelpers.length === 0) return;
    if (!currentUser) {
      showToast('Please sign in or register to place a priority dispatch.', 'info');
      openAuthModal('customer', 'login');
      return;
    }

    if (!IS_PAYMENT_GATEWAY_LIVE) {
      onClose();
      if (setSelectedCategory) setSelectedCategory('cleaner');
      setView('category');
      showToast('Select House Maid tasks in Rate Card to apply MADADDO (₹0 fee) or request priority dispatch.', 'info');
      return;
    }

    const candidate = availableHelpers[0];
    setMatchedWorker(candidate.name);

    const serviceAmount = candidate.pricePerVisit || 149;
    const platformFee = getPlatformFee(serviceAmount, true, false); // Tier fee + ₹30 Priority Dispatch Fee (House Maid & Cleaning only)

    addBooking({
      id: `SOS-${Date.now().toString().slice(-4)}`,
      customerId: currentUser.id,
      customerName: currentUser.fullName,
      customerPhone: currentUser.phone,
      workerName: candidate.name,
      service: 'cleaner',
      date: 'Today (Priority Dispatch)',
      time: 'Priority Dispatch',
      status: 'upcoming',
      paymentStatus: 'booking_fee_paid',
      fee: platformFee,
      platform_fee: platformFee,
      amount: serviceAmount,
      totalAmount: serviceAmount + platformFee,
      area: candidate.area || cleanLocation,
      address: `Deoria, ${cleanLocation}`,
      isUrgentSOS: true,
      notes: '🚨 PRIORITY DISPATCH (+₹30): House Maid & Cleaning',
    });

    setStep('dispatched');
  };

  const handleNotify = async () => {
    setNotifying(true);
    try {
      await logServiceDemand({
        phone: currentUser?.phone || null,
        city: 'Deoria',
        area: cleanLocation,
        serviceCategory: selectedService,
        customerId: currentUser?.id,
      });
      setStep('notified');
    } catch (err) {
      console.warn('SOS waitlist notify failed:', err);
      showToast('Could not save notification request. Please try again.', 'error');
    } finally {
      setNotifying(false);
    }
  };

  const handleViewBookings = () => {
    onClose();
    setView('bookings');
  };

  return (
    <Modal open={open} onClose={onClose} title="">
      <div className="py-2 space-y-4">
        {step === 'select' ? (
          <div>
            <div className="text-center">
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-amber-500/10 text-amber-600 shadow-sm border border-amber-200">
                <Zap className="h-7 w-7 text-amber-600 animate-bounce" />
              </div>
              <span className="badge bg-amber-100 text-amber-900 font-extrabold uppercase mt-3">
                Priority Dispatch
              </span>
              <h3 className="mt-1 font-display text-2xl font-black text-slate-900">
                House Maid &amp; Cleaning Dispatch
              </h3>
              <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
                Urgent cleaning needed in {cleanLocation}? Priority Dispatch (+₹30) is live exclusively for House Maid &amp; Cleaning.
              </p>
            </div>

            {/* Live Emergency Category (House Maid & Cleaning Only) */}
            <div className="mt-5 space-y-2">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-500 block">
                Live Priority Service (Deoria)
              </label>
              <button
                type="button"
                onClick={() => setSelectedService('cleaner')}
                className={`w-full p-3.5 rounded-2xl border-2 text-xs font-bold transition-all text-left flex items-center justify-between ${
                  selectedService === 'cleaner'
                    ? 'border-emerald-500 bg-emerald-50/70 text-emerald-950 shadow-sm'
                    : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-white'
                }`}
              >
                <div>
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase text-emerald-700">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    LIVE FOR PRIORITY DISPATCH
                  </span>
                  <p className="font-extrabold text-sm text-slate-950 mt-0.5">
                    {SERVICE_LABELS.cleaner}
                  </p>
                </div>
                <Zap className="h-4 w-4 text-amber-600 fill-amber-500 shrink-0" />
              </button>
            </div>

            {/* Upcoming Categories Waitlist */}
            <div className="mt-4 space-y-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                Launching Soon in Deoria (Notify Me Waitlist)
              </label>
              <div className="grid grid-cols-3 gap-2">
                {UPCOMING_SOS_CATEGORIES.map((srv) => (
                  <button
                    key={srv}
                    type="button"
                    onClick={() => setSelectedService(srv)}
                    className={`p-2.5 rounded-xl border text-[11px] font-bold transition-all text-left flex flex-col justify-between ${
                      selectedService === srv
                        ? 'border-amber-500 bg-amber-50 text-amber-950 ring-2 ring-amber-200 shadow-sm'
                        : 'border-slate-200 hover:border-amber-300 text-slate-600 bg-slate-50/70'
                    }`}
                  >
                    <span className="leading-snug">{SERVICE_LABELS[srv]}</span>
                    <span className="mt-1 text-[9px] font-black uppercase text-amber-700">
                      Launching Soon
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Route non-maid categories OR unavailable maid to Waitlist */}
            {!isEmergencyEligible ? (
              <div className="mt-4 p-3.5 bg-amber-50 border border-amber-300 rounded-2xl text-xs space-y-2.5">
                <div className="flex items-center gap-1.5 font-bold text-amber-950">
                  <Sparkles className="h-4 w-4 text-amber-600 shrink-0" />
                  <span>{SERVICE_LABELS[selectedService]} — Launching Soon in {cleanLocation}</span>
                </div>
                <p className="text-[11px] text-amber-900 leading-relaxed">
                  Priority Dispatch (+₹30) is currently available only for <strong>House Maid &amp; Cleaning</strong>.
                  Join the waitlist for {SERVICE_LABELS[selectedService]} and we will notify you at launch!
                </p>
                <button
                  type="button"
                  onClick={handleNotify}
                  disabled={notifying}
                  className="btn bg-brand-600 hover:bg-brand-700 text-white w-full py-2.5 text-xs font-bold rounded-xl shadow-soft flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Bell className="h-3.5 w-3.5" />
                  <span>{notifying ? 'Adding to Waitlist...' : `Launching Soon — Notify Me for ${SERVICE_LABELS[selectedService]}`}</span>
                </button>
              </div>
            ) : availableHelpers.length === 0 ? (
              <div className="mt-4 p-3.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs space-y-2.5">
                <div className="flex items-center gap-1.5 font-bold text-slate-900">
                  <Clock className="h-4 w-4 text-amber-600 shrink-0" />
                  <span>Browse House Maid &amp; Cleaning Rate Card or Join Alert List</span>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  No maid is marked online right now in {cleanLocation}. You can schedule from our House Maid rate card (starting at ₹119) or get notified as soon as an emergency maid comes online.
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      if (setSelectedCategory) setSelectedCategory('cleaner');
                      setView('category');
                    }}
                    className="btn-primary flex-1 py-2.5 text-xs font-bold rounded-xl cursor-pointer"
                  >
                    Open Maid Rate Card →
                  </button>
                  <button
                    type="button"
                    onClick={handleNotify}
                    disabled={notifying}
                    className="btn bg-white border border-slate-300 text-slate-800 hover:bg-slate-100 flex-1 py-2.5 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Bell className="h-3.5 w-3.5 text-amber-600" />
                    <span>{notifying ? 'Logging...' : 'Notify Me'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="mt-4 rounded-xl bg-amber-50/70 p-3 text-xs text-slate-700 flex items-center justify-between border border-amber-200">
                  <span className="flex items-center gap-1.5 font-semibold text-amber-950">
                    <Clock className="h-4 w-4 text-amber-600 shrink-0" /> Priority Dispatch (Maid &amp; Cleaning)
                  </span>
                  <span className="font-bold text-amber-900">+₹30 Priority Fee</span>
                </div>

                <button
                  onClick={handleDispatch}
                  className="btn-primary bg-amber-600 hover:bg-amber-700 w-full mt-4 py-3 text-xs font-black shadow-md flex items-center justify-center gap-2 rounded-xl cursor-pointer"
                >
                  <Zap className="h-4 w-4" /> Priority Dispatch House Maid (+₹30)
                </button>
              </>
            )}
          </div>
        ) : step === 'dispatched' ? (
          <div className="text-center py-6 space-y-4">
            <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-100 text-emerald-600">
              <CheckCircle2 className="h-10 w-10" />
            </div>
            <h3 className="font-display text-2xl font-extrabold text-slate-900">
              Emergency Maid Dispatched!
            </h3>
            <p className="text-xs text-slate-600 max-w-sm mx-auto">
              <span className="font-bold text-slate-900">{matchedWorker}</span> has been assigned for your
              House Maid &amp; Cleaning priority request in {cleanLocation}.
            </p>
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 font-bold">
              ⚡ Priority Dispatch Initiated — Helper Notified
            </div>
            <button
              onClick={handleViewBookings}
              className="btn-primary w-full py-3 text-xs font-bold"
            >
              Track in My Bookings
            </button>
          </div>
        ) : (
          <div className="text-center py-6 space-y-3">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-emerald-100 text-emerald-600 shadow-soft">
              <CheckCircle2 className="h-8 w-8 text-emerald-600" />
            </div>
            <h3 className="font-display text-xl font-bold text-slate-900">
              Added to Waitlist!
            </h3>
            <p className="text-xs text-slate-600 max-w-sm mx-auto">
              We have logged your request for {SERVICE_LABELS[selectedService]} in {cleanLocation}. You&apos;ll be notified as soon as verified helpers go live!
            </p>
            <button
              type="button"
              onClick={onClose}
              className="btn-primary mt-2 py-2.5 px-6 text-xs font-bold rounded-xl"
            >
              Done
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
