import { useState, useEffect, useRef, useMemo } from 'react';
import {
  Power,
  Star,
  TrendingUp,
  Wallet,
  BadgeCheck,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  Phone,
  MapPin,
  Lock,
  PlusCircle,
  Radio,
  Sparkles,
  Camera,
  Landmark,
  AlertCircle,
  Briefcase,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLanguage } from '../context/LanguageContext';
import { SERVICE_LABELS } from '../data/mockData';
import type { Booking, ServiceId, Worker } from '../types';
import AudioJobAlert from './AudioJobAlert';
import Modal from './Modal';
import AadhaarVerificationCard from './AadhaarVerificationCard';
import { SupportContactCard } from './AadhaarVerifyExplainer';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  subscribeToHelperOffers,
  handleHelperAccept,
  handleHelperDeclineOrTimeout,
} from '../services/dispatchService';
import { getPlatformFee, IS_PAYMENT_GATEWAY_LIVE } from '../services/pricingService';
import { saveSession } from '../services/authService';
import {
  getTokenLedgerSummary,
  saveHelperUpiId,
  isValidHelperUpiId,
  SIGNUP_FREE_LEADS,
  LEAD_TOKEN_COST_INR,
} from '../services/tokenLedgerService';
import { getLocalDateString } from '../utils/formatters';

interface IncomingJobOffer {
  bookingId: string;
  serviceCategory: string;
  customerArea: string;
  customerName?: string;
  customerPhone?: string;
  address?: string;
  totalAmount: number;
  offerExpiresAt: string | null;
  attemptCount: number;
  distanceKm?: number;
}

export default function WorkerDashboard() {
  const {
    workers,
    toggleWorkerOnline,
    bookings,
    addBooking,
    updateBooking,
    setView,
    currentUser,
    setCurrentUser,
    openAuthModal,
    forceHelperLogout,
    showToast,
  } = useApp();
  const { language } = useLanguage();
  const isHi = language === 'hi';

  const [animating, setAnimating] = useState(false);
  const [sikkaBalance, setSikkaBalance] = useState(0);
  const [showRechargeModal, setShowRechargeModal] = useState(false);
  const [showIncomingAlert, setShowIncomingAlert] = useState(false);
  const [incomingOffer, setIncomingOffer] = useState<IncomingJobOffer | null>(null);
  const [startOtpInputs, setStartOtpInputs] = useState<Record<string, string>>({});
  const [endOtpInputs, setEndOtpInputs] = useState<Record<string, string>>({});
  const [otpErrors, setOtpErrors] = useState<Record<string, string>>({});
  const [successNotices, setSuccessNotices] = useState<Record<string, string>>({});
  const [activeKeypad, setActiveKeypad] = useState<{ id: string; type: 'start' | 'end' } | null>(null);
  const [upiInput, setUpiInput] = useState('');
  const [upiError, setUpiError] = useState('');
  const [upiSaving, setUpiSaving] = useState(false);
  const [upiSavedNotice, setUpiSavedNotice] = useState(false);
  const [activeTab, setActiveTab] = useState<'jobs' | 'wallet' | 'kyc'>('jobs');
  const animateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const acceptingOfferRef = useRef(false);

  useEffect(() => {
    return () => {
      if (animateTimerRef.current) clearTimeout(animateTimerRef.current);
    };
  }, []);

  const handleKeypadPress = (bookingId: string, type: 'start' | 'end', digit: string) => {
    if (type === 'start') {
      const cur = startOtpInputs[bookingId] || '';
      if (cur.length < 4) setStartOtpInputs((p) => ({ ...p, [bookingId]: cur + digit }));
    } else {
      const cur = endOtpInputs[bookingId] || '';
      if (cur.length < 4) setEndOtpInputs((p) => ({ ...p, [bookingId]: cur + digit }));
    }
  };

  const handleKeypadBackspace = (bookingId: string, type: 'start' | 'end') => {
    if (type === 'start') {
      const cur = startOtpInputs[bookingId] || '';
      setStartOtpInputs((p) => ({ ...p, [bookingId]: cur.slice(0, -1) }));
    } else {
      const cur = endOtpInputs[bookingId] || '';
      setEndOtpInputs((p) => ({ ...p, [bookingId]: cur.slice(0, -1) }));
    }
  };

  const safeWorkers = Array.isArray(workers) ? workers : [];
  const safeBookings = useMemo(() => (Array.isArray(bookings) ? bookings : []), [bookings]);
  const currentUserNameLower = (currentUser?.fullName || '').trim().toLowerCase();
  const currentUserPhoneDigits = (currentUser?.phone || '').replace(/\D/g, '').slice(-10);

  // Null-safe resolution of logged-in helper profile (computed before conditional return so hooks stay unconditional)
  const me: Worker =
    (currentUser?.id && safeWorkers.find((w) => w?.user_id === currentUser.id)) ||
    (currentUserNameLower
      ? safeWorkers.find((w) => (w?.name || '').trim().toLowerCase() === currentUserNameLower)
      : undefined) ||
    (currentUserPhoneDigits
      ? safeWorkers.find(
          (w) =>
            w?.phone &&
            String(w.phone).replace(/\D/g, '').endsWith(currentUserPhoneDigits)
        )
      : undefined) || {
      id: currentUser?.id || 'partner_pending',
      name: currentUser?.fullName || 'Service Partner',
      phone: currentUser?.phone || '',
      upi_id: currentUser?.upi_id || '',
      service: (currentUser?.service as ServiceId) || 'cleaner',
      rating: 5.0,
      jobs: 0,
      city: currentUser?.city || 'Deoria',
      area: currentUser?.area || 'Raghav Nagar',
      online: true,
      pricePerVisit: 200,
      avatarColor: 'bg-emerald-600',
      verified: currentUser?.kyc?.status === 'verified',
      experienceYears: 1,
      badgeTag:
        currentUser?.kyc?.status === 'verified'
          ? isHi
            ? 'सत्यापित साथी'
            : 'Verified Partner'
          : 'New Partner',
      about: 'Local Deoria household service partner.',
      sikkaBalance: sikkaBalance,
      kyc: currentUser?.kyc || {
        aadhaarLastFour: '',
        status: 'unverified',
      },
    };

  const myBookings = safeBookings.filter(
    (b) =>
      b &&
      ((me.name && b.workerName === me.name) ||
        (me.id && (b.workerId === me.id || b.assigned_helper_id === me.id)))
  );
  const activeBookings = myBookings.filter((b) => b.status === 'accepted' || b.status === 'in_progress');
  const completedBookingsList = myBookings.filter((b) => b.status === 'completed');
  const completedJobs = completedBookingsList.length;
  const completedDirectEarnings = completedBookingsList.reduce(
    (sum, b) => sum + (Number(b.amount ?? b.totalAmount ?? 0) || 0),
    0
  );

  // Sync ledger-backed token balance (SUM(delta) from public.token_ledger) and helper UPI input
  const activeUserId = currentUser?.id;
  const activeUserRole = currentUser?.role;
  useEffect(() => {
    if (!activeUserId || activeUserRole !== 'worker' || !me?.id) return;
    let active = true;
    getTokenLedgerSummary(me.id, activeUserId)
      .then((summary) => {
        if (active) setSikkaBalance(Number(summary?.balance ?? 0));
      })
      .catch(() => {
        if (active) setSikkaBalance(0);
      });
    return () => {
      active = false;
    };
  }, [me?.id, activeUserId, activeUserRole, safeBookings]);

  useEffect(() => {
    setUpiInput(currentUser?.upi_id || me?.upi_id || '');
  }, [currentUser?.upi_id, me?.upi_id]);

  const meMetadataRef = useRef({ service: me.service, area: me.area, pricePerVisit: me.pricePerVisit });
  meMetadataRef.current = { service: me.service, area: me.area, pricePerVisit: me.pricePerVisit };

  // ── Dedicated Real-Time Delete Guard for Helper Dashboard ──
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !currentUser || currentUser.role !== 'worker') return;

    const myHelperId = me.id;
    const authUserId = currentUser.id;
    const myPhoneDigits = (currentUser.phone || me.phone || '').replace(/\D/g, '').slice(-10);

    const channel = supabase
      .channel(`worker_dashboard_delete_guard_${myHelperId}`)
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'helpers' },
        async (payload) => {
          const old = (payload.old as Record<string, unknown>) || {};
          const delId = old.id;
          const delUserId = old.user_id;
          const delPhone = old.phone ? String(old.phone).replace(/\D/g, '').slice(-10) : '';

          if (
            delId === myHelperId ||
            delId === authUserId ||
            (delUserId && (delUserId === authUserId || delUserId === myHelperId)) ||
            (delPhone && myPhoneDigits && delPhone === myPhoneDigits)
          ) {
            console.warn('WorkerDashboard: Helper record deleted by admin. Triggering real-time logout.');
            await forceHelperLogout('Your helper account has been removed by the administrator.');
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [me.id, me.phone, currentUser, forceHelperLogout]);

  // Real-time subscription to incoming dispatch offers
  useEffect(() => {
    if (!activeUserId || activeUserRole !== 'worker' || !me?.id) return;
    let active = true;

    // 1. Initial check for existing active offer on bookings table
    if (isSupabaseConfigured && supabase) {
      Promise.resolve(
        supabase
          .from('bookings')
          .select('*')
          .eq('current_offer_helper_id', me.id)
          .eq('status', 'searching_helper')
          .gt('offer_expires_at', new Date().toISOString())
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()
      )
        .then(({ data, error }) => {
          if (!active) return;
          if (!error && data) {
            const meta = meMetadataRef.current;
            setIncomingOffer({
              bookingId: data.id,
              serviceCategory: data.service || meta.service,
              customerArea: data.area || meta.area,
              customerName: data.customer_name,
              customerPhone: data.customer_phone,
              address: data.address,
              totalAmount: Number(data.total_amount) || meta.pricePerVisit || 200,
              offerExpiresAt: data.offer_expires_at,
              attemptCount: data.attempt_count || 1,
              distanceKm: 1.2,
            });
            setShowIncomingAlert(true);
          }
        })
        .catch((err: unknown) => {
          console.warn('Initial offer lookup failed:', err);
        });
    }

    // 2. Real-time subscription to postgres_changes and broadcast channel
    const unsubscribe = subscribeToHelperOffers(me.id, (payload: Record<string, unknown>) => {
      if (!active) return;
      const meta = meMetadataRef.current;
      const bId = String(payload.bookingId || payload.id || '');
      if (!bId) return;
      const srv = String(payload.serviceCategory || payload.service || meta.service);
      const area = String(payload.customerArea || payload.area || meta.area);
      const fee = Number(payload.totalAmount || payload.total_amount) || meta.pricePerVisit || 200;
      const expires = String(
        payload.offerExpiresAt ||
        payload.offer_expires_at ||
        new Date(Date.now() + 120000).toISOString()
      );
      const attempts = Number(payload.attemptCount || payload.attempt_count || 1);

      setIncomingOffer({
        bookingId: bId,
        serviceCategory: srv,
        customerArea: area,
        customerName: typeof payload.customerName === 'string' ? payload.customerName : (typeof payload.customer_name === 'string' ? payload.customer_name : undefined),
        customerPhone: typeof payload.customerPhone === 'string' ? payload.customerPhone : (typeof payload.customer_phone === 'string' ? payload.customer_phone : undefined),
        address: typeof payload.address === 'string' ? payload.address : undefined,
        totalAmount: fee,
        offerExpiresAt: expires,
        attemptCount: attempts,
        distanceKm: Number(payload.distanceKm) || 1.2,
      });
      setShowIncomingAlert(true);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [activeUserId, activeUserRole, me?.id]);

  // If user is not logged in as a worker, show the Dedicated Partner Onboarding Portal
  if (currentUser?.role !== 'worker') {
    return (
      <div className="mx-auto max-w-4xl px-4 sm:px-6 py-8 sm:py-12 space-y-8 animate-fade-in">
        {/* Hero Section */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-brand-950 to-slate-900 p-8 sm:p-12 text-white shadow-xl">
          <div className="relative z-10 max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-500/20 px-3.5 py-1 text-xs font-bold text-brand-300 border border-brand-500/30">
              <ShieldCheck className="h-4 w-4" />
              {isHi ? 'आधिकारिक मदद मित्र सेवा साथी पोर्टल' : 'Official MadadMitra Service Partner Portal'}
            </span>
            <h1 className="mt-4 font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-white leading-tight">
              {isHi ? (
                <>अपनी मेहनत की पूरी कमाई खुद रखें।<br /><span className="text-amber-300">0% कमीशन। प्रति स्वीकार्य काम ₹10।</span></>
              ) : (
                <>Keep 100% of Your Earnings.<br /><span className="text-amber-300">0% commission. ₹10 per accepted job.</span></>
              )}
            </h1>
            <p className="mt-3 text-sm sm:text-base text-slate-300 leading-relaxed">
              {isHi
                ? 'देवरिया के स्थानीय सेवा साथी नेटवर्क से जुड़ें। साइनअप पर 5 मुफ़्त लीड पाएं और ग्राहकों से मिलने वाला 100% पैसा खुद रखें।'
                : 'Join Deoria’s local helper network. Get 5 free leads on signup and keep 100% of what customers pay with 0% commission.'}
            </p>

            <div className="mt-8 flex flex-col sm:flex-row gap-3">
              <button
                onClick={() => openAuthModal('worker', 'signup')}
                className="btn bg-brand-600 hover:bg-brand-500 text-white font-bold py-3.5 px-6 rounded-xl shadow-lg shadow-brand-900/50 flex items-center justify-center gap-2"
              >
                <span>{isHi ? 'हेल्पर के रूप में पंजीकरण करें' : 'Register as Service Partner'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                onClick={() => openAuthModal('worker', 'login')}
                className="btn bg-white/10 hover:bg-white/20 text-white font-semibold py-3.5 px-6 rounded-xl border border-white/20 flex items-center justify-center gap-2"
              >
                <span>{isHi ? 'मौजूदा साथी लॉगिन' : 'Existing Partner Login'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Zero-Dummy Policy Card */}
        <div className="rounded-2xl border-2 border-emerald-300 bg-emerald-50/70 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-600 text-white shadow-sm">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display font-bold text-emerald-950 text-base">
                {isHi ? 'आधार-सत्यापित पहचान व स्थानीय भरोसा' : 'Aadhaar-Verified Identity & Local Onboarding'}
              </h3>
              <p className="mt-1 text-xs text-emerald-800 leading-relaxed">
                {isHi
                  ? 'मदद मित्र पर कोई फर्जी प्रोफाइल नहीं है। हर कारीगर सहमति-आधारित मास्क्ड आधार दस्तावेज़ जांच और देवरिया ऑनबोर्डिंग जांच से सत्यापित है।'
                  : 'MadadMitra maintains a strict Zero-Dummy Profile Policy. Helpers complete consent-based masked/offline Aadhaar document checks and Deoria onboarding review.'}
              </p>
            </div>
          </div>
          <button
            onClick={() => openAuthModal('worker', 'signup')}
            className="btn-primary py-2 px-4 text-xs font-bold whitespace-nowrap self-start sm:self-auto shrink-0"
          >
            {isHi ? 'केवाईसी शुरू करें' : 'Start KYC Verification'}
          </button>
        </div>

        {/* Benefits Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="card p-5">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-600 font-bold text-lg">
              ₹0
            </div>
            <h4 className="mt-3 font-bold text-slate-900 text-sm">
              {isHi ? '0% कमीशन' : '0% Commission'}
            </h4>
            <p className="mt-1 text-xs text-slate-500">
              {isHi
                ? 'कई प्लेटफॉर्म कमीशन काटते हैं। मदद मित्र पर 0% कमीशन — सिर्फ ₹10 प्रति स्वीकार्य काम।'
                : 'Many platforms charge commissions on your earnings. With MadadMitra: 0% commission. ₹10 per accepted job.'}
            </p>
          </div>

          <div className="card p-5">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-600 font-bold">
              <Wallet className="h-5 w-5" />
            </div>
            <h4 className="mt-3 font-bold text-slate-900 text-sm">
              {isHi ? 'सीधे नकद / यूपीआई भुगतान' : 'Direct Customer Cash/UPI'}
            </h4>
            <p className="mt-1 text-xs text-slate-500">
              {isHi
                ? 'ग्राहक काम पूरा होने पर सीधे नकद या आपके व्यक्तिगत UPI पर भुगतान करता है।'
                : 'Customer pays cash or transfers to your personal UPI upon completion. Zero delay or holding.'}
            </p>
          </div>

          <div className="card p-5">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-amber-50 text-amber-600 font-bold">
              <BadgeCheck className="h-5 w-5" />
            </div>
            <h4 className="mt-3 font-bold text-slate-900 text-sm">
              {isHi ? 'आधार-सत्यापित प्रोफ़ाइल' : 'Aadhaar-Verified Profile'}
            </h4>
            <p className="mt-1 text-xs text-slate-500">
              {isHi
                ? 'सहमति-आधारित आधार KYC जांच से देवरिया के परिवारों का भरोसा बनाएं।'
                : 'Build trust with Deoria families through consent-based Aadhaar KYC and direct service coordination.'}
            </p>
          </div>

          <div className="card p-5">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-purple-50 text-purple-600 font-bold">
              <Star className="h-5 w-5" />
            </div>
            <h4 className="mt-3 font-bold text-slate-900 text-sm">
              {isHi ? 'साइनअप पर 5 मुफ़्त लीड' : '5 Free Leads on Signup'}
            </h4>
            <p className="mt-1 text-xs text-slate-500">
              {isHi
                ? 'साइनअप पर 5 मुफ़्त लीड पाएं। टोकन केवल काम स्वीकार करने पर कटता है, देखने या मना करने पर नहीं।'
                : '5 free leads on signup. Only 1 token (₹10) is deducted when you accept a job — never on viewing or declining.'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Null-safe helper dashboard view below (all hooks already ran unconditionally above)
  const handleToggle = () => {
    setAnimating(true);
    toggleWorkerOnline(me.id);
    if (animateTimerRef.current) clearTimeout(animateTimerRef.current);
    animateTimerRef.current = setTimeout(() => setAnimating(false), 400);
  };

  const handleSaveHelperUpi = async (e: React.FormEvent) => {
    e.preventDefault();
    setUpiError('');
    setUpiSavedNotice(false);
    const clean = upiInput.trim();

    if (!clean) {
      setUpiError(
        isHi
          ? 'कृपया अपनी मान्य UPI ID दर्ज करें (जैसे name@okaxis)।'
          : 'Please enter a valid UPI ID (e.g. name@okaxis or 9876543210@ybl).'
      );
      return;
    }

    if (!isValidHelperUpiId(clean)) {
      setUpiError(
        isHi
          ? 'UPI ID का प्रारूप सही नहीं है। उदाहरण: name@okaxis, 9876543210@ybl'
          : 'Invalid UPI ID format. Use letters, numbers, ., _, - before @ and bank handle after @ (e.g. name@okaxis).'
      );
      return;
    }

    setUpiSaving(true);
    try {
      const res = await saveHelperUpiId(me.id, currentUser?.id, clean);
      if (!res.success) {
        setUpiError(res.error || 'Could not save UPI ID');
        return;
      }

      if (currentUser) {
        const updatedUser = { ...currentUser, upi_id: res.upi_id };
        saveSession(updatedUser);
        setCurrentUser(updatedUser);
      }
      setUpiSavedNotice(true);
      showToast(isHi ? 'UPI ID सफलतापूर्वक सहेजी गई!' : 'Personal UPI ID saved successfully!', 'success');
    } catch (err) {
      console.error('Save helper UPI failed:', err);
      setUpiError('Could not save UPI ID. Please try again.');
    } finally {
      setUpiSaving(false);
    }
  };

  const handleAcceptAlert = async () => {
    if (acceptingOfferRef.current) return;
    if (sikkaBalance < 1) {
      showToast(
        isHi
          ? 'आपके पास पर्याप्त लीड टोकन नहीं हैं।'
          : 'Insufficient lead tokens. Online top-ups open soon.',
        'error'
      );
      setShowRechargeModal(true);
      setShowIncomingAlert(false);
      return;
    }

    acceptingOfferRef.current = true;
    try {
      const bookingId = incomingOffer?.bookingId || `b_live_${Date.now()}`;
      const srv = incomingOffer?.serviceCategory || me.service;
      const fee = incomingOffer?.totalAmount || me.pricePerVisit || 200;
      const platformFee = getPlatformFee(fee);
      const area = incomingOffer?.customerArea || me.area;
      const addr = incomingOffer?.address || `Customer location in ${area}`;
      const resolvedUpi = currentUser?.upi_id || me.upi_id || undefined;

      // 1. First claim booking atomically in Supabase (RPC deducts 1 token atomically when present)
      const acceptRes = await handleHelperAccept(bookingId, { ...me, upi_id: resolvedUpi });
      if (!acceptRes.success) {
        showToast(acceptRes.message || 'Booking is no longer available.', 'error');
        setShowIncomingAlert(false);
        setIncomingOffer(null);
        return;
      }

      // 2. Refresh / deduct token ledger for legacy/local parity
      const updatedLedger = await getTokenLedgerSummary(me.id, currentUser?.id);
      setSikkaBalance(updatedLedger.balance);
      setShowIncomingAlert(false);

      const newBooking: Booking = {
        id: bookingId,
        bookingCode: `MM-${Math.floor(100000 + Math.random() * 900000)}`,
        workerName: me.name,
        workerId: me.id,
        workerPhone: me.phone,
        workerUpiId: resolvedUpi,
        service: (srv in SERVICE_LABELS ? srv : me.service) as ServiceId,
        customerName: incomingOffer?.customerName || 'Customer',
        customerPhone: incomingOffer?.customerPhone || '',
        date: getLocalDateString(),
        time: 'Immediate Dispatch',
        status: 'accepted',
        paymentStatus: 'paid_cash_cod',
        fee: platformFee,
        platform_fee: platformFee,
        amount: fee,
        totalAmount: fee + platformFee,
        area: area,
        address: addr,
        startJobOtp: '4821',
        endJobOtp: '9134',
        assigned_helper_id: me.id,
        current_offer_helper_id: null,
        offer_expires_at: null,
      };
      addBooking(newBooking);
      setIncomingOffer(null);
    } catch (err) {
      console.error('Accept alert error:', err);
      showToast('Failed to accept booking. Please try again.', 'error');
    } finally {
      acceptingOfferRef.current = false;
    }
  };

  const handleDeclineAlert = async () => {
    setShowIncomingAlert(false);
    if (!incomingOffer) return;

    await handleHelperDeclineOrTimeout(incomingOffer.bookingId, me.id, {
      serviceCategory: incomingOffer.serviceCategory,
      customerArea: incomingOffer.customerArea,
      existingRejectedIds: [me.id],
      localWorkers: workers,
      currentAttemptCount: incomingOffer.attemptCount,
    });

    setIncomingOffer(null);
  };

  const handleVerifyStartOtp = (booking: Booking) => {
    const entered = startOtpInputs[booking.id] || '';
    const targetOtp = booking.startJobOtp || '4821';

    if (entered === targetOtp) {
      updateBooking({
        ...booking,
        status: 'in_progress',
        startedAt: new Date().toISOString(),
      });
      setOtpErrors((prev) => ({ ...prev, [booking.id]: '' }));
      setSuccessNotices((prev) => ({
        ...prev,
        [booking.id]: isHi ? 'काम शुरू हुआ! ग्राहक के परिसर में काम करें।' : 'Job started! You can now proceed with the service.',
      }));
    } else {
      setOtpErrors((prev) => ({
        ...prev,
        [booking.id]: isHi ? 'गलत Start OTP! ग्राहक से 4-अंकों का सही कोड लें।' : 'Invalid Start OTP. Please ask customer for the 4-digit code.',
      }));
    }
  };

  const handleVerifyEndOtp = (booking: Booking) => {
    const entered = endOtpInputs[booking.id] || '';
    const targetOtp = booking.endJobOtp || '9134';

    if (entered === targetOtp) {
      updateBooking({
        ...booking,
        status: 'completed',
        completedAt: new Date().toISOString(),
      });
      setOtpErrors((prev) => ({ ...prev, [booking.id]: '' }));
      setSuccessNotices((prev) => ({
        ...prev,
        [booking.id]: isHi
          ? `काम संपन्न! ग्राहक से ₹${booking.totalAmount || 200} सीधे नकद या अपने QR पर लें।`
          : `Job Completed! Collect ₹${booking.totalAmount || 200} directly from customer in cash or personal UPI.`,
      }));
    } else {
      setOtpErrors((prev) => ({
        ...prev,
        [booking.id]: isHi ? 'गलत End OTP! काम की जांच के बाद ग्राहक से कोड लें।' : 'Invalid End OTP. Ask customer to verify completed work.',
      }));
    }
  };

  const hasCompletedJobs = completedJobs > 0 || Number(me.jobs ?? 0) > 0;
  const ratingStatValue = hasCompletedJobs ? Number(me.rating ?? 5.0).toFixed(1) : 'New';
  const totalJobsCount = Math.max(completedJobs, Number(me.jobs ?? 0));

  return (
    <div className="mx-auto max-w-4xl px-3 sm:px-6 py-5 sm:py-8 space-y-5 animate-fade-in w-full max-w-full overflow-x-hidden">
      {/* COMPACT HELPER SUMMARY & STATS HEADER */}
      <div className="card overflow-hidden bg-white border border-slate-200/80 shadow-sm">
        <div className="h-2 bg-gradient-to-r from-brand-600 to-emerald-600" />
        <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className={`grid h-12 w-12 sm:h-14 sm:w-14 shrink-0 place-items-center rounded-2xl ${me.avatarColor || 'bg-emerald-600'} text-white text-lg font-bold shadow-sm`}
            >
              {(me.name || 'S').charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h1 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 truncate">
                  {me.name || 'Service Partner'}
                </h1>
                {me.verified ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                    <BadgeCheck className="h-3 w-3" />
                    Aadhaar Verified
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                    KYC {me.kyc?.status === 'pending' ? 'Pending' : 'Required'}
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-slate-500 truncate mt-0.5">
                {SERVICE_LABELS[me.service] || me.service || 'Household Service'} • {me.area || 'Raghav Nagar'}, {me.city || 'Deoria'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
            <span
              className={`badge inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold ${
                me.online ? 'bg-success-100 text-success-700' : 'bg-slate-100 text-slate-600'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${me.online ? 'bg-success-500 animate-pulse' : 'bg-slate-400'}`}
              />
              {me.online ? (isHi ? 'ऑनलाइन' : 'Online') : isHi ? 'ऑफलाइन' : 'Offline'}
            </span>
            <button
              type="button"
              onClick={() => setView('profile')}
              className="btn-ghost py-1.5 px-3 text-xs font-bold border border-slate-200 rounded-xl cursor-pointer"
            >
              {isHi ? 'प्रोफ़ाइल' : 'Edit Profile'}
            </button>
          </div>
        </div>

        {/* STATS ROW */}
        <div className="grid grid-cols-3 border-t border-slate-100 divide-x divide-slate-100 bg-slate-50/50">
          {[
            {
              icon: Star,
              label: isHi ? 'रेटिंग' : 'Rating',
              value: ratingStatValue,
              color: hasCompletedJobs ? 'text-amber-500' : 'text-sky-600',
            },
            {
              icon: TrendingUp,
              label: isHi ? 'कुल काम' : 'Total Jobs',
              value: totalJobsCount,
              color: 'text-brand-600',
            },
            {
              icon: BadgeCheck,
              label: isHi ? 'सफल काम' : 'Completed',
              value: completedJobs,
              color: 'text-success-600',
            },
          ].map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.label} className="py-3 px-2 text-center">
                <div className="flex items-center justify-center gap-1">
                  <Icon className={`h-3.5 w-3.5 ${s.color}`} />
                  <span className="font-display text-base sm:text-lg font-extrabold text-slate-900">
                    {s.value}
                  </span>
                </div>
                <div className="text-[11px] font-semibold text-slate-500">{s.label}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* CLEAN 3-TAB NAVIGATION */}
      <div
        role="tablist"
        aria-label="Helper Dashboard Sections"
        className="grid grid-cols-3 gap-1.5 rounded-2xl bg-slate-200/70 p-1.5 border border-slate-200"
      >
        {[
          {
            id: 'jobs' as const,
            label: isHi ? 'काम' : 'Jobs',
            icon: Briefcase,
            badge: activeBookings.length > 0 ? activeBookings.length : undefined,
          },
          {
            id: 'wallet' as const,
            label: isHi ? 'टोकन व UPI' : 'Tokens & UPI',
            icon: Wallet,
            badge: `${sikkaBalance}`,
          },
          {
            id: 'kyc' as const,
            label: isHi ? 'KYC व प्रोफ़ाइल' : 'KYC & Profile',
            icon: ShieldCheck,
            badge: !me.verified ? '!' : undefined,
          },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center justify-center gap-1.5 rounded-xl px-2 sm:px-4 py-2.5 text-xs sm:text-sm font-bold transition-all cursor-pointer min-w-0 ${
                isActive
                  ? 'bg-white text-brand-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-black leading-none shrink-0 ${
                    isActive
                      ? 'bg-brand-100 text-brand-800'
                      : tab.id === 'kyc' && !me.verified
                      ? 'bg-amber-200 text-amber-900'
                      : 'bg-slate-300/70 text-slate-700'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 2: TOKENS & UPI */}
      {activeTab === 'wallet' && (
        <div className="space-y-5 animate-fade-in">
          {/* PARTNER PASS STATUS CARD (0% COMMISSION MODEL) */}
          <div className="rounded-3xl border-2 border-emerald-300 bg-gradient-to-r from-emerald-50 via-teal-50/70 to-white p-5 sm:p-6 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 text-white px-3 py-0.5 text-[10px] font-black uppercase tracking-wider shadow-2xs">
                  <BadgeCheck className="h-3.5 w-3.5" />
                  <span>Partner Pass Status</span>
                </div>
                <h2 className="font-display text-lg sm:text-xl font-black text-slate-950">
                  0% Commission • {SIGNUP_FREE_LEADS} Free Acceptance Credits on Signup
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-2xl">
                  1 Credit = 1 Accepted Customer Job (100% direct cash/UPI kept by you). After your free quota, choose a Weekly or Monthly Partner Pass (₹499/mo).
                </p>
              </div>
              <div className="shrink-0 flex items-center gap-2 self-start sm:self-center">
                <button
                  type="button"
                  onClick={() => setView('partner-pass')}
                  className="btn-primary py-2 px-3.5 text-xs font-extrabold rounded-xl cursor-pointer whitespace-nowrap"
                >
                  View Weekly &amp; Monthly Passes
                </button>
              </div>
            </div>
          </div>

          {/* SIKKA LEAD WALLET CARD */}
          <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-brand-950 to-slate-900 text-white p-6 sm:p-8 shadow-xl relative overflow-hidden">
            <div className="absolute top-0 right-0 h-48 w-48 bg-amber-400/10 rounded-full blur-3xl pointer-events-none" />

            <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div>
                <div className="flex items-center gap-2 text-xs font-bold text-amber-300 uppercase tracking-wider">
                  <Sparkles className="h-4 w-4" />
                  {isHi ? 'मदद मित्र स्वीकृति क्रेडिट वॉलेट' : 'Job Acceptance Credits'}
                </div>
                <div className="mt-2 flex items-baseline gap-3">
                  <span className="font-display text-4xl sm:text-5xl font-black text-amber-400">
                    {sikkaBalance}
                  </span>
                  <span className="text-slate-300 text-base font-semibold">
                    {isHi ? 'क्रेडिट शेष' : 'Acceptance Credits'}
                  </span>
                </div>
                <p className="mt-2 text-xs text-slate-300 max-w-md leading-relaxed">
                  {isHi
                    ? `0% कमीशन। 1 क्रेडिट = 1 स्वीकृत ग्राहक काम। साइनअप पर ${SIGNUP_FREE_LEADS} मुफ़्त क्रेडिट मिलते हैं।`
                    : `0% commission. 1 Credit = 1 Accepted Customer Job. New verified helpers receive ${SIGNUP_FREE_LEADS} free acceptance credits on signup.`}
                </p>

                {/* Visual Token Fuel Gauge */}
                <div className="mt-3.5 max-w-xs">
                  <div className="flex items-center justify-between text-[11px] font-bold text-amber-300 mb-1">
                    <span>{isHi ? 'क्रेडिट क्षमता' : 'Credit Balance'}</span>
                    <span>{sikkaBalance} / {Math.max(5, sikkaBalance)}</span>
                  </div>
                  <div className="w-full bg-white/15 rounded-full h-2 overflow-hidden">
                    <div
                      className="bg-amber-400 h-full rounded-full transition-all duration-500"
                      style={{ width: `${Math.min(100, (sikkaBalance / Math.max(5, sikkaBalance)) * 100)}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-col items-stretch sm:items-end gap-2">
                <button
                  onClick={() => setView('partner-pass')}
                  className="btn bg-amber-400 hover:bg-amber-300 text-slate-950 font-black py-3 px-5 rounded-xl shadow-lg flex items-center justify-center gap-2 active:scale-95 transition-transform cursor-pointer"
                >
                  <PlusCircle className="h-4 w-4" />
                  <span>{isHi ? 'पार्टनर पास प्लान देखें' : 'Partner Pass Plans'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowRechargeModal(true)}
                  className="text-[11px] font-semibold text-amber-200 hover:text-white underline underline-offset-2 cursor-pointer"
                >
                  Credit rules &amp; gateway status
                </button>
              </div>
            </div>
          </div>

          {/* TODAY'S SHIFT SUMMARY RIBBON */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-soft">
            <div className="flex items-center gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600 font-bold">
                <TrendingUp className="h-5 w-5" />
              </div>
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                  {isHi ? 'आपका कार्य रिकॉर्ड' : 'Your Real Job Earnings'}
                </span>
                <p className="font-extrabold text-slate-900 text-sm sm:text-base">
                  {completedJobs} {isHi ? 'काम संपन्न' : 'Jobs Completed'} • ₹{completedDirectEarnings.toLocaleString('en-IN')} {isHi ? 'सीधे नकद/UPI' : 'Direct Cash/UPI Earned'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 self-start sm:self-auto">
              <span className="badge bg-emerald-100 text-emerald-800 font-bold border border-emerald-200 text-xs">
                {isHi ? '0% कमीशन • ₹10 प्रति स्वीकार्य काम' : '0% Commission • ₹10 per accepted job'}
              </span>
            </div>
          </div>

          {/* PERSONAL UPI ID SETTINGS CARD */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <div className="grid h-9 w-9 place-items-center rounded-xl bg-brand-50 text-brand-700">
                  <Landmark className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-display text-sm sm:text-base font-extrabold text-slate-900">
                    {isHi ? 'सीधे ग्राहक भुगतान के लिए व्यक्तिगत UPI ID' : 'Personal UPI ID for Direct Customer Payouts'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {isHi
                      ? 'ग्राहक के साथ केवल तभी साझा किया जाता है जब आप काम स्वीकार करते हैं।'
                      : 'Kept private and revealed to customers only after you accept a booking.'}
                  </p>
                </div>
              </div>
              {currentUser?.upi_id && (
                <span className="badge bg-emerald-100 text-emerald-800 font-bold text-[10px] self-start sm:self-center">
                  Saved: {currentUser.upi_id}
                </span>
              )}
            </div>

            <form onSubmit={handleSaveHelperUpi} className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={upiInput}
                onChange={(e) => {
                  setUpiInput(e.target.value.replace(/\s+/g, ''));
                  setUpiError('');
                  setUpiSavedNotice(false);
                }}
                placeholder="e.g. yourname@okaxis or 9876543210@ybl"
                className="input flex-1 text-xs sm:text-sm font-mono"
                aria-label="Helper Personal UPI ID"
              />
              <button
                type="submit"
                disabled={upiSaving}
                className="btn-primary px-5 py-2.5 text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                {upiSaving ? 'Saving...' : isHi ? 'UPI ID सहेजें' : 'Save UPI ID'}
              </button>
            </form>

            {upiError && (
              <p className="mt-2 text-xs font-semibold text-rose-600 flex items-center gap-1.5">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{upiError}</span>
              </p>
            )}
            {upiSavedNotice && !upiError && (
              <p className="mt-2 text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {isHi
                    ? 'UPI ID सहेज ली गई है। काम स्वीकार करने के बाद ग्राहक इस पर भुगतान कर सकते हैं।'
                    : 'UPI ID saved. Customers will see it only after you accept their booking.'}
                </span>
              </p>
            )}
          </div>
        </div>
      )}

      {/* TAB 1: JOBS */}
      {activeTab === 'jobs' && (
        <div className="space-y-5 animate-fade-in">
          {/* ONLINE/OFFLINE TOGGLE */}
          <div className={`card p-6 sm:p-7 text-center transition-all ${animating ? 'scale-[0.99]' : ''}`}>
            <p className="text-sm font-semibold text-slate-500">
              {isHi ? 'अपनी उपलब्धता स्थिति अपडेट करें' : 'Update your availability status'}
            </p>
            <h2 className="mt-1 font-display text-2xl font-extrabold text-slate-900">
              {me.online
                ? isHi
                  ? 'आप ऑनलाइन हैं'
                  : 'You are Online'
                : isHi
                ? 'आप ऑफलाइन हैं'
                : 'You are Offline'}
            </h2>
            <p className="mt-1 text-sm text-slate-500 max-w-sm mx-auto">
              {me.online
                ? isHi
                  ? 'आपके इलाके के ग्राहक अब आपको सीधे बुक कर सकते हैं।'
                  : 'Customers in your area can now book you directly.'
                : isHi
                ? 'आप अभी सर्च परिणामों में छिपे हुए हैं।'
                : 'You are currently hidden from customer search results.'}
            </p>

            <button
              onClick={handleToggle}
              className={`group relative mx-auto mt-5 flex h-32 w-32 items-center justify-center rounded-full transition-all duration-300 ${
                me.online
                  ? 'bg-gradient-to-br from-success-500 to-success-700 shadow-[0_8px_30px_-8px_rgba(16,185,129,0.6)]'
                  : 'bg-gradient-to-br from-error-500 to-error-700 shadow-[0_8px_30px_-8px_rgba(239,68,68,0.6)]'
              }`}
            >
              {me.online && <span className="absolute inset-0 rounded-full animate-pulse-ring" />}
              <Power className="h-12 w-12 text-white transition-transform group-hover:scale-110" />
            </button>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
              <span className={`font-display text-sm font-bold ${me.online ? 'text-error-600' : 'text-success-700'}`}>
                {me.online
                  ? isHi
                    ? '🔴 ऑफलाइन हों'
                    : '🔴 Tap to Go Offline'
                  : isHi
                  ? '🟢 ऑनलाइन हों / काम पाएं'
                  : '🟢 Tap to Go Online'}
              </span>
            </div>
          </div>

          {/* ACTIVE JOBS IN PROGRESS (OTP WORKFLOW) */}
          {activeBookings.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Radio className="h-5 w-5 text-rose-500 animate-pulse" />
              <h2 className="font-display text-lg font-black text-slate-900">
                {isHi ? 'चालू काम' : 'Active Job in Progress'}
              </h2>
            </div>
            <span className="badge bg-rose-100 text-rose-700 font-bold text-xs">
              {isHi ? 'कार्यवाही आवश्यक' : 'Action Required'}
            </span>
          </div>

          {activeBookings.map((b) => (
            <div
              key={b.id}
              className="rounded-2xl border-2 border-brand-500 bg-white p-5 shadow-lg space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-100 pb-3 gap-2">
                <div>
                  <span className="badge bg-brand-50 text-brand-700 font-mono text-xs font-bold">
                    {b.bookingCode || 'MM-JOB'}
                  </span>
                  <h3 className="font-display font-extrabold text-slate-900 text-lg mt-1">
                    {SERVICE_LABELS[b.service]}
                  </h3>
                  <div className="text-xs text-slate-700 flex items-start gap-1.5 mt-1.5 bg-emerald-50 border border-emerald-200/60 p-2.5 rounded-xl">
                    <MapPin className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-500 block">Full Service Address:</span>
                      <strong className="text-slate-900 font-extrabold text-xs sm:text-sm">
                        {b.address || `Deoria, ${b.area}${b.landmark ? ` — ${b.landmark}` : ''}`}
                      </strong>
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-2xl font-black text-emerald-600">₹{b.totalAmount || 250}</p>
                  <p className="text-[10px] text-slate-400 font-medium">
                    {isHi ? '100% नकद आपको मिलेगा' : '100% direct cash to you'}
                  </p>
                </div>
              </div>

              {/* Customer Contact (Revealed After Accept) */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between bg-slate-50 border border-slate-200/80 p-3.5 rounded-xl gap-3">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Customer Name & Phone:</span>
                  <p className="text-sm font-extrabold text-slate-900">{b.customerName || 'Valued Customer'}</p>
                  <p className="text-xs text-slate-600 font-mono font-bold flex items-center gap-1 mt-0.5">
                    <Phone className="h-3 w-3 text-brand-600" />
                    <span>{b.customerPhone || '9837124589'}</span>
                  </p>
                </div>
                <a
                  href={`tel:${b.customerPhone || '9837124589'}`}
                  className="btn bg-brand-600 hover:bg-brand-500 text-white py-2 px-4 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition-all cursor-pointer"
                >
                  <Phone className="h-3.5 w-3.5" />
                  <span>{isHi ? 'ग्राहक को कॉल करें' : 'Call Customer'} ({b.customerPhone || '9837124589'})</span>
                </a>
              </div>

              {/* Step 1: Start OTP Input */}
              {b.status === 'accepted' && (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-3">
                  <div className="flex items-center gap-2 text-amber-900 font-bold text-xs">
                    <Lock className="h-4 w-4 text-amber-600" />
                    <span>
                      {isHi
                        ? 'चरण 1: ग्राहक के घर पहुँचने पर 4-अंकों का स्टार्ट OTP दर्ज करें'
                        : 'Step 1: Arrive at customer premise & enter 4-digit Start OTP'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      maxLength={4}
                      placeholder="e.g. 4821"
                      value={startOtpInputs[b.id] || ''}
                      onChange={(e) => setStartOtpInputs({ ...startOtpInputs, [b.id]: e.target.value })}
                      className="input-field max-w-[130px] text-center font-mono font-bold text-xl py-2 tracking-widest bg-white"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setActiveKeypad((prev) =>
                          prev?.id === b.id && prev?.type === 'start' ? null : { id: b.id, type: 'start' }
                        )
                      }
                      className="btn-ghost py-2 px-3 text-xs font-bold text-amber-900 bg-amber-100 hover:bg-amber-200 border-amber-300"
                    >
                      {activeKeypad?.id === b.id && activeKeypad?.type === 'start'
                        ? isHi ? 'पैड छुपाएं' : 'Hide Keypad'
                        : isHi ? '📱 बड़ा टच पैड' : '📱 Big Touch Pad'}
                    </button>
                    <button
                      onClick={() => handleVerifyStartOtp(b)}
                      className="btn-primary py-2 px-5 text-xs font-bold shadow-soft"
                    >
                      {isHi ? 'सत्यापित करें व काम शुरू करें' : 'Verify & Start Job'}
                    </button>
                  </div>

                  {/* On-Screen Tactile 0-9 Keypad for field technicians */}
                  {activeKeypad?.id === b.id && activeKeypad?.type === 'start' && (
                    <div className="p-3 bg-white rounded-2xl border border-amber-300 shadow-soft max-w-[240px] animate-scale-in">
                      <div className="grid grid-cols-3 gap-1.5">
                        {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'].map((k) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => {
                              if (k === 'C') setStartOtpInputs((p) => ({ ...p, [b.id]: '' }));
                              else if (k === '⌫') handleKeypadBackspace(b.id, 'start');
                              else handleKeypadPress(b.id, 'start', k);
                            }}
                            className={`h-11 rounded-xl font-mono text-base font-extrabold shadow-xs active:scale-90 transition-all ${
                              k === 'C'
                                ? 'bg-rose-100 text-rose-700'
                                : k === '⌫'
                                ? 'bg-slate-200 text-slate-700'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-900'
                            }`}
                          >
                            {k}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {otpErrors[b.id] && (
                    <p className="text-xs font-bold text-rose-600">{otpErrors[b.id]}</p>
                  )}
                  <p className="text-[11px] text-amber-800">
                    {isHi
                      ? '* ग्राहक के ऐप में स्टार्ट OTP प्रदर्शित है। ग्राहक से पूछकर दर्ज करें।'
                      : '* Start OTP is displayed on customer screen. Ask customer upon arrival.'}
                  </p>
                </div>
              )}

              {/* Step 2: In-Progress & End OTP Input */}
              {b.status === 'in_progress' && (
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-3">
                  <div className="flex items-center gap-2 text-emerald-950 font-bold text-xs">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    <span>
                      {isHi
                        ? 'चरण 2: काम पूरा करने के बाद ग्राहक से एंड OTP लें व फोटो खींचें'
                        : 'Step 2: Complete work, take photo & enter End OTP to collect payment'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="btn-secondary py-2 px-3 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                      <Camera className="h-3.5 w-3.5 text-slate-600" />
                      <span>{isHi ? 'काम का फोटो लें' : 'Take After Photo'}</span>
                      <input type="file" accept="image/*" capture="environment" className="hidden" />
                    </label>
                    <input
                      type="text"
                      maxLength={4}
                      placeholder={isHi ? 'एंड OTP (9134)' : 'End OTP (9134)'}
                      value={endOtpInputs[b.id] || ''}
                      onChange={(e) => setEndOtpInputs({ ...endOtpInputs, [b.id]: e.target.value })}
                      className="input-field max-w-[130px] text-center font-mono font-bold text-xl py-2 tracking-widest bg-white"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setActiveKeypad((prev) =>
                          prev?.id === b.id && prev?.type === 'end' ? null : { id: b.id, type: 'end' }
                        )
                      }
                      className="btn-ghost py-2 px-3 text-xs font-bold text-emerald-900 bg-emerald-100 hover:bg-emerald-200 border-emerald-300"
                    >
                      {activeKeypad?.id === b.id && activeKeypad?.type === 'end'
                        ? isHi ? 'पैड छुपाएं' : 'Hide Keypad'
                        : isHi ? '📱 बड़ा टच पैड' : '📱 Big Touch Pad'}
                    </button>
                    <button
                      onClick={() => handleVerifyEndOtp(b)}
                      className="btn bg-emerald-600 hover:bg-emerald-500 text-white py-2 px-5 text-xs font-bold rounded-xl shadow-md"
                    >
                      {isHi ? 'काम संपन्न करें व पैसे लें' : 'Complete Job & Collect Cash'}
                    </button>
                  </div>

                  {/* On-Screen Tactile 0-9 Keypad for End OTP */}
                  {activeKeypad?.id === b.id && activeKeypad?.type === 'end' && (
                    <div className="p-3 bg-white rounded-2xl border border-emerald-300 shadow-soft max-w-[240px] animate-scale-in">
                      <div className="grid grid-cols-3 gap-1.5">
                        {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'].map((k) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => {
                              if (k === 'C') setEndOtpInputs((p) => ({ ...p, [b.id]: '' }));
                              else if (k === '⌫') handleKeypadBackspace(b.id, 'end');
                              else handleKeypadPress(b.id, 'end', k);
                            }}
                            className={`h-11 rounded-xl font-mono text-base font-extrabold shadow-xs active:scale-90 transition-all ${
                              k === 'C'
                                ? 'bg-rose-100 text-rose-700'
                                : k === '⌫'
                                ? 'bg-slate-200 text-slate-700'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-900'
                            }`}
                          >
                            {k}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {otpErrors[b.id] && (
                    <p className="text-xs font-bold text-rose-600">{otpErrors[b.id]}</p>
                  )}
                  {successNotices[b.id] && (
                    <p className="text-xs font-bold text-emerald-800">{successNotices[b.id]}</p>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

          {/* RECENT BOOKINGS */}
          <div className="card p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">
                {isHi ? 'हालिया बुकिंग्स का इतिहास' : 'Recent Bookings History'}
              </h3>
              <button onClick={() => setView('bookings')} className="text-xs font-bold text-brand-600 inline-flex items-center gap-1">
                {isHi ? 'सभी देखें' : 'View all'} <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-3 space-y-2">
              {myBookings.length === 0 ? (
                <p className="text-sm text-slate-500 py-4 text-center">
                  {isHi ? 'अभी तक कोई बुकिंग नहीं।' : 'No bookings yet. Go online to receive Deoria job alerts.'}
                </p>
              ) : (
                myBookings.slice(0, 4).map((b) => (
                  <div key={b.id} className="flex items-center justify-between rounded-xl border border-slate-100 p-3">
                    <div>
                      <div className="text-sm font-semibold text-slate-800">{SERVICE_LABELS[b.service] || b.service || 'Service'}</div>
                      <div className="text-xs text-slate-500">{b.date} • {b.time} • {b.area}</div>
                    </div>
                    <div className="text-right">
                      <span className={`badge ${b.status === 'completed' ? 'bg-success-100 text-success-700' : b.status === 'cancelled' ? 'bg-slate-100 text-slate-500' : 'bg-brand-50 text-brand-700'}`}>
                        {b.status}
                      </span>
                      <p className="text-xs font-bold text-slate-800 mt-0.5">₹{b.totalAmount || 200}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: KYC & PROFILE */}
      {activeTab === 'kyc' && (
        <div className="space-y-5 animate-fade-in">
          {/* HELPER PROFILE CARD */}
          <div className="card p-5 border border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Helper Profile Summary
              </span>
              <h3 className="font-display text-base font-extrabold text-slate-900">
                {me.name || 'Service Partner'} • {SERVICE_LABELS[me.service] || me.service || 'Service'}
              </h3>
              <p className="text-xs text-slate-500">
                {me.area || 'Raghav Nagar'}, Deoria • {me.phone || 'Phone not added'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setView('profile')}
              className="btn-primary py-2.5 px-4 text-xs font-bold whitespace-nowrap cursor-pointer self-start sm:self-center"
            >
              {isHi ? 'प्रोफ़ाइल व UPI संपादित करें' : 'Edit Helper Profile & UPI'}
            </button>
          </div>

          {/* OFFICIAL MANUAL AADHAAR VERIFICATION CARD */}
          <AadhaarVerificationCard
            userId={currentUser?.id || me.id}
            helperName={currentUser?.fullName || me.name}
            helperPhone={currentUser?.phone || me.phone || ''}
            language={language}
          />

          {/* PARTNER IDENTITY & PRICING SUMMARY */}
          <div className="rounded-2xl border-2 border-emerald-300 bg-emerald-50/60 p-5 shadow-sm">
            <div className="flex items-center justify-between gap-2 border-b border-emerald-200/80 pb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-emerald-700" />
                <h3 className="font-display text-sm font-black uppercase tracking-wider text-emerald-950">
                  {isHi ? 'पार्टनर पहचान व कमीशन स्थिति' : 'Deoria Partner Identity & Plan Status'}
                </h3>
              </div>
              <span
                className={`badge font-bold text-[10px] tracking-wide ${
                  me.verified ? 'bg-emerald-600 text-white' : 'bg-amber-100 text-amber-800'
                }`}
              >
                {me.verified ? (isHi ? 'आधार सत्यापित' : 'AADHAAR VERIFIED') : (isHi ? 'केवाईसी लंबित' : 'KYC PENDING')}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="rounded-xl bg-white p-3 border border-emerald-200">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {isHi ? 'सेवा शहर व क्षेत्र' : 'Service Hub'}
                </span>
                <p className="mt-1 font-bold text-slate-900 flex items-center gap-1.5 truncate">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                  <span>{me.area || 'Raghav Nagar'}, Deoria</span>
                </p>
                <p className="text-[10px] text-emerald-700 font-medium mt-0.5">
                  {isHi ? 'स्थानीय देवरिया सेवा साथी' : 'Deoria Local Partner Network'}
                </p>
              </div>

              <div className="rounded-xl bg-white p-3 border border-emerald-200">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {isHi ? 'आधार सत्यापन' : 'Masked Aadhaar KYC'}
                </span>
                <p className="mt-1 font-mono font-bold text-slate-900 flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  {me.kyc?.aadhaarLastFour ? `•••• •••• ${me.kyc.aadhaarLastFour}` : 'Upload above'}
                </p>
                <p className="text-[10px] text-emerald-700 font-medium mt-0.5">
                  {isHi ? 'सहमति-आधारित KYC जांच' : 'Consent-based KYC check'}
                </p>
              </div>

              <div className="rounded-xl bg-white p-3 border border-emerald-200">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {isHi ? 'पूर्ण कार्य रिकॉर्ड' : 'Completed Jobs'}
                </span>
                <p className="mt-1 font-bold text-slate-900 flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  {completedJobs} {isHi ? 'काम पूर्ण' : 'Jobs Completed'}
                </p>
                <p className="text-[10px] text-emerald-700 font-medium mt-0.5">
                  {isHi ? 'वास्तविक बुकिंग से गणना' : 'Tracked from live bookings'}
                </p>
              </div>

              <div className="rounded-xl bg-white p-3 border border-emerald-200">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {isHi ? 'पार्टनर प्लान' : 'Partner Pricing'}
                </span>
                <p className="mt-1 font-bold text-emerald-700 flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  0% Commission
                </p>
                <p className="text-[10px] text-emerald-700 font-medium mt-0.5">
                  ₹{LEAD_TOKEN_COST_INR}/accepted job • {SIGNUP_FREE_LEADS} free leads on signup
                </p>
              </div>
            </div>
          </div>

          {/* PARTNER HELP DESK */}
          <SupportContactCard
            title={isHi ? 'देवरिया पार्टनर सहायता केंद्र' : 'Deoria Partner Support & KYC Help'}
            subtitle={
              isHi
                ? 'KYC सत्यापन, बुकिंग अलर्ट या सीधे भुगतान से जुड़ी सहायता के लिए WhatsApp पर संपर्क करें।'
                : 'Need help with KYC verification, job alerts, or direct payouts in Deoria?'
            }
            whatsappMessage="Namaste MadadMitra Deoria Support, I am a service partner and need help with my account."
          />
        </div>
      )}

      {/* RECHARGE SIKKA MODAL */}
      {showRechargeModal && (
        <Modal
          open={showRechargeModal}
          onClose={() => setShowRechargeModal(false)}
          title={isHi ? 'सिक्के खरीदें' : 'Buy Lead Tokens (Sikka Packs)'}
        >
          <div className="py-2 space-y-4">
            <p className="text-xs text-slate-600 leading-relaxed">
              {isHi
                ? `0% कमीशन। प्रति स्वीकार्य काम ₹${LEAD_TOKEN_COST_INR}। हर नए साथी को साइनअप पर ${SIGNUP_FREE_LEADS} मुफ़्त लीड मिलती हैं।`
                : `0% commission. ₹${LEAD_TOKEN_COST_INR} per accepted job. Every new partner receives ${SIGNUP_FREE_LEADS} free leads on signup.`}
            </p>

            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 space-y-1.5">
              <p className="font-extrabold">
                {IS_PAYMENT_GATEWAY_LIVE
                  ? 'Verified Partner Pass & Credit Checkout'
                  : 'Online Payment Gateway Activation in Progress'}
              </p>
              <p className="leading-relaxed text-amber-900">
                {IS_PAYMENT_GATEWAY_LIVE
                  ? 'Select a Partner Pass or acceptance credit pack to complete payment.'
                  : `To keep balances accurate, online Partner Pass activation is paused while Cashfree gateway activation completes. New helpers receive ${SIGNUP_FREE_LEADS} Free Acceptance Credits on signup (1 Credit = 1 Accepted Job, refunded automatically if a customer cancels).`}
              </p>
            </div>

            <div className="space-y-2.5">
              {[
                {
                  sikke: 10,
                  price: 100,
                  label: isHi ? '10 सिक्के पैक' : '10 Lead Tokens',
                  sub: isHi ? '₹10 प्रति स्वीकार्य काम' : '10 accepted jobs (₹10/job)',
                },
              ].map((pack) => (
                <div
                  key={pack.sikke}
                  className="flex items-center justify-between p-4 rounded-2xl border border-slate-200 bg-slate-50/70 opacity-85"
                >
                  <div>
                    <h4 className="font-display font-extrabold text-slate-900 text-base">
                      {pack.label}
                    </h4>
                    <p className="text-xs text-slate-500">{pack.sub}</p>
                  </div>
                  <button
                    type="button"
                    disabled={!IS_PAYMENT_GATEWAY_LIVE}
                    className="btn bg-slate-200 text-slate-600 font-bold py-2 px-4 text-xs rounded-xl cursor-not-allowed"
                  >
                    ₹{pack.price} • Portal Activation
                  </button>
                </div>
              ))}
            </div>
          </div>
        </Modal>
      )}

      {/* AUDIO JOB ALERT MODAL (2-Minute Accept Window & Realtime Job Alert) */}
      {showIncomingAlert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in">
          <AudioJobAlert
            areaName={incomingOffer?.customerArea || me.area}
            serviceTitleHi={
              SERVICE_LABELS[(incomingOffer?.serviceCategory as ServiceId) || me.service] ||
              incomingOffer?.serviceCategory ||
              'सहायक सेवा'
            }
            serviceTitleEn={incomingOffer?.serviceCategory || me.service}
            estimatedFee={incomingOffer?.totalAmount || me.pricePerVisit + 50}
            distanceKm={incomingOffer?.distanceKm || 1.2}
            offerExpiresAt={incomingOffer?.offerExpiresAt}
            attemptCount={incomingOffer?.attemptCount || 1}
            customerName={incomingOffer?.customerName}
            onAccept={handleAcceptAlert}
            onDecline={handleDeclineAlert}
            onTimeout={handleDeclineAlert}
          />
        </div>
      )}
    </div>
  );
}
