import React, { useState, useEffect, useRef } from 'react';
import {
  ShieldCheck,
  MapPin,
  Phone,
  Star,
  Clock,
  X,
  Lock,
  CheckCircle2,
  CalendarCheck,
  AlertCircle,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useApp } from '../context/AppContext';
import {
  initiateAutoDispatch,
  handleHelperDeclineOrTimeout,
  type DispatchInitiationResult,
} from '../services/dispatchService';
import { getPlatformFee } from '../services/pricingService';
import { SUPPORT_CONFIG } from '../config/support';
import { isNewHelper, toTitleCase } from '../utils/formatters';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import type { Booking, ServiceId, Worker } from '../types';

interface Props {
  open: boolean;
  onClose: () => void;
  serviceName: string;
  serviceCategory?: string;
  areaName: string;
  serviceAmount?: number;
  platformFee?: number;
  totalBill: number;
  preferredHelper?: Worker | null;
  initialDispatchResult?: DispatchInitiationResult | null;
}

export const DispatchRadarModal: React.FC<Props> = ({
  open,
  onClose,
  serviceName,
  serviceCategory,
  areaName,
  serviceAmount,
  platformFee,
  totalBill,
  preferredHelper,
  initialDispatchResult,
}) => {
  const { language } = useLanguage();
  const { workers, currentUser, addBooking, setView } = useApp();
  const isHi = language === 'hi';

  const resolvedPlatformFee = platformFee ?? getPlatformFee(serviceAmount ?? totalBill);
  const resolvedServiceAmount = serviceAmount ?? Math.max(0, totalBill - resolvedPlatformFee);

  const [phase, setPhase] = useState<'pending_assignment' | 'assigned' | 'manual_needed'>('pending_assignment');
  const [dispatchResult, setDispatchResult] = useState<DispatchInitiationResult | null>(null);
  const [matchedHelper, setMatchedHelper] = useState<Worker | null>(null);

  const startOtp = '4821';
  const cleanArea = areaName.replace(/\(coming soon\)/i, '').trim();
  const activeBookingIdRef = useRef<string | null>(null);
  const matchedHelperRef = useRef<Worker | null>(null);
  matchedHelperRef.current = matchedHelper;
  const workersRef = useRef<Worker[]>(workers);
  workersRef.current = workers;
  const hasDispatchedRef = useRef(false);

  // 1. Silent Background Auto-Dispatch Cascade (reuses pre-dispatched result if already created by checkout)
  useEffect(() => {
    if (!open) {
      setPhase('pending_assignment');
      setDispatchResult(null);
      setMatchedHelper(null);
      activeBookingIdRef.current = null;
      hasDispatchedRef.current = false;
      return;
    }

    if (initialDispatchResult) {
      setDispatchResult(initialDispatchResult);
      activeBookingIdRef.current = initialDispatchResult.bookingId;
      hasDispatchedRef.current = true;
      if (initialDispatchResult.status === 'searching_helper' && initialDispatchResult.assigned_helper) {
        setMatchedHelper(initialDispatchResult.assigned_helper);
        setPhase('pending_assignment');
      } else if (initialDispatchResult.status === 'manual_needed') {
        setPhase('manual_needed');
      }
      return;
    }

    if (hasDispatchedRef.current) return;
    hasDispatchedRef.current = true;

    let active = true;

    // Initiate auto-dispatch matching silently in the background
    const srvCat = (serviceCategory || serviceName).toLowerCase();
    initiateAutoDispatch({
      serviceCategory: srvCat,
      customerArea: cleanArea,
      amount: resolvedServiceAmount,
      platformFee: resolvedPlatformFee,
      totalAmount: totalBill,
      customerName: currentUser?.fullName,
      customerPhone: currentUser?.phone,
      localWorkers: workersRef.current,
      preferredHelperId: preferredHelper?.id,
    }).then((res) => {
      if (!active) return;
      setDispatchResult(res);
      activeBookingIdRef.current = res.bookingId;

      if (res.status === 'searching_helper' && res.assigned_helper) {
        setMatchedHelper(res.assigned_helper);

        // Record initial booking in state with clean Pending Assignment placeholder
        const newBooking: Booking = {
          id: res.bookingId,
          bookingCode: `MM-${Date.now().toString().slice(-6)}`,
          customerId: currentUser?.id,
          customerName: currentUser?.fullName || 'Valued Customer',
          customerPhone: currentUser?.phone || '',
          workerName: 'Assigning Helper...',
          workerId: '',
          service: (serviceCategory || 'cook') as ServiceId,
          date: 'Today',
          time: 'Immediate Express Dispatch',
          status: 'searching_helper',
          paymentStatus: 'paid_cash_cod',
          fee: resolvedPlatformFee,
          platform_fee: resolvedPlatformFee,
          amount: resolvedServiceAmount,
          totalAmount: totalBill,
          city: 'Deoria',
          area: cleanArea,
          address: `Deoria, ${cleanArea}`,
          assigned_helper_id: null,
          preferred_helper_id: preferredHelper?.id || null,
          current_offer_helper_id: res.current_offer_helper_id,
          offer_expires_at: res.offer_expires_at,
          attempt_count: res.attempt_count,
          rejected_helper_ids: res.rejected_helper_ids,
          startJobOtp: startOtp,
          endJobOtp: '9134',
        };
        addBooking(newBooking);
      } else if (res.status === 'manual_needed') {
        setPhase('manual_needed');
      }
    }).catch((err: unknown) => {
      console.warn('Dispatch initiation error:', err);
      if (active) setPhase('manual_needed');
    });

    return () => {
      active = false;
    };
  }, [
    open,
    cleanArea,
    serviceCategory,
    serviceName,
    totalBill,
    resolvedServiceAmount,
    resolvedPlatformFee,
    preferredHelper?.id,
    currentUser,
    initialDispatchResult,
    addBooking,
  ]);

  // 2. Real-time background listener for helper acceptance or status updates
  useEffect(() => {
    if (!open || !dispatchResult?.bookingId) return;

    const bId = dispatchResult.bookingId;
    let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;

    if (isSupabaseConfigured && supabase) {
      channel = supabase
        .channel(`booking_updates:${bId}`)
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'bookings',
            filter: `id=eq.${bId}`,
          },
          (payload) => {
            const row = payload.new as Record<string, unknown>;
            if (!row) return;

            if (row.status === 'assigned') {
              setPhase('assigned');
              const assignedId = (row.assigned_helper_id || row.worker_id) as string | undefined;
              if (assignedId) {
                const helper = workersRef.current.find((w) => w.id === assignedId);
                if (helper) setMatchedHelper(helper);
              }
            } else if (row.status === 'manual_needed') {
              setPhase('manual_needed');
            } else if (row.status === 'searching_helper') {
              const offerHelperId = row.current_offer_helper_id as string | null | undefined;
              if (offerHelperId) {
                const nextHelper = workersRef.current.find((w) => w.id === offerHelperId);
                if (nextHelper) setMatchedHelper(nextHelper);
              }
              setDispatchResult((prev) =>
                prev
                  ? {
                      ...prev,
                      attempt_count: typeof row.attempt_count === 'number' ? row.attempt_count : prev.attempt_count + 1,
                      current_offer_helper_id: offerHelperId ?? null,
                    }
                  : null
              );
            }
          }
        )
        .on('broadcast', { event: 'booking_assigned' }, (payload) => {
          setPhase('assigned');
          const helperId = payload.payload?.helperId as string | undefined;
          if (helperId) {
            const h = workersRef.current.find((w) => w.id === helperId);
            if (h) setMatchedHelper(h);
          }
        })
        .on('broadcast', { event: 'booking_status_changed' }, (payload) => {
          if (payload.payload?.status === 'manual_needed') {
            setPhase('manual_needed');
          }
        })
        .subscribe();
    }

    // Window event listeners for local instant updates
    const handleAssignedEvent = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail && detail.bookingId === bId) {
        setPhase('assigned');
        if (detail.helper) {
          setMatchedHelper(detail.helper);
        }
      }
    };

    const handleStatusUpdateEvent = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail && detail.bookingId === bId) {
        if (detail.status === 'assigned') {
          setPhase('assigned');
          if (detail.helper) setMatchedHelper(detail.helper);
        } else if (detail.status === 'manual_needed') {
          setPhase('manual_needed');
        } else if (detail.status === 'searching_helper') {
          if (detail.candidate) setMatchedHelper(detail.candidate);
          setDispatchResult((prev) =>
            prev
              ? {
                  ...prev,
                  attempt_count: detail.attempt_count || prev.attempt_count + 1,
                }
              : null
          );
        }
      }
    };

    window.addEventListener('madadmitra:booking_assigned', handleAssignedEvent);
    window.addEventListener('madadmitra:booking_status_updated', handleStatusUpdateEvent);

    return () => {
      if (channel && supabase) supabase.removeChannel(channel);
      window.removeEventListener('madadmitra:booking_assigned', handleAssignedEvent);
      window.removeEventListener('madadmitra:booking_status_updated', handleStatusUpdateEvent);
    };
  }, [open, dispatchResult?.bookingId]);

  // 3. Silent 2-Minute Cascade in Background (if helper declines or doesn't respond)
  useEffect(() => {
    if (!open || phase !== 'pending_assignment') return;
    let active = true;

    const timeout = setTimeout(() => {
      const bId = activeBookingIdRef.current;
      const currentH = matchedHelperRef.current;
      if (bId && currentH) {
        handleHelperDeclineOrTimeout(bId, currentH.id, {
          serviceCategory: (serviceCategory || serviceName).toLowerCase(),
          customerArea: cleanArea,
          localWorkers: workersRef.current,
        })
          .then((nextRes) => {
            if (!active) return;
            setDispatchResult(nextRes);
            if (nextRes.status === 'searching_helper' && nextRes.assigned_helper) {
              setMatchedHelper(nextRes.assigned_helper);
            } else {
              setPhase('manual_needed');
            }
          })
          .catch((err: unknown) => {
            console.warn('DispatchRadarModal cascade timeout error:', err);
            if (active) setPhase('manual_needed');
          });
      }
    }, 120000); // 2 minutes

    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [open, phase, serviceCategory, serviceName, cleanArea]);

  const handleGoToBookings = () => {
    onClose();
    setView('bookings');
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-fade-in">
      <div className="relative w-full max-w-lg rounded-3xl bg-white border border-slate-200 shadow-elevated p-6 sm:p-8 text-slate-900 max-h-[92dvh] overflow-y-auto">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 h-9 w-9 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 transition-colors z-20 cursor-pointer"
          aria-label="Close"
        >
          <X className="h-5 w-5" />
        </button>

        {/* ── 1. CLEAN REASSURING CONFIRMATION CARD (ASSIGNMENT PENDING) ── */}
        {phase === 'pending_assignment' && (
          <div className="text-center space-y-6 animate-fade-in">
            {/* Success / Pending Reassurance Graphic */}
            <div className="relative mx-auto h-20 w-20 flex items-center justify-center">
              <div className="absolute inset-0 rounded-full bg-emerald-500/20 animate-ping" />
              <div className="grid h-16 w-16 place-items-center rounded-2xl bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 relative z-10">
                <CheckCircle2 className="h-8 w-8" />
              </div>
            </div>

            {/* Title & Subtitle */}
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-black uppercase tracking-wider">
                <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                <span>{isHi ? 'बुकिंग प्राप्त हुई' : 'Booking Placed'}</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-black text-slate-950 tracking-tight leading-snug">
                {isHi ? 'बुकिंग दर्ज! सहायक आवंटन प्रक्रियाधीन है' : 'Booking Placed! Helper Assignment Pending'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                {isHi
                  ? 'हम आपकी बुकिंग के लिए एक सत्यापित सहायक आवंटित कर रहे हैं। जैसे ही वे स्वीकार करेंगे, आपको उनका विवरण यहाँ और \'मेरी बुकिंग\' में दिखाई देगा।'
                  : 'We are assigning a verified helper for your booking. You will see their details here and in \'My Bookings\' as soon as they accept.'}
              </p>
            </div>

            {/* Preferred Helper Cascade Notice */}
            {(preferredHelper || initialDispatchResult?.preferred_helper_id) && (
              <div className="rounded-2xl bg-blue-50 border border-blue-200 px-4 py-3 text-blue-950 text-xs font-semibold flex items-start gap-2.5 text-left shadow-xs">
                <Sparkles className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
                <span>
                  {isHi
                    ? `पहले ${toTitleCase(preferredHelper?.name || 'आपके पसंदीदा मददगार')} को अनुरोध भेजा गया है। यदि वे 2 मिनट में जवाब नहीं देते, तो हम अन्य मददगारों से संपर्क करेंगे।`
                    : `Request sent to ${toTitleCase(preferredHelper?.name || 'your preferred helper')} first. If they don't respond in 2 minutes, we'll try other helpers.`}
                </span>
              </div>
            )}

            {/* Booking Summary Box */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-left space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200/60 pb-2.5">
                <div>
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Service Category</span>
                  <p className="font-extrabold text-slate-900 text-sm sm:text-base">{serviceName}</p>
                </div>
                <div className="text-right">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Location</span>
                  <p className="font-bold text-slate-800 text-xs sm:text-sm flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-brand-600" />
                    <span>{toTitleCase(cleanArea, 'Deoria')}</span>
                  </p>
                </div>
              </div>

              {preferredHelper && (
                <div className="flex items-center justify-between text-xs border-b border-slate-200/60 pb-2.5">
                  <span className="text-slate-500 font-medium">Requested Helper:</span>
                  <span className="font-bold text-slate-800 flex items-center gap-1">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                    {toTitleCase(preferredHelper.name)} ({toTitleCase(preferredHelper.area, 'Deoria')})
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between text-xs">
                <div>
                  <span className="text-slate-500">Estimated Total Bill:</span>
                  <p className="font-black text-slate-900 text-base">₹{totalBill}</p>
                </div>
                <div className="text-right">
                  <span className="text-emerald-700 font-bold bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg inline-flex items-center gap-1">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                    <span>₹{resolvedPlatformFee} Suraksha Protection Active</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Early Launch Reassurance Notice */}
            <div className="rounded-2xl bg-amber-50/80 border border-amber-200 p-3.5 flex items-center gap-3 text-left">
              <div className="h-8 w-8 rounded-xl bg-amber-100 flex items-center justify-center shrink-0">
                <Clock className="h-4 w-4 text-amber-700" />
              </div>
              <p className="text-xs text-amber-900 font-medium leading-relaxed">
                {isHi
                  ? 'देवरिया में शुरुआती लॉन्च: उपलब्ध मददगार से मैच होने में कुछ मिनट लग सकते हैं। आप इस बुकिंग को "मेरी बुकिंग" में देख सकते हैं।'
                  : 'Early launch in Deoria: matching with an available helper may take a few minutes. You can safely track this booking under \'My Bookings\'.'}
              </p>
            </div>

            {/* Primary & Secondary Action Buttons */}
            <div className="pt-2 flex flex-col sm:flex-row gap-3">
              <button
                onClick={handleGoToBookings}
                className="btn-primary flex-1 py-3.5 px-4 text-xs sm:text-sm font-bold rounded-xl shadow-soft flex items-center justify-center gap-2 cursor-pointer active:scale-95"
              >
                <CalendarCheck className="h-4 w-4" />
                <span>{isHi ? 'मेरी बुकिंग देखें' : 'View My Bookings'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                onClick={onClose}
                className="btn-ghost py-3 px-4 text-xs font-bold text-slate-600 hover:text-slate-900 rounded-xl cursor-pointer"
              >
                {isHi ? 'जारी रखें (बंद करें)' : 'Done / Keep Browsing'}
              </button>
            </div>
          </div>
        )}

        {/* ── 2b. FALLBACK CONFIRMED IF HELPER DETAILS STILL SYNCING ── */}
        {phase === 'assigned' && !matchedHelper && (
          <div className="space-y-4 animate-fade-in text-center py-4">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <h3 className="font-display text-xl font-black text-slate-950">
              {isHi ? 'मददगार कन्फर्म हो गया!' : 'Helper Confirmed & Assigned!'}
            </h3>
            <p className="text-xs text-slate-600">
              {isHi
                ? 'आपकी बुकिंग कन्फर्म हो गई है। विवरण देखने के लिए माई बुकिंग्स खोलें।'
                : 'Your booking is confirmed. Open My Bookings to view your helper details and Start OTP.'}
            </p>
            <button
              onClick={handleGoToBookings}
              className="btn-primary w-full py-3 text-sm font-bold rounded-xl cursor-pointer"
            >
              {isHi ? 'माई बुकिंग्स देखें' : 'View My Bookings'}
            </button>
          </div>
        )}

        {/* ── 2. HELPER ASSIGNED & ACCEPTED VIEW ── */}
        {phase === 'assigned' && matchedHelper && (
          <div className="space-y-5 animate-fade-in text-left">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="badge bg-emerald-100 text-emerald-800 font-bold text-xs flex items-center gap-1.5 px-3 py-0.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  <span>{isHi ? 'कारीगर ने काम स्वीकार किया' : 'Job Accepted • Helper Assigned'}</span>
                </span>
                <h3 className="font-display text-xl font-black text-slate-950 mt-1">
                  {serviceName}
                </h3>
              </div>
              <div className="text-right">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Est. Arrival</span>
                <span className="text-xl font-black text-brand-600 flex items-center gap-1">
                  <Clock className="h-4 w-4" />
                  ~18 mins
                </span>
              </div>
            </div>

            {/* Assigned Helper Card */}
            <div className="rounded-2xl border-2 border-emerald-300 bg-emerald-50/50 p-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div
                  className={`grid h-14 w-14 shrink-0 place-items-center rounded-2xl ${
                    matchedHelper.avatarColor || 'bg-brand-600'
                  } text-white font-extrabold text-xl shadow-soft`}
                >
                  {matchedHelper.name.charAt(0)}
                </div>
                <div>
                  <h4 className="font-extrabold text-slate-950 text-base flex items-center gap-1.5">
                    <span>{toTitleCase(matchedHelper.name)}</span>
                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  </h4>
                  <div className="flex items-center gap-2 text-xs text-slate-600 mt-0.5">
                    {isNewHelper(matchedHelper) ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 text-sky-800 border border-sky-200 px-2 py-0.5 text-[10px] font-bold">
                        ✨ New Helper
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-amber-500 font-bold">
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                        {matchedHelper.rating}
                      </span>
                    )}
                    <span>•</span>
                    <span className="text-emerald-700 font-bold">Aadhaar Verified</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    📍 {toTitleCase(matchedHelper.primary_area || cleanArea, 'Deoria')} • {matchedHelper.phone || '94500 00000'}
                  </p>
                </div>
              </div>

              {matchedHelper.phone && (
                <a
                  href={`tel:${matchedHelper.phone}`}
                  className="btn bg-emerald-600 hover:bg-emerald-500 text-white h-11 w-11 rounded-xl flex items-center justify-center shrink-0 shadow-soft active:scale-95"
                  aria-label="Call helper"
                >
                  <Phone className="h-5 w-5" />
                </a>
              )}
            </div>

            {/* SafeStart Start-Job OTP Card */}
            <div className="rounded-2xl bg-slate-950 text-white p-4 space-y-2 border border-slate-800">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-amber-400 flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5" />
                  SafeStart™ Service Code (Start OTP)
                </span>
                <span className="badge bg-amber-400/20 text-amber-300 text-[10px]">
                  {isHi ? 'कारीगर को बताएं' : 'Share on arrival'}
                </span>
              </div>
              <div className="flex items-center justify-between bg-white/10 p-3 rounded-xl border border-white/10">
                <span className="font-mono text-3xl font-black text-amber-400 tracking-widest">{startOtp}</span>
                <p className="text-[11px] text-slate-300 max-w-[180px] leading-tight text-right">
                  {isHi
                    ? 'कारीगर के घर पहुँचने पर यह कोड बताएं ताकि काम शुरू हो सके।'
                    : 'Helper will input this 4-digit code to start the service session.'}
                </p>
              </div>
            </div>

            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs flex items-center justify-between">
              <div>
                <span className="text-slate-500 text-[11px]">Total Transparent Amount:</span>
                <p className="font-extrabold text-slate-900 text-base">₹{totalBill} (Pay Cash/UPI after work)</p>
              </div>
              <span className="badge bg-emerald-100 text-emerald-800 font-bold">Direct To Helper</span>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row gap-2.5">
              <button
                onClick={handleGoToBookings}
                className="btn-primary flex-1 py-3 px-4 text-xs font-bold rounded-xl shadow-soft flex items-center justify-center gap-2"
              >
                <CalendarCheck className="h-4 w-4" />
                <span>View in My Bookings</span>
              </button>
              <button
                onClick={onClose}
                className="btn-ghost py-3 px-4 text-xs font-bold text-slate-600 rounded-xl"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {/* ── 3. MANUAL NEEDED / HIGH DEMAND DESK ── */}
        {phase === 'manual_needed' && (
          <div className="py-6 text-center space-y-4 animate-fade-in">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-amber-100 text-amber-700 shadow-soft">
              <AlertCircle className="h-7 w-7 text-amber-700" />
            </div>
            <span className="badge bg-amber-100 text-amber-900 font-bold text-xs">
              {isHi ? 'स्थिति: मैन्युअल असाइनमेंट जारी' : 'Status: Manual Assignment in Progress'}
            </span>
            <h3 className="font-display text-xl font-bold text-slate-950">
              {isHi ? 'आपके क्षेत्र में भारी मांग है' : 'High Demand in Your Area'}
            </h3>
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 text-sm font-semibold leading-relaxed max-w-md mx-auto">
              <p>
                {isHi
                  ? 'आपके क्षेत्र में भारी मांग है — हमारी टीम जल्द ही आपके लिए एक सत्यापित पार्टनर को मैन्युअल रूप से असाइन कर रही है।'
                  : 'High demand in your area — our team is manually assigning a verified partner for you shortly.'}
              </p>
            </div>
            <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
              {isHi
                ? 'हमारा देवरिया क्षेत्रीय नोडल केंद्र तुरंत उपलब्ध सबसे नजदीकी मिस्त्री से संपर्क कर रहा है। आपको जल्द ही कॉल या एसएमएस प्राप्त होगा।'
                : 'Our Deoria nodal team is directly coordinating with nearby partners. You can track this booking under \'My Bookings\'.'}
            </p>
            <div className="pt-2 flex flex-col sm:flex-row gap-2.5 justify-center">
              <button
                onClick={handleGoToBookings}
                className="btn-primary py-3 px-5 text-xs font-bold rounded-xl shadow-soft flex items-center justify-center gap-2"
              >
                <CalendarCheck className="h-4 w-4" />
                <span>View in My Bookings</span>
              </button>
              <a
                href={`tel:${SUPPORT_CONFIG.phoneDisplay.replace(/[^+\d]/g, '')}`}
                className="btn bg-rose-600 hover:bg-rose-500 text-white py-3 px-4 text-xs font-bold rounded-xl shadow-soft flex items-center justify-center gap-1.5"
              >
                <Phone className="h-4 w-4" />
                <span>Call Helpdesk ({SUPPORT_CONFIG.phoneDisplay})</span>
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default DispatchRadarModal;
