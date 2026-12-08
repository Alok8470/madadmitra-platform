import { useState, useEffect, useRef, useCallback } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  CheckCircle2,
  IndianRupee,
  Users,
  CalendarCheck,
  AlertTriangle,
  ArrowRight,
  Search,
  BadgeCheck,
  FileCheck,
  Phone,
  Clock,
  MapPin,
  PlusCircle,
  Edit,
  Tag,
  Sliders,
  X,
  RefreshCw,
  Trash2,
  MessageCircle,
  Volume2,
  VolumeX,
  Radio,
  UserCheck,
  Download,
  TrendingUp,
  Gift,
  CreditCard,
  Calendar,
  Copy,
  Ban,
  Unlock,
  PowerOff,
  Coins,
  Bell,
  Eye,
  EyeOff,
  FlaskConical,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SERVICE_LABELS, SERVICES, DEORIA_CUSTOMER_AREAS } from '../data/mockData';
import { DEORIA_AREA_COORDINATES } from '../services/dispatchService';
import { getPlatformFee } from '../services/pricingService';
import {
  LEAD_TOKEN_COST_INR,
  getHelperTokenLedgerForAdmin,
  adjustHelperTokensAsAdmin,
  type TokenLedgerSummary,
} from '../services/tokenLedgerService';
import {
  getPlatformCatalogConfig,
  savePlatformCatalogConfig,
  type ServiceLaunchStatus,
} from '../services/catalogConfigService';
import {
  fetchPromoCodesForAdmin,
  savePromoCodeAsAdmin,
  togglePromoCodeActiveAsAdmin,
  DEFAULT_SEED_PROMO_CODES,
  type PromoCodeRecord,
  type PromoDiscountType,
} from '../services/promoCodeService';
import { fetchReworkRequestsForAdmin } from '../services/reworkService';
import { mapDbBookingRowToBooking } from '../services/bookingService';
import { getLocalDateString, toTitleCase, normalizeUniqueAreas, maskPhoneNumber } from '../utils/formatters';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { ensureValidUuid, deleteHelperFromSupabase } from '../services/helperService';
import { saveSession, getStoredSession } from '../services/authService';
import type { Booking, Worker, BookingStatus, ServiceId, UserProfile } from '../types';
import AdminVerificationPanel from './AdminVerificationPanel';
import {
  AdminWaitlistDemandView,
  AdminPromoPaymentsView,
  AdminDisputesAndCustomersView,
  deduplicateWaitlistLeads,
  type RawWaitlistLead,
} from './AdminOpsViews';
import Modal from './Modal';
import AdminLoginPage from './AdminLoginPage';

// Available localities in Deoria for area assignment (clean Title Case)
const DEORIA_LOCALITIES = Object.keys(DEORIA_AREA_COORDINATES)
  .filter((k) => k !== 'deoria')
  .map((k) => toTitleCase(k));

// Core 15 Deoria localities shown in the Dispatch Coverage Matrix (clean Title Case)
const COVERAGE_MATRIX_LOCALITIES = DEORIA_CUSTOMER_AREAS.map((area) => toTitleCase(area));

function isAllDeoriaAreaLabel(areaStr: string): boolean {
  const lower = areaStr.trim().toLowerCase();
  if (!lower) return false;
  return (
    lower === 'deoria' ||
    lower === 'all deoria' ||
    lower === 'all areas' ||
    lower.includes('all areas') ||
    lower.includes('all deoria') ||
    lower === 'deoria (all)'
  );
}

function doesHelperCoverLocality(w: Worker, locality: string): boolean {
  const targetLower = locality.trim().toLowerCase();
  const pri = (w.primary_area || w.area || '').trim().toLowerCase();
  const srvAreas = (w.serviceable_areas || []).map((a) => String(a || '').trim().toLowerCase());

  if (isAllDeoriaAreaLabel(pri) || srvAreas.some(isAllDeoriaAreaLabel)) {
    return true;
  }

  if (targetLower === 'other deoria area') {
    return (
      pri === 'other deoria area' ||
      srvAreas.includes('other deoria area') ||
      isAllDeoriaAreaLabel(pri)
    );
  }

  return (
    (pri.length > 0 && (pri.includes(targetLower) || (pri.length >= 4 && targetLower.includes(pri)))) ||
    srvAreas.some(
      (a) => a.length > 0 && (a.includes(targetLower) || (a.length >= 4 && targetLower.includes(a)))
    )
  );
}

// Initial Promo Banners config editable by Admin (promo badges resolved from public.promo_codes)
interface PromoBanner {
  id: string;
  label: string;
  title: string;
  subtitle: string;
  cta: string;
  promo_code_id?: string | null;
  active: boolean;
  bg: string;
}

interface PromoCodeDraft {
  id?: string;
  code: string;
  discount_type: PromoDiscountType;
  discount_value: string;
  max_total_uses: string;
  per_account_limit: string;
  starts_at: string;
  expires_at: string;
  is_active: boolean;
}

const INITIAL_PROMO_BANNERS: PromoBanner[] = [
  {
    id: 'b1',
    label: 'LAUNCH OFFER',
    title: 'First Booking Free Platform Fee',
    subtitle: 'First booking platform fee waiver on Deoria services',
    cta: 'Apply Launch Offer',
    promo_code_id: DEFAULT_SEED_PROMO_CODES[0].id,
    active: true,
    bg: 'from-violet-600 via-purple-600 to-indigo-700',
  },
  {
    id: 'b2',
    label: 'LIVE IN DEORIA',
    title: 'House Maid & Cleaning from ₹119',
    subtitle: 'Daily sweeping, mopping, utensil wash & kitchen clean • Pay helper after work',
    cta: 'Book Maid Now',
    active: true,
    bg: 'from-emerald-600 via-teal-600 to-cyan-700',
  },
  {
    id: 'b3',
    label: 'PRIORITY',
    title: 'Priority Maid Dispatch',
    subtitle: 'House Maid & Cleaning (+₹30 priority fee) across Deoria • Other categories launching soon',
    cta: 'Request Now',
    active: true,
    bg: 'from-amber-500 via-orange-500 to-rose-500',
  },
  {
    id: 'b4',
    label: 'FAIR PAY PROMISE',
    title: 'Your helper keeps 100% of the service charge',
    subtitle: 'Your booking fee starts at ₹29 while the full service charge goes directly to your helper — 0% commission.',
    cta: 'Explore Services',
    active: true,
    bg: 'from-brand-700 via-brand-600 to-sky-700',
  },
];

function playManualQueueChime() {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, startOffset: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.14, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    playTone(880, 0, 0.22);
    playTone(1174.66, 0.16, 0.3);
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 700);
  } catch {
    // Browser autoplay policy or unavailable AudioContext — ignore gracefully
  }
}

function formatWaitingDuration(createdAt?: string, nowMs = Date.now()): string {
  if (!createdAt) return '00:00';
  const startedMs = new Date(createdAt).getTime();
  if (Number.isNaN(startedMs)) return '00:00';
  const totalSeconds = Math.max(0, Math.floor((nowMs - startedMs) / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getWaitingElapsedSeconds(createdAt?: string, nowMs = Date.now()): number {
  if (!createdAt) return 0;
  const startedMs = new Date(createdAt).getTime();
  if (Number.isNaN(startedMs)) return 0;
  return Math.max(0, Math.floor((nowMs - startedMs) / 1000));
}

function normalizeWhatsAppDigits(phone?: string): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  if (digits.length >= 12 && digits.startsWith('91')) return digits.slice(0, 12);
  return digits.length >= 10 ? `91${digits.slice(-10)}` : null;
}

function buildWhatsAppAlertUrl(
  booking: Booking,
  serviceLabel: string,
  preferredHelper?: Worker
): string {
  const customerDigits = normalizeWhatsAppDigits(booking.customerPhone);
  const targetDigits = customerDigits || '917905418332';
  const bookingRef = booking.bookingCode || booking.id;
  const lines = [
    `🚨 *MadadMitra Manual Dispatch Alert*`,
    `Booking: ${bookingRef}`,
    `Service: ${serviceLabel}`,
    `Area: ${booking.area || 'Deoria'}${booking.landmark ? ` (${booking.landmark})` : ''}`,
    `Customer: ${booking.customerName || 'Resident'}${booking.customerPhone ? ` (${booking.customerPhone})` : ''}`,
    `Attempts Made: ${booking.attempt_count || 3}`,
    preferredHelper
      ? `Preferred Helper: ${preferredHelper.name} (${preferredHelper.primary_area || preferredHelper.area || 'Deoria'})`
      : null,
    customerDigits
      ? `Namaste! Our Deoria dispatch desk is assigning a verified ${serviceLabel} specialist for your booking right now.`
      : `Urgent manual dispatch needed from MadadMitra Ops.`,
  ].filter(Boolean);

  return `https://wa.me/${targetDigits}?text=${encodeURIComponent(lines.join('\n'))}`;
}

interface AdminTokenTopupEntry {
  delta: number;
  created_at: string;
}

function isBookingPromoWaived(b: Booking): boolean {
  const rawFee = b.platform_fee ?? b.fee;
  return (
    b.paymentStatus === 'promo_waived' ||
    b.paymentStatus === 'zero_fee_promo' ||
    Number(rawFee ?? 0) === 0 ||
    Boolean(b.notes && b.notes.toUpperCase().includes('MADADDO'))
  );
}

function resolveBookingStandardFee(b: Booking): number {
  const isMonthly =
    b.time?.toUpperCase().includes('MONTHLY') ||
    b.notes?.toLowerCase().includes('monthly');
  return getPlatformFee(
    b.amount ?? b.totalAmount ?? 250,
    Boolean(b.isUrgentSOS),
    Boolean(isMonthly)
  );
}

function resolveBookingDateYmd(b: Booking): string {
  if (b.createdAt) {
    const dt = new Date(b.createdAt);
    if (!Number.isNaN(dt.getTime())) {
      return getLocalDateString(dt);
    }
  }
  if (b.date && /^\d{4}-\d{2}-\d{2}$/.test(b.date.trim())) {
    return b.date.trim();
  }
  return getLocalDateString();
}

function formatCompactDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins < 60) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hrs}h ${remMins}m`;
}

function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const str = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function AdminDashboard() {
  const {
    workers,
    bookings,
    setView,
    toggleWorkerOnline,
    catalogMode,
    setCatalogMode,
    currentUser,
    setCurrentUser,
    showToast,
    updateBooking,
    updateWorker,
    removeWorker,
    addWorker,
    refreshHelpers,
  } = useApp();

  const [refreshingHelpers, setRefreshingHelpers] = useState<boolean>(false);

  const handleRefreshHelpers = async () => {
    setRefreshingHelpers(true);
    try {
      await refreshHelpers();
    } finally {
      setRefreshingHelpers(false);
    }
  };

  // Authentication & Route Security State
  const [authChecking, setAuthChecking] = useState<boolean>(true);
  const [isAuthorized, setIsAuthorized] = useState<boolean>(false);

  // Tabs state (5 grouped categories)
  const [activeTab, setActiveTab] = useState<
    | 'manual_queue'
    | 'overview'
    | 'bookings'
    | 'workers'
    | 'aadhaar'
    | 'customers'
    | 'promos_payments'
    | 'services_banners'
    | 'waitlist'
    | 'rework'
  >('overview');

  // Action Badge Counters (Pending KYC, Open Re-work, New Waitlist Leads)
  const [pendingKycCount, setPendingKycCount] = useState<number>(0);
  const [openReworkCount, setOpenReworkCount] = useState<number>(0);
  const [newWaitlistCount, setNewWaitlistCount] = useState<number>(0);

  // Helper Ops Moderation & Credit Ledger Modal State
  const [suspendingWorkerId, setSuspendingWorkerId] = useState<string | null>(null);
  const [suspendTargetWorker, setSuspendTargetWorker] = useState<Worker | null>(null);
  const [suspendReasonInput, setSuspendReasonInput] = useState<string>('');
  const [confirmDeleteAcknowledged, setConfirmDeleteAcknowledged] = useState<boolean>(false);
  const [forcingOfflineId, setForcingOfflineId] = useState<string | null>(null);
  const [excludeTestInMetrics, setExcludeTestInMetrics] = useState<boolean>(true);
  const [revealedPhoneMap, setRevealedPhoneMap] = useState<Record<string, boolean>>({});
  const [ledgerModalWorker, setLedgerModalWorker] = useState<Worker | null>(null);
  const [ledgerModalSummary, setLedgerModalSummary] = useState<TokenLedgerSummary | null>(null);
  const [ledgerModalLoading, setLedgerModalLoading] = useState<boolean>(false);
  const [creditAdjustDelta, setCreditAdjustDelta] = useState<string>('5');
  const [creditAdjustReason, setCreditAdjustReason] = useState<string>('');
  const [savingCreditAdjust, setSavingCreditAdjust] = useState<boolean>(false);

  // Manual Assignment & Real-Time Command Center State
  const [selectedHelpers, setSelectedHelpers] = useState<Record<string, string>>({});
  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [assignmentSuccessMsg, setAssignmentSuccessMsg] = useState<string>('');
  const [assignModalBooking, setAssignModalBooking] = useState<Booking | null>(null);
  const [assignModalHelperId, setAssignModalHelperId] = useState<string>('');
  const [assignModalNote, setAssignModalNote] = useState<string>('');
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [syncingBookings, setSyncingBookings] = useState<boolean>(false);
  const [tokenTopupEntries, setTokenTopupEntries] = useState<AdminTokenTopupEntry[]>([]);
  const [showAllMatrixAreas, setShowAllMatrixAreas] = useState<boolean>(false);
  const [bookingDateFrom, setBookingDateFrom] = useState<string>('');
  const [bookingDateTo, setBookingDateTo] = useState<string>('');
  const [realtimeStatus, setRealtimeStatus] = useState<'live' | 'reconnecting'>('reconnecting');
  const [realtimeReconnectKey, setRealtimeReconnectKey] = useState<number>(0);
  const soundEnabledRef = useRef<boolean>(true);
  const seenManualIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    if (!isAuthorized) return;
    const timer = window.setInterval(() => {
      setNowTick(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isAuthorized]);

  const syncAdminBookings = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) return;
    setSyncingBookings(true);
    try {
      const [bookingsRes, topupRes] = await Promise.all([
        supabase
          .from('bookings')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(200),
        supabase
          .from('token_ledger')
          .select('delta, created_at')
          .eq('reason', 'verified_topup')
          .limit(500),
      ]);

      if (bookingsRes.error) {
        console.warn('Admin bookings sync warning:', bookingsRes.error.message);
      } else if (Array.isArray(bookingsRes.data)) {
        bookingsRes.data.forEach((row) => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const mapped = mapDbBookingRowToBooking(row as Record<string, any>);
          if (mapped.status === 'manual_needed') {
            seenManualIdsRef.current.add(mapped.id);
          }
          updateBooking(mapped);
        });
      }

      if (!topupRes.error && Array.isArray(topupRes.data)) {
        setTokenTopupEntries(
          topupRes.data.map((r: Record<string, unknown>) => ({
            delta: Number(r.delta) || 0,
            created_at: String(r.created_at || ''),
          }))
        );
      }
    } catch (err) {
      console.warn('Admin bookings sync error:', err);
    } finally {
      setSyncingBookings(false);
    }
  }, [updateBooking]);

  useEffect(() => {
    if (!isAuthorized || !isSupabaseConfigured || !supabase) {
      setRealtimeStatus('reconnecting');
      return;
    }

    setRealtimeStatus('reconnecting');
    syncAdminBookings();

    const channel = supabase
      .channel('admin-manual-queue-bookings')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bookings' },
        (payload) => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const rawRow = (payload.new || null) as Record<string, any> | null;
          if (!rawRow || !rawRow.id) return;

          const mapped = mapDbBookingRowToBooking(rawRow);
          updateBooking(mapped);

          if (mapped.status === 'manual_needed') {
            const alreadySeen = seenManualIdsRef.current.has(mapped.id);
            if (!alreadySeen) {
              seenManualIdsRef.current.add(mapped.id);
              if (soundEnabledRef.current) {
                playManualQueueChime();
              }
              const srvName = SERVICE_LABELS[mapped.service] || mapped.service;
              showToast(
                `Manual Queue Alert: ${srvName} in ${mapped.area || 'Deoria'} needs immediate helper dispatch!`,
                'error',
                7000
              );
            }
          } else {
            seenManualIdsRef.current.delete(mapped.id);
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setRealtimeStatus('live');
        } else {
          setRealtimeStatus('reconnecting');
        }
      });

    return () => {
      if (supabase) {
        supabase.removeChannel(channel);
      }
    };
  }, [isAuthorized, realtimeReconnectKey, syncAdminBookings, updateBooking, showToast]);

  useEffect(() => {
    if (!isAuthorized || !isSupabaseConfigured || !supabase || realtimeStatus === 'live') {
      return;
    }
    const retryTimer = window.setTimeout(() => {
      setRealtimeReconnectKey((prev) => prev + 1);
    }, 6000);
    return () => window.clearTimeout(retryTimer);
  }, [isAuthorized, realtimeStatus]);

  // Delete Helper state
  const [deletingWorker, setDeletingWorker] = useState<Worker | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [deleteErrorMsg, setDeleteErrorMsg] = useState<string>('');

  // Bookings list filter & search
  const [bookingFilter, setBookingFilter] = useState<'all' | BookingStatus>('all');
  const [bookingSearch, setBookingSearch] = useState<string>('');

  // Helper manager search & modal states
  const [workerSearch, setWorkerSearch] = useState<string>('');
  const [workerFilterCategory, setWorkerFilterCategory] = useState<string>('all');
  const [editingWorker, setEditingWorker] = useState<Worker | null>(null);
  const [showAddWorkerModal, setShowAddWorkerModal] = useState<boolean>(false);

  // New Helper Form State
  const [newHelper, setNewHelper] = useState({
    name: '',
    phone: '',
    service: 'cook',
    primary_area: 'Raghav Nagar',
    serviceable_areas: ['Raghav Nagar', 'Civil Lines'],
    pricePerVisit: 200,
    experienceYears: 4,
    verified: false,
    online: true,
  });

  // Services Launch Status (Live / Coming Soon / Hidden) & Audited Pricing State
  const [initialCatalogCfg] = useState(() => getPlatformCatalogConfig());
  const [serviceStatuses, setServiceStatuses] = useState<Record<string, ServiceLaunchStatus>>(
    initialCatalogCfg.statuses
  );
  const [savedServicePricing, setSavedServicePricing] = useState<Record<string, number>>(
    initialCatalogCfg.prices
  );
  const [draftServicePricing, setDraftServicePricing] = useState<Record<string, number>>(
    initialCatalogCfg.prices
  );
  const [savingPriceId, setSavingPriceId] = useState<string | null>(null);
  const [savingStatusId, setSavingStatusId] = useState<string | null>(null);

  const handleChangeServiceStatus = async (
    serviceId: string,
    serviceTitle: string,
    nextStatus: ServiceLaunchStatus
  ) => {
    const prevStatus = serviceStatuses[serviceId] || 'coming_soon';
    if (prevStatus === nextStatus) return;

    const updatedStatuses = { ...serviceStatuses, [serviceId]: nextStatus };
    setServiceStatuses(updatedStatuses);
    setSavingStatusId(serviceId);
    savePlatformCatalogConfig({ statuses: updatedStatuses, prices: savedServicePricing });

    try {
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase.from('admin_audit_logs').insert([
          {
            admin_id: currentUser?.id || null,
            admin_email: currentUser?.email || null,
            action: 'service_status_updated',
            previous_value: prevStatus,
            new_value: nextStatus,
            details: {
              service_id: serviceId,
              service_title: serviceTitle,
            },
          },
        ]);
        if (error) {
          console.warn('admin_audit_logs service_status_updated warning:', error.message);
        }
      }
      showToast(
        `${serviceTitle} set to ${nextStatus === 'live' ? 'Live' : nextStatus === 'coming_soon' ? 'Coming Soon' : 'Hidden'} & logged.`,
        'success'
      );
    } finally {
      setSavingStatusId(null);
    }
  };

  const handleSaveServicePrice = async (serviceId: string, serviceTitle: string) => {
    const prevPrice = Number(savedServicePricing[serviceId] ?? 200);
    const nextPrice = Math.round(Number(draftServicePricing[serviceId] ?? prevPrice));

    if (!Number.isFinite(nextPrice) || nextPrice < 49) {
      showToast('Enter a valid base price of at least ₹49 before saving.', 'error');
      return;
    }

    setSavingPriceId(serviceId);
    const updatedPrices = { ...savedServicePricing, [serviceId]: nextPrice };
    setSavedServicePricing(updatedPrices);
    setDraftServicePricing((prev) => ({ ...prev, [serviceId]: nextPrice }));
    savePlatformCatalogConfig({ statuses: serviceStatuses, prices: updatedPrices });

    try {
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase.from('admin_audit_logs').insert([
          {
            admin_id: currentUser?.id || null,
            admin_email: currentUser?.email || null,
            action: 'service_price_updated',
            previous_value: String(prevPrice),
            new_value: String(nextPrice),
            details: {
              service_id: serviceId,
              service_title: serviceTitle,
              previous_price: prevPrice,
              new_price: nextPrice,
            },
          },
        ]);
        if (error) {
          console.warn('admin_audit_logs service_price_updated warning:', error.message);
        }
      }
      showToast(
        `Saved ${serviceTitle} base price: ₹${prevPrice} → ₹${nextPrice} (audit logged).`,
        'success'
      );
    } finally {
      setSavingPriceId(null);
    }
  };

  // Promotional Carousel Banners & Database-Backed Promo Codes State (public.promo_codes)
  const [banners, setBanners] = useState<PromoBanner[]>(INITIAL_PROMO_BANNERS);
  const [editingBanner, setEditingBanner] = useState<PromoBanner | null>(null);
  const [promoCodes, setPromoCodes] = useState<PromoCodeRecord[]>(DEFAULT_SEED_PROMO_CODES);
  const [loadingPromoCodes, setLoadingPromoCodes] = useState<boolean>(false);
  const [editingPromoDraft, setEditingPromoDraft] = useState<PromoCodeDraft | null>(null);
  const [savingPromoCode, setSavingPromoCode] = useState<boolean>(false);
  const [togglingPromoId, setTogglingPromoId] = useState<string | null>(null);
  const [showDemoModeConfirm, setShowDemoModeConfirm] = useState<boolean>(false);
  const [togglingCatalogMode, setTogglingCatalogMode] = useState<boolean>(false);

  const loadPromoCodes = useCallback(async () => {
    setLoadingPromoCodes(true);
    try {
      const list = await fetchPromoCodesForAdmin();
      setPromoCodes(list);
      // Remap initial seeded banner link if the DB row has a real UUID for MADADDO
      const madaddoDb = list.find((p) => p.code.toUpperCase() === 'MADADDO');
      if (madaddoDb) {
        setBanners((prev) =>
          prev.map((b) =>
            b.promo_code_id === DEFAULT_SEED_PROMO_CODES[0].id
              ? { ...b, promo_code_id: madaddoDb.id }
              : b
          )
        );
      }
    } finally {
      setLoadingPromoCodes(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthorized) return;
    loadPromoCodes();
  }, [isAuthorized, loadPromoCodes]);

  const loadActionBadgeCounts = useCallback(async () => {
    // 1. Open Re-work count
    try {
      const reworkList = await fetchReworkRequestsForAdmin();
      setOpenReworkCount(
        reworkList.filter((r) => r.status === 'open' || r.status === 'in_progress').length
      );
    } catch {
      // ignore rework count error
    }

    // 2. Deduplicated New Waitlist Leads count
    try {
      let localLeads: RawWaitlistLead[] = [];
      try {
        const raw = localStorage.getItem('madadmitra_demand_logs');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) localLeads = parsed;
        }
      } catch {
        // ignore storage error
      }

      let combinedLeads: RawWaitlistLead[] = localLeads;
      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase
          .from('service_demand_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(500);
        if (!error && Array.isArray(data)) {
          const dbLeads = data as RawWaitlistLead[];
          const seenKeys = new Set(
            dbLeads.map(
              (l) =>
                `${l.phone || ''}_${l.area || ''}_${l.service_category || ''}_${l.created_at?.slice(0, 16) || ''}`
            )
          );
          combinedLeads = [
            ...dbLeads,
            ...localLeads.filter(
              (l) =>
                !seenKeys.has(
                  `${l.phone || ''}_${l.area || ''}_${l.service_category || ''}_${l.created_at?.slice(0, 16) || ''}`
                )
            ),
          ];
        }
      }
      const deduped = deduplicateWaitlistLeads(combinedLeads);
      setNewWaitlistCount(deduped.filter((l) => !l.notified && !l.is_test).length);
    } catch {
      // ignore waitlist count error
    }

    // 3. Pending KYC count
    if (isSupabaseConfigured && supabase) {
      try {
        const { data, error } = await supabase
          .from('helpers')
          .select('id, verification_status');
        if (!error && Array.isArray(data)) {
          setPendingKycCount(
            data.filter((r: { verification_status?: string }) => r.verification_status === 'pending').length
          );
          return;
        }
      } catch {
        // fallback below
      }
    }
    setPendingKycCount(workers.filter((w) => w.verification_status === 'pending').length);
  }, [workers]);

  useEffect(() => {
    if (!isAuthorized) return;
    loadActionBadgeCounts();
  }, [isAuthorized, loadActionBadgeCounts]);

  const resolvePromoForBanner = useCallback(
    (banner: PromoBanner): PromoCodeRecord | null => {
      if (!banner.promo_code_id) return null;
      return (
        promoCodes.find((p) => p.id === banner.promo_code_id) ||
        (banner.promo_code_id === DEFAULT_SEED_PROMO_CODES[0].id
          ? promoCodes.find((p) => p.code.toUpperCase() === 'MADADDO') || null
          : null)
      );
    },
    [promoCodes]
  );

  const toLocalDateTimeInput = (iso: string | null | undefined): string => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
      d.getHours()
    )}:${pad(d.getMinutes())}`;
  };

  const openNewPromoModal = () => {
    setEditingPromoDraft({
      code: '',
      discount_type: 'flat',
      discount_value: '29',
      max_total_uses: '250',
      per_account_limit: '1',
      starts_at: toLocalDateTimeInput(new Date().toISOString()),
      expires_at: '',
      is_active: true,
    });
  };

  const openEditPromoModal = (promo: PromoCodeRecord) => {
    setEditingPromoDraft({
      id: promo.id,
      code: promo.code,
      discount_type: promo.discount_type,
      discount_value: String(promo.discount_value),
      max_total_uses: promo.max_total_uses !== null ? String(promo.max_total_uses) : '',
      per_account_limit: String(promo.per_account_limit || 1),
      starts_at: toLocalDateTimeInput(promo.starts_at),
      expires_at: toLocalDateTimeInput(promo.expires_at),
      is_active: promo.is_active,
    });
  };

  const handleSavePromoCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPromoDraft) return;
    const normalizedCode = editingPromoDraft.code.trim().toUpperCase();
    if (!normalizedCode) {
      showToast('Enter a valid promo code.', 'error');
      return;
    }
    const discountValue = Number(editingPromoDraft.discount_value);
    const maxTotal =
      editingPromoDraft.max_total_uses.trim() === ''
        ? null
        : Math.max(1, Number(editingPromoDraft.max_total_uses) || 0);
    const perAccount = Math.max(1, Number(editingPromoDraft.per_account_limit) || 1);
    const startsIso = editingPromoDraft.starts_at
      ? new Date(editingPromoDraft.starts_at).toISOString()
      : new Date().toISOString();
    const expiresIso = editingPromoDraft.expires_at
      ? new Date(editingPromoDraft.expires_at).toISOString()
      : null;

    if (editingPromoDraft.discount_type !== 'full_waiver' && (!Number.isFinite(discountValue) || discountValue <= 0)) {
      showToast('Enter a positive discount value.', 'error');
      return;
    }

    setSavingPromoCode(true);
    try {
      const res = await savePromoCodeAsAdmin({
        id: editingPromoDraft.id,
        code: normalizedCode,
        discount_type: editingPromoDraft.discount_type,
        discount_value:
          editingPromoDraft.discount_type === 'full_waiver' ? 100 : Math.round(discountValue),
        max_total_uses: maxTotal,
        per_account_limit: perAccount,
        starts_at: startsIso,
        expires_at: expiresIso,
        is_active: editingPromoDraft.is_active,
        adminId: currentUser?.id,
        adminEmail: currentUser?.email,
      });

      if (!res.success || !res.record) {
        showToast(res.error || 'Could not save promo code.', 'error');
        return;
      }

      setPromoCodes((prev) => {
        const exists = prev.some((p) => p.id === res.record!.id);
        if (exists) {
          return prev.map((p) => (p.id === res.record!.id ? res.record! : p));
        }
        return [res.record!, ...prev];
      });
      setEditingPromoDraft(null);
      showToast(`Saved promo code ${res.record.code} in public.promo_codes.`, 'success');
    } finally {
      setSavingPromoCode(false);
    }
  };

  const handleTogglePromoActive = async (promo: PromoCodeRecord) => {
    setTogglingPromoId(promo.id);
    try {
      const res = await togglePromoCodeActiveAsAdmin({
        promo,
        adminId: currentUser?.id,
        adminEmail: currentUser?.email,
      });
      if (!res.success || !res.record) {
        showToast(res.error || 'Failed to update promo status.', 'error');
        return;
      }
      setPromoCodes((prev) => prev.map((p) => (p.id === promo.id ? res.record! : p)));
      showToast(
        `${res.record.code} marked ${res.record.is_active ? 'Active' : 'Paused'}.`,
        'success'
      );
    } finally {
      setTogglingPromoId(null);
    }
  };

  // ============================================================================
  // 1. ROUTE SECURITY & ADMIN ROLE VERIFICATION
  // ============================================================================
  useEffect(() => {
    let isMounted = true;

    async function verifyAdminAccess() {
      // 1. Check Supabase session & public.profiles table
      if (isSupabaseConfigured && supabase) {
        try {
          const { data: { user } } = await supabase.auth.getUser();

          if (!user) {
            if (isMounted) {
              setIsAuthorized(false);
              setAuthChecking(false);
              showToast('Admin access only: Please sign in with administrator credentials.', 'error');
              setView('admin-login');
              if (typeof window !== 'undefined') {
                window.history.pushState(null, '', '/admin-login');
              }
            }
            return;
          }

          const { data: profile } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', user.id)
            .maybeSingle();

          const isAdmin =
            profile?.role === 'admin' ||
            user.app_metadata?.role === 'admin';

          if (isAdmin) {
            const fullAdmin: UserProfile = {
              id: user.id,
              email: user.email,
              fullName: profile?.full_name || user.user_metadata?.full_name || 'System Admin',
              phone: profile?.phone || user.phone || '+91 99999 00000',
              role: 'admin',
              city: profile?.city || 'Deoria',
              area: profile?.area || '',
              avatarUrl: profile?.avatar_url || '',
              createdAt: profile?.created_at || user.created_at || new Date().toISOString(),
            };
            saveSession(fullAdmin);
            if (isMounted) {
              setCurrentUser(fullAdmin);
              setIsAuthorized(true);
              setAuthChecking(false);
            }
            return;
          } else {
            // Logged-in user is NOT an admin (e.g. normal customer or helper)
            if (isMounted) {
              setIsAuthorized(false);
              setAuthChecking(false);
              showToast('Admin access only: Administrator privileges required.', 'error');
              setView('admin-login');
              if (typeof window !== 'undefined') {
                window.history.pushState(null, '', '/admin-login');
              }
            }
            return;
          }
        } catch (err) {
          console.warn('Admin verification check:', err);
        }
      } else if (import.meta.env.DEV) {
        // Dev-only offline fallback when Supabase is NOT configured
        try {
          const stored = getStoredSession();
          if (stored && stored.role === 'admin') {
            if (isMounted) {
              setCurrentUser(stored);
              setIsAuthorized(true);
              setAuthChecking(false);
            }
            return;
          }
        } catch (e) {
          console.debug(e);
        }
      }

      // If unauthorized, redirect to /admin-login with error toast
      if (isMounted) {
        setIsAuthorized(false);
        setAuthChecking(false);
        showToast('Admin access only: Administrator privileges required.', 'error');
        setView('admin-login');
        if (typeof window !== 'undefined') {
          window.history.pushState(null, '', '/admin-login');
        }
      }
    }

    verifyAdminAccess();

    return () => {
      isMounted = false;
    };
  }, [currentUser?.id, currentUser?.role, setCurrentUser, setView, showToast]);

  if (authChecking) {
    return (
      <div className="min-h-[75vh] flex flex-col items-center justify-center p-6 space-y-4">
        <RefreshCw className="h-8 w-8 text-brand-600 animate-spin" />
        <p className="text-sm font-bold text-slate-700">
          Verifying Administrator Authorization...
        </p>
      </div>
    );
  }

  if (!isAuthorized) {
    return <AdminLoginPage />;
  }

  // ============================================================================
  // 2. PRIORITY "NEEDS MANUAL ASSIGNMENT" QUEUE, REVENUE & FUNNEL METRICS
  // ============================================================================
  const manualNeededBookings = bookings.filter((b) => b.status === 'manual_needed');
  const searchingBookings = bookings.filter((b) => b.status === 'searching_helper');
  const assignedBookings = bookings.filter(
    (b) => b.status === 'assigned' || b.status === 'accepted' || b.status === 'in_progress'
  );
  const completedBookings = bookings.filter((b) => b.status === 'completed');
  const cancelledBookings = bookings.filter((b) => b.status === 'cancelled');

  // Test traffic isolation (KPIs & funnels exclude is_test rows when toggle is active, while Admin lists always keep test rows visible)
  const testBookingsCount = bookings.filter((b) => Boolean(b.is_test)).length;
  const testWorkersCount = workers.filter((w) => Boolean(w.is_test)).length;
  const metricsBookings = excludeTestInMetrics ? bookings.filter((b) => !b.is_test) : bookings;
  const metricsWorkers = excludeTestInMetrics ? workers.filter((w) => !w.is_test) : workers;

  const metricsManualNeededBookings = metricsBookings.filter((b) => b.status === 'manual_needed');
  const metricsSearchingBookings = metricsBookings.filter((b) => b.status === 'searching_helper');
  const metricsAssignedBookings = metricsBookings.filter(
    (b) => b.status === 'assigned' || b.status === 'accepted' || b.status === 'in_progress'
  );
  const metricsCompletedBookings = metricsBookings.filter((b) => b.status === 'completed');

  const todayYmd = getLocalDateString();
  const weekAgoDate = new Date();
  weekAgoDate.setDate(weekAgoDate.getDate() - 6);
  const weekStartYmd = getLocalDateString(weekAgoDate);

  // Verified Booking Fees Collected (Today / This Week / All Time) + Fees Waived via MADADDO
  let verifiedBookingFeesToday = 0;
  let verifiedBookingFeesWeek = 0;
  let verifiedBookingFeesAllTime = 0;
  let promoWaivedToday = 0;
  let promoWaivedWeek = 0;
  let promoWaivedAllTime = 0;
  let promoWaivedCount = 0;

  metricsBookings.forEach((b) => {
    if (b.status === 'cancelled') return;
    const bDateYmd = resolveBookingDateYmd(b);
    const isToday = bDateYmd === todayYmd;
    const isThisWeek = bDateYmd >= weekStartYmd && bDateYmd <= todayYmd;

    if (isBookingPromoWaived(b)) {
      const waivedAmt = resolveBookingStandardFee(b);
      promoWaivedCount += 1;
      promoWaivedAllTime += waivedAmt;
      if (isThisWeek) promoWaivedWeek += waivedAmt;
      if (isToday) promoWaivedToday += waivedAmt;
    } else {
      const collectedAmt = Math.max(0, Number(b.platform_fee ?? b.fee ?? 0));
      verifiedBookingFeesAllTime += collectedAmt;
      if (isThisWeek) verifiedBookingFeesWeek += collectedAmt;
      if (isToday) verifiedBookingFeesToday += collectedAmt;
    }
  });

  // Helper Pass / Credit Revenue from verified_topup entries in public.token_ledger
  let helperCreditRevenueToday = 0;
  let helperCreditRevenueWeek = 0;
  let helperCreditRevenueAllTime = 0;
  let helperCreditsSoldAllTime = 0;
  tokenTopupEntries.forEach((entry) => {
    const units = Math.max(0, Number(entry.delta) || 0);
    const amountInr = units * LEAD_TOKEN_COST_INR;
    const dt = new Date(entry.created_at);
    const entryYmd = Number.isNaN(dt.getTime()) ? '' : getLocalDateString(dt);
    helperCreditsSoldAllTime += units;
    helperCreditRevenueAllTime += amountInr;
    if (entryYmd && entryYmd >= weekStartYmd && entryYmd <= todayYmd) {
      helperCreditRevenueWeek += amountInr;
    }
    if (entryYmd === todayYmd) {
      helperCreditRevenueToday += amountInr;
    }
  });

  // Launch Funnel Metrics: Placed -> Accepted -> Completed, Avg Time to Accept, Timeouts, Manual-Queue Rate
  const bookingsPlacedCount = metricsBookings.length;
  const acceptedOrBeyondBookings = metricsBookings.filter(
    (b) =>
      b.status === 'accepted' ||
      b.status === 'assigned' ||
      b.status === 'in_progress' ||
      b.status === 'completed'
  );
  const bookingsAcceptedCount = acceptedOrBeyondBookings.length;
  const bookingsCompletedCount = metricsCompletedBookings.length;

  const acceptDurationsMs = acceptedOrBeyondBookings
    .map((b) => {
      const createdMs = b.createdAt ? new Date(b.createdAt).getTime() : NaN;
      const acceptedRaw = b.acceptedAt || b.startedAt || b.updatedAt;
      const acceptedMs = acceptedRaw ? new Date(acceptedRaw).getTime() : NaN;
      if (Number.isNaN(createdMs) || Number.isNaN(acceptedMs) || acceptedMs <= createdMs) {
        return null;
      }
      return acceptedMs - createdMs;
    })
    .filter((v): v is number => v !== null);

  const avgAcceptTimeLabel =
    acceptDurationsMs.length > 0
      ? formatCompactDuration(
          acceptDurationsMs.reduce((sum, ms) => sum + ms, 0) / acceptDurationsMs.length
        )
      : '—';

  const helperTimeoutsCount = metricsBookings.reduce((sum, b) => {
    const rejectedCount = Array.isArray(b.rejected_helper_ids)
      ? b.rejected_helper_ids.length
      : 0;
    if (rejectedCount > 0) return sum + rejectedCount;
    if (b.status === 'manual_needed') return sum + Math.max(0, Number(b.attempt_count ?? 3));
    return sum + Math.max(0, Number(b.attempt_count ?? 1) - 1);
  }, 0);

  const manualQueueRateLabel =
    bookingsPlacedCount > 0
      ? `${((metricsManualNeededBookings.length / bookingsPlacedCount) * 100).toFixed(1)}%`
      : '0.0%';

  const verifiedHelpersCount = metricsWorkers.filter(
    (w) => w.verification_status === 'verified' && (w.verified === true || w.is_verified === true)
  ).length;
  const onlineHelpersCount = metricsWorkers.filter((w) => !w.is_suspended && (w.online || w.is_online)).length;
  const verifiedOnlineHelpersCount = metricsWorkers.filter(
    (w) =>
      w.verification_status === 'verified' &&
      (w.verified === true || w.is_verified === true) &&
      !w.is_suspended &&
      (w.online || w.is_online)
  ).length;

  const handleToggleRevealAdminPhone = async (recordKey: string, scope: string, entityId: string) => {
    const next = !revealedPhoneMap[recordKey];
    setRevealedPhoneMap((prev) => ({ ...prev, [recordKey]: next }));
    if (next && isSupabaseConfigured && supabase) {
      await supabase.from('admin_audit_logs').insert([
        {
          admin_id: currentUser?.id || null,
          admin_email: currentUser?.email || null,
          action: 'pii_revealed',
          new_value: scope,
          details: { scope, record_id: entityId, fields: ['phone'] },
        },
      ]);
    }
  };

  const handleToggleBookingIsTest = async (b: Booking) => {
    const nextIsTest = !b.is_test;
    updateBooking({ ...b, is_test: nextIsTest });
    if (isSupabaseConfigured && supabase && /^[0-9a-f-]{36}$/i.test(b.id)) {
      await supabase
        .from('bookings')
        .update({ is_test: nextIsTest, updated_at: new Date().toISOString() })
        .eq('id', b.id);
      await supabase.from('admin_audit_logs').insert([
        {
          admin_id: currentUser?.id || null,
          admin_email: currentUser?.email || null,
          action: 'booking_is_test_toggled',
          previous_value: String(Boolean(b.is_test)),
          new_value: String(nextIsTest),
          details: { booking_id: b.id, booking_code: b.bookingCode || b.id },
        },
      ]);
    }
    showToast(nextIsTest ? `Booking ${b.bookingCode || b.id} tagged is_test.` : `Booking ${b.bookingCode || b.id} marked Production.`, 'info');
  };

  const handleToggleHelperIsTest = async (w: Worker) => {
    const nextIsTest = !w.is_test;
    updateWorker({ ...w, is_test: nextIsTest });
    if (isSupabaseConfigured && supabase && /^[0-9a-f-]{36}$/i.test(w.id)) {
      await supabase
        .from('helpers')
        .update({ is_test: nextIsTest, updated_at: new Date().toISOString() })
        .eq('id', w.id);
      await supabase.from('admin_audit_logs').insert([
        {
          admin_id: currentUser?.id || null,
          admin_email: currentUser?.email || null,
          action: 'helper_is_test_toggled',
          previous_value: String(Boolean(w.is_test)),
          new_value: String(nextIsTest),
          details: { helper_id: w.id, helper_name: w.name },
        },
      ]);
    }
    showToast(nextIsTest ? `Helper ${w.name} tagged is_test.` : `Helper ${w.name} marked Production.`, 'info');
  };

  const logCatalogModeToggle = async (nextMode: 'all' | 'verified_only') => {
    const prevMode = catalogMode;
    setTogglingCatalogMode(true);
    try {
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase.from('admin_audit_logs').insert([
          {
            admin_id: currentUser?.id || null,
            admin_email: currentUser?.email || null,
            action: 'catalog_mode_toggle',
            previous_value: prevMode,
            new_value: nextMode,
            details: {
              warning_acknowledged: nextMode === 'all',
              source: 'AdminDashboard',
            },
          },
        ]);
        if (error) {
          console.warn('admin_audit_logs insert warning:', error.message);
        }
      }
    } catch (err) {
      console.warn('admin_audit_logs fallback:', err);
    } finally {
      setCatalogMode(nextMode);
      setTogglingCatalogMode(false);
      setShowDemoModeConfirm(false);
      showToast(
        nextMode === 'all'
          ? 'Demo Showcase enabled and logged to admin audit logs.'
          : 'Live Production (Verified Helpers Only) active and logged.',
        nextMode === 'all' ? 'info' : 'success'
      );
    }
  };

  // Handle Manual Helper Assignment (logged in public.admin_audit_logs)
  const handleAssignHelperManually = async (
    booking: Booking,
    explicitHelperId?: string,
    assignmentNote?: string
  ) => {
    const helperId = explicitHelperId || selectedHelpers[booking.id];
    if (!helperId) {
      showToast('Please select a verified helper first.', 'error');
      return;
    }

    const helper = workers.find((w) => w.id === helperId);
    if (!helper) {
      showToast('Selected helper record not found.', 'error');
      return;
    }

    const isVerifiedHelper =
      helper.verification_status === 'verified' &&
      (helper.verified === true || helper.is_verified === true);
    if (!isVerifiedHelper) {
      showToast('Only KYC-verified helpers can be assigned manually.', 'error');
      return;
    }

    setAssigningId(booking.id);

    try {
      // 1. Update Supabase public.bookings (valid schema columns)
      if (isSupabaseConfigured && supabase) {
        const { error: updateErr } = await supabase
          .from('bookings')
          .update({
            status: 'assigned',
            assigned_helper_id: helper.id,
            current_offer_helper_id: null,
            offer_expires_at: null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', booking.id);

        if (updateErr) {
          throw new Error(updateErr.message || 'Database update failed for booking assignment.');
        }

        // Log manual assignment to public.admin_audit_logs
        const { error: auditErr } = await supabase.from('admin_audit_logs').insert([
          {
            admin_id: currentUser?.id || null,
            admin_email: currentUser?.email || null,
            action: 'manual_booking_assigned',
            previous_value: booking.status,
            new_value: 'assigned',
            details: {
              booking_id: booking.id,
              booking_code: booking.bookingCode || booking.id,
              helper_id: helper.id,
              helper_name: helper.name,
              helper_phone: helper.phone || null,
              service: booking.service,
              area: booking.area,
              attempts_made: booking.attempt_count || 3,
              preferred_helper_id: booking.preferred_helper_id || null,
              note: assignmentNote?.trim() || null,
            },
          },
        ]);

        if (auditErr) {
          console.warn('admin_audit_logs manual assignment warning:', auditErr.message);
        }

        // Broadcast to customer and helper channels and clean up after send
        const channel = supabase.channel(`booking_updates:${booking.id}`);
        channel.subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            await channel.send({
              type: 'broadcast',
              event: 'booking_assigned',
              payload: {
                bookingId: booking.id,
                helperId: helper.id,
                helperName: helper.name,
                status: 'assigned',
              },
            });
            setTimeout(() => supabase?.removeChannel(channel), 500);
          }
        });
      }

      // 2. Update local state & clear seen manual ref
      seenManualIdsRef.current.delete(booking.id);
      const updated: Booking = {
        ...booking,
        status: 'assigned',
        assigned_helper_id: helper.id,
        workerId: helper.id,
        workerName: helper.name,
        workerPhone: helper.phone || booking.workerPhone,
        current_offer_helper_id: null,
        offer_expires_at: null,
      };
      updateBooking(updated);

      // 3. Dispatch window event
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('madadmitra:booking_assigned', {
            detail: { bookingId: booking.id, helper },
          })
        );
      }

      setAssignModalBooking(null);
      setAssignModalHelperId('');
      setAssignModalNote('');
      showToast(
        `${helper.name} assigned to ${booking.bookingCode || booking.id} & logged to audit trail.`,
        'success'
      );
      setAssignmentSuccessMsg(
        `✓ ${helper.name} successfully assigned to Booking #${booking.bookingCode || booking.id}! Customer notified & audit logged.`
      );
      setTimeout(() => setAssignmentSuccessMsg(''), 6000);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Could not update booking status. Please try again.';
      console.error('Manual assignment error:', err);
      showToast(`Assignment failed: ${message}`, 'error');
    } finally {
      setAssigningId(null);
    }
  };

  const openAssignModal = (booking: Booking) => {
    const eligible = getEligibleHelpersForBooking(booking);
    const currentChoice =
      selectedHelpers[booking.id] ||
      (booking.preferred_helper_id &&
      eligible.some((h) => h.id === booking.preferred_helper_id)
        ? booking.preferred_helper_id
        : eligible[0]?.id || '');
    setAssignModalHelperId(currentChoice);
    setAssignModalNote('');
    setAssignModalBooking(booking);
  };

  // Helper options for a booking: ONLY KYC-verified helpers, ranked by preference, online & Deoria area match
  const getEligibleHelpersForBooking = (b: Booking): Worker[] => {
    const srv = (b.service || '').toLowerCase();
    const bookingArea = (b.area || '').toLowerCase();

    const verifiedOnly = workers.filter(
      (w) => w.verification_status === 'verified' && (w.verified === true || w.is_verified === true)
    );

    // Prioritize verified helpers matching service category
    let matches = verifiedOnly.filter((w) => {
      const wSrv = (w.service_category || w.service || '').toLowerCase();
      return wSrv === srv || srv.includes(wSrv) || wSrv.includes(srv);
    });

    if (matches.length === 0) {
      matches = verifiedOnly;
    }

    return [...matches].sort((a, c) => {
      const aPref = b.preferred_helper_id && a.id === b.preferred_helper_id ? 1 : 0;
      const cPref = b.preferred_helper_id && c.id === b.preferred_helper_id ? 1 : 0;
      if (aPref !== cPref) return cPref - aPref;

      const aOnline = a.online || a.is_online ? 1 : 0;
      const cOnline = c.online || c.is_online ? 1 : 0;
      if (aOnline !== cOnline) return cOnline - aOnline;

      const aArea = (a.primary_area || a.area || '').toLowerCase().includes(bookingArea) ? 1 : 0;
      const cArea = (c.primary_area || c.area || '').toLowerCase().includes(bookingArea) ? 1 : 0;
      return cArea - aArea;
    });
  };

  const renderManualQueueCard = (b: Booking, isTopAlert = false) => {
    const eligibleHelpers = getEligibleHelpersForBooking(b);
    const selectedHelperId = selectedHelpers[b.id] || '';
    const serviceLabel = SERVICE_LABELS[b.service] || b.service;
    const preferredHelper = b.preferred_helper_id
      ? workers.find((w) => w.id === b.preferred_helper_id)
      : undefined;
    const waitingFormatted = formatWaitingDuration(b.createdAt, nowTick);
    const waitingSeconds = getWaitingElapsedSeconds(b.createdAt, nowTick);
    const isCriticalWait = waitingSeconds >= 120;
    const telHref = b.customerPhone ? `tel:${b.customerPhone.replace(/\s+/g, '')}` : null;
    const whatsappHref = buildWhatsAppAlertUrl(b, serviceLabel, preferredHelper);

    return (
      <div
        key={b.id}
        className={`rounded-2xl bg-white p-4 sm:p-5 shadow-xs space-y-4 ${
          isTopAlert ? 'border border-rose-200' : 'border-2 border-rose-300'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-2.5 flex-1 min-w-0">
            {/* Top Meta Row */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="badge bg-slate-900 text-white font-mono text-xs px-2.5 py-0.5 font-bold">
                {b.bookingCode || b.id}
              </span>
              <span className="badge bg-amber-100 text-amber-900 font-extrabold text-xs">
                {serviceLabel}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-black font-mono ${
                  isCriticalWait
                    ? 'bg-rose-600 text-white animate-pulse'
                    : 'bg-amber-500/15 text-amber-900 border border-amber-300'
                }`}
                title="Live Time Waiting since booking creation"
              >
                <Clock className="h-3 w-3" />
                <span>Waiting {waitingFormatted}</span>
              </span>
              <span className="badge bg-rose-100 text-rose-800 font-bold text-[11px]">
                Attempts Made: {b.attempt_count || 3}
              </span>
              <span className="text-xs font-black text-slate-900 ml-auto lg:ml-0">
                ₹{b.amount ?? b.totalAmount ?? 250} (COD)
              </span>
            </div>

            {/* Area, Customer, Preferred Helper Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs text-slate-700 pt-1">
              <div className="flex items-start gap-1.5 bg-slate-50 rounded-xl px-3 py-2 border border-slate-200/80">
                <MapPin className="h-3.5 w-3.5 text-rose-500 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-wide font-bold text-slate-400">
                    Deoria Area / Colony
                  </p>
                  <p className="font-bold text-slate-900 truncate">
                    {b.area || 'Deoria'}
                  </p>
                  {(b.landmark || b.address) && (
                    <p className="text-[11px] text-slate-500 truncate">
                      {b.landmark || b.address}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-start gap-1.5 bg-slate-50 rounded-xl px-3 py-2 border border-slate-200/80">
                <UserCheck className="h-3.5 w-3.5 text-brand-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-wide font-bold text-slate-400">
                    Preferred Helper
                  </p>
                  <p className="font-bold text-slate-900 truncate">
                    {preferredHelper
                      ? `${preferredHelper.name} (${preferredHelper.primary_area || preferredHelper.area || 'Deoria'})`
                      : b.preferred_helper_id
                      ? `Helper #${b.preferred_helper_id.slice(0, 8)}`
                      : 'None specified (Any Verified)'}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-1.5 bg-slate-50 rounded-xl px-3 py-2 border border-slate-200/80 sm:col-span-2 lg:col-span-1">
                <Phone className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-wide font-bold text-slate-400">
                    Customer Contact
                  </p>
                  <p className="font-bold text-slate-900 truncate">
                    {b.customerName || 'Deoria Resident'}
                  </p>
                  {b.customerPhone ? (
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="text-[11px] font-mono text-slate-600">
                        {revealedPhoneMap[`mq_${b.id}`] ? b.customerPhone : maskPhoneNumber(b.customerPhone)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleToggleRevealAdminPhone(`mq_${b.id}`, 'manual_queue', b.id)}
                        className="inline-flex items-center gap-0.5 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                      >
                        {revealedPhoneMap[`mq_${b.id}`] ? <EyeOff className="h-2.5 w-2.5" /> : <Eye className="h-2.5 w-2.5" />}
                        <span>{revealedPhoneMap[`mq_${b.id}`] ? 'Hide' : 'Reveal'}</span>
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px] font-mono text-slate-400">Phone not attached</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* One-Click Actions Row */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            {telHref ? (
              <a
                href={telHref}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 px-3 py-2 text-xs font-bold transition-colors"
              >
                <Phone className="h-3.5 w-3.5" />
                <span>Call Customer</span>
              </a>
            ) : (
              <button
                type="button"
                disabled
                title="Customer phone number not available on this record"
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 text-slate-400 border border-slate-200 px-3 py-2 text-xs font-bold cursor-not-allowed"
              >
                <Phone className="h-3.5 w-3.5" />
                <span>Call Customer (No Phone)</span>
              </button>
            )}

            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 px-3 py-2 text-xs font-bold transition-colors"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              <span>WhatsApp Alert</span>
            </a>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
            <select
              value={selectedHelperId}
              onChange={(e) =>
                setSelectedHelpers((prev) => ({
                  ...prev,
                  [b.id]: e.target.value,
                }))
              }
              aria-label={`Select verified helper for booking ${b.bookingCode || b.id}`}
              className="input text-xs font-semibold py-2 pl-3 pr-8 min-w-[230px] bg-slate-50 border-slate-300 rounded-xl"
            >
              <option value="">-- Choose Verified Helper ({eligibleHelpers.length}) --</option>
              {eligibleHelpers.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name} ({h.primary_area || h.area || 'Deoria'}) • {h.online || h.is_online ? 'Online' : 'Offline'}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => openAssignModal(b)}
              disabled={assigningId === b.id || eligibleHelpers.length === 0}
              className="btn bg-rose-600 hover:bg-rose-500 text-white py-2 px-4 text-xs font-bold rounded-xl shadow-soft disabled:opacity-40 flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              {assigningId === b.id ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  <span>Assigning...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Assign to Verified Helper</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    );
  };

  // Filter Bookings Tab (status + date range + search)
  const filteredBookings = bookings.filter((b) => {
    if (bookingFilter !== 'all' && b.status !== bookingFilter) return false;
    const bDateYmd = resolveBookingDateYmd(b);
    if (bookingDateFrom && bDateYmd < bookingDateFrom) return false;
    if (bookingDateTo && bDateYmd > bookingDateTo) return false;
    if (!bookingSearch.trim()) return true;
    const q = bookingSearch.toLowerCase();
    return (
      b.id.toLowerCase().includes(q) ||
      (b.bookingCode || '').toLowerCase().includes(q) ||
      (b.customerName || '').toLowerCase().includes(q) ||
      b.workerName.toLowerCase().includes(q) ||
      b.area.toLowerCase().includes(q) ||
      b.service.toLowerCase().includes(q)
    );
  });

  const handleExportBookingsCsv = () => {
    const headers = [
      'Booking ID',
      'Booking Code',
      'Date',
      'Created At',
      'Service',
      'Status',
      'Payment Status',
      'City',
      'Area',
      'Landmark',
      'Customer Name',
      'Customer Phone',
      'Assigned Helper',
      'Service Charge (INR)',
      'Booking Fee Collected (INR)',
      'Promo Waived via MADADDO (INR)',
      'Attempts Made',
    ];

    const rows = filteredBookings.map((b) => {
      const waived = isBookingPromoWaived(b);
      const feeCollected = waived ? 0 : Math.max(0, Number(b.platform_fee ?? b.fee ?? 0));
      const feeWaived = waived ? resolveBookingStandardFee(b) : 0;
      return [
        b.id,
        b.bookingCode || '',
        resolveBookingDateYmd(b),
        b.createdAt || '',
        SERVICE_LABELS[b.service] || b.service,
        b.status,
        b.paymentStatus || '',
        b.city || 'Deoria',
        toTitleCase(b.area, 'Deoria'),
        b.landmark || b.address || '',
        b.customerName || '',
        b.customerPhone || '',
        b.workerName || '',
        b.amount ?? b.totalAmount ?? 0,
        feeCollected,
        feeWaived,
        b.attempt_count ?? 1,
      ]
        .map(escapeCsvCell)
        .join(',');
    });

    const csvContent = [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `madadmitra-bookings-${getLocalDateString()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(`Exported ${filteredBookings.length} booking(s) to CSV.`, 'success');
  };

  // Filter Helpers Tab
  const filteredWorkers = workers.filter((w) => {
    if (workerFilterCategory !== 'all') {
      const srv = (w.service_category || w.service || '').toLowerCase();
      if (srv !== workerFilterCategory) return false;
    }
    if (!workerSearch.trim()) return true;
    const q = workerSearch.toLowerCase();
    return (
      w.name.toLowerCase().includes(q) ||
      (w.primary_area || w.area || '').toLowerCase().includes(q) ||
      (w.phone || '').includes(q) ||
      (w.service_category || w.service || '').toLowerCase().includes(q)
    );
  });

  // Save Add Helper Manually
  const handleCreateHelper = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHelper.name.trim() || !newHelper.phone.trim()) {
      alert('Please fill in helper name and phone number.');
      return;
    }

    const helperId = ensureValidUuid();
    const helperPayload = {
      id: helperId,
      full_name: newHelper.name.trim(),
      phone: newHelper.phone.trim(),
      service_category: newHelper.service,
      primary_area: newHelper.primary_area,
      serviceable_areas: newHelper.serviceable_areas,
      price_per_visit: Number(newHelper.pricePerVisit) || 200,
      experience_years: Number(newHelper.experienceYears) || 3,
      is_online: newHelper.online,
      is_verified: false,
      verification_status: 'unsubmitted' as const,
      rating: 5.0,
      jobs_count: 0,
      avatar_color: 'bg-brand-600',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    // Save directly to Supabase public.helpers table
    if (isSupabaseConfigured && supabase) {
      try {
        const { error: insErr } = await supabase.from('helpers').insert([helperPayload]);
        if (insErr) {
          console.error('Supabase helpers insert error:', insErr.message);
          if (insErr.code === '23505') {
            await supabase.from('helpers').upsert(helperPayload);
          }
        }
      } catch (err) {
        console.warn('Supabase helper insert error:', err);
      }
    }

    const createdHelper: Worker = {
      id: helperId,
      name: newHelper.name.trim(),
      phone: newHelper.phone.trim(),
      service: newHelper.service as ServiceId,
      service_category: newHelper.service,
      primary_area: newHelper.primary_area,
      serviceable_areas: newHelper.serviceable_areas,
      area: newHelper.primary_area,
      city: 'Deoria',
      pricePerVisit: Number(newHelper.pricePerVisit) || 200,
      experienceYears: Number(newHelper.experienceYears) || 3,
      rating: 5.0,
      jobs: 0,
      online: newHelper.online,
      is_online: newHelper.online,
      verified: false,
      is_verified: false,
      verification_status: 'unsubmitted',
      avatarColor: 'bg-brand-600',
      isRealPartner: true,
      badgeTag: 'KYC Pending',
    };

    addWorker(createdHelper);
    setShowAddWorkerModal(false);
    setNewHelper({
      name: '',
      phone: '',
      service: 'cook',
      primary_area: 'Raghav Nagar',
      serviceable_areas: ['Raghav Nagar', 'Civil Lines'],
      pricePerVisit: 200,
      experienceYears: 4,
      verified: false,
      online: true,
    });
    alert(`Helper ${createdHelper.name} added successfully!`);
  };

  // Save Edited Helper Category, Areas & Rate directly to public.helpers
  const handleSaveWorkerAreas = async () => {
    if (!editingWorker) return;

    const cleanCategory = editingWorker.service_category || editingWorker.service || 'cook';
    const cleanPrimaryArea = toTitleCase(editingWorker.primary_area || editingWorker.area || 'Deoria', 'Deoria');
    const cleanServiceable = Array.from(
      new Set(
        (editingWorker.serviceable_areas && editingWorker.serviceable_areas.length > 0
          ? editingWorker.serviceable_areas
          : [cleanPrimaryArea]
        ).map((a) => toTitleCase(a, cleanPrimaryArea))
      )
    );

    if (isSupabaseConfigured && supabase) {
      try {
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(editingWorker.id);
        const updatePayload = {
          service_category: cleanCategory,
          primary_area: cleanPrimaryArea,
          serviceable_areas: cleanServiceable,
          price_per_visit: Number(editingWorker.pricePerVisit) || 200,
          updated_at: new Date().toISOString(),
        };

        if (isUuid) {
          await supabase.from('helpers').update(updatePayload).eq('id', editingWorker.id);
        } else if (editingWorker.phone) {
          await supabase.from('helpers').update(updatePayload).eq('phone', editingWorker.phone);
        }

        await supabase.from('admin_audit_logs').insert([
          {
            admin_id: currentUser?.id || null,
            admin_email: currentUser?.email || null,
            action: 'helper_category_areas_updated',
            details: {
              helper_id: editingWorker.id,
              helper_name: editingWorker.name,
              service_category: cleanCategory,
              primary_area: cleanPrimaryArea,
              serviceable_areas: cleanServiceable,
            },
          },
        ]);
      } catch (err) {
        console.warn('Supabase helpers update error:', err);
      }
    }

    updateWorker({
      ...editingWorker,
      service: cleanCategory as ServiceId,
      service_category: cleanCategory,
      primary_area: cleanPrimaryArea,
      area: cleanPrimaryArea,
      serviceable_areas: cleanServiceable,
    });
    showToast(`Updated category & areas for ${editingWorker.name}.`, 'success');
    setEditingWorker(null);
  };

  // Force Helper Offline (Admin Ops control)
  const handleForceHelperOffline = async (w: Worker) => {
    setForcingOfflineId(w.id);
    try {
      if (isSupabaseConfigured && supabase) {
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(w.id);
        const updatePayload = { is_online: false, updated_at: new Date().toISOString() };
        if (isUuid) {
          await supabase.from('helpers').update(updatePayload).eq('id', w.id);
        } else if (w.phone) {
          await supabase.from('helpers').update(updatePayload).eq('phone', w.phone);
        }

        await supabase.from('admin_audit_logs').insert([
          {
            admin_id: currentUser?.id || null,
            admin_email: currentUser?.email || null,
            action: 'helper_forced_offline',
            previous_value: w.online || w.is_online ? 'online' : 'offline',
            new_value: 'offline',
            details: { helper_id: w.id, helper_name: w.name },
          },
        ]);
      }
      updateWorker({ ...w, online: false, is_online: false });
      showToast(`${w.name} forced offline.`, 'info');
    } finally {
      setForcingOfflineId(null);
    }
  };

  // Suspend / Unsuspend Helper Modal Trigger
  const openSuspendModal = (w: Worker) => {
    setSuspendTargetWorker(w);
    setSuspendReasonInput(w.is_suspended ? '' : 'Policy / SLA violation');
  };

  // Confirmed Suspend / Unsuspend Helper (also forces offline when suspended, logged to admin_audit_logs)
  const handleConfirmSuspendToggle = async () => {
    const w = suspendTargetWorker;
    if (!w) return;
    const nextSuspended = !w.is_suspended;
    const reason = nextSuspended ? suspendReasonInput.trim() : '';
    if (nextSuspended && reason.length < 3) {
      showToast('Enter a short reason (min 3 characters) before suspending a helper.', 'error');
      return;
    }

    setSuspendingWorkerId(w.id);
    const nowIso = new Date().toISOString();
    try {
      if (isSupabaseConfigured && supabase) {
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(w.id);
        const updatePayload: Record<string, unknown> = {
          is_suspended: nextSuspended,
          suspended_reason: nextSuspended ? reason : null,
          suspended_at: nextSuspended ? nowIso : null,
          updated_at: nowIso,
        };
        if (nextSuspended) {
          updatePayload.is_online = false;
        }

        if (isUuid) {
          await supabase.from('helpers').update(updatePayload).eq('id', w.id);
        } else if (w.phone) {
          await supabase.from('helpers').update(updatePayload).eq('phone', w.phone);
        }

        await supabase.from('admin_audit_logs').insert([
          {
            admin_id: currentUser?.id || null,
            admin_email: currentUser?.email || null,
            action: nextSuspended ? 'helper_suspended' : 'helper_unsuspended',
            previous_value: w.is_suspended ? 'suspended' : 'active',
            new_value: nextSuspended ? 'suspended' : 'active',
            details: {
              helper_id: w.id,
              helper_name: w.name,
              helper_phone: w.phone || null,
              reason: nextSuspended ? reason : null,
            },
          },
        ]);
      }

      updateWorker({
        ...w,
        is_suspended: nextSuspended,
        suspended_reason: nextSuspended ? reason : null,
        suspended_at: nextSuspended ? nowIso : null,
        online: nextSuspended ? false : w.online,
        is_online: nextSuspended ? false : w.is_online,
      });
      setSuspendTargetWorker(null);
      setSuspendReasonInput('');
      showToast(
        nextSuspended ? `${w.name} suspended, forced offline & audit-logged.` : `${w.name} unsuspended & audit-logged.`,
        nextSuspended ? 'error' : 'success'
      );
    } finally {
      setSuspendingWorkerId(null);
    }
  };

  const openHelperLedgerModal = async (w: Worker) => {
    setLedgerModalWorker(w);
    setLedgerModalSummary(null);
    setCreditAdjustDelta('5');
    setCreditAdjustReason('');
    setLedgerModalLoading(true);
    try {
      const summary = await getHelperTokenLedgerForAdmin(w.id, w.user_id);
      setLedgerModalSummary(summary);
    } finally {
      setLedgerModalLoading(false);
    }
  };

  const handleSubmitCreditAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ledgerModalWorker) return;

    const delta = parseInt(creditAdjustDelta, 10);
    if (Number.isNaN(delta) || delta === 0) {
      showToast('Enter a non-zero integer delta (+ or - credits).', 'error');
      return;
    }
    if (!creditAdjustReason.trim() || creditAdjustReason.trim().length < 3) {
      showToast('Mandatory reason (at least 3 chars) is required for any credit adjustment.', 'error');
      return;
    }

    setSavingCreditAdjust(true);
    try {
      const res = await adjustHelperTokensAsAdmin({
        helperKey: ledgerModalWorker.id,
        helperUserId: ledgerModalWorker.user_id,
        helperName: ledgerModalWorker.name,
        delta,
        reasonNote: creditAdjustReason,
        adminId: currentUser?.id,
        adminEmail: currentUser?.email,
      });

      if (!res.success || !res.summary) {
        showToast(res.error || 'Could not apply credit adjustment.', 'error');
        return;
      }

      setLedgerModalSummary(res.summary);
      setCreditAdjustReason('');
      updateWorker({
        ...ledgerModalWorker,
        lead_tokens_balance: res.summary.balance,
      });
      setLedgerModalWorker({
        ...ledgerModalWorker,
        lead_tokens_balance: res.summary.balance,
      });
      showToast(
        `Adjusted ${delta > 0 ? `+${delta}` : delta} credits for ${ledgerModalWorker.name} (logged to token_ledger & admin_audit_logs).`,
        'success'
      );
    } finally {
      setSavingCreditAdjust(false);
    }
  };

  const getHelperStatsSummary = (w: Worker) => {
    const completedByBookings = bookings.filter(
      (b) => (b.assigned_helper_id === w.id || b.workerId === w.id) && b.status === 'completed'
    ).length;
    const cancelledByBookings = bookings.filter(
      (b) => (b.assigned_helper_id === w.id || b.workerId === w.id) && b.status === 'cancelled'
    ).length;
    const timeoutsByBookings = bookings.filter(
      (b) => Array.isArray(b.rejected_helper_ids) && b.rejected_helper_ids.includes(w.id)
    ).length;

    const completedJobs = Math.max(Number(w.jobs || 0), completedByBookings);
    const cancellations = Math.max(Number(w.cancellations_count || 0), cancelledByBookings);
    const timeouts = Math.max(Number(w.timeouts_count || 0), timeoutsByBookings);
    const reviewsCount = Number(w.reviews_count ?? 0);

    return {
      completedJobs,
      cancellations,
      timeouts,
      reviewsCount,
      ratingLabel: reviewsCount >= 3 ? `★ ${(Number(w.rating) || 5.0).toFixed(1)} (${reviewsCount})` : `New (${reviewsCount}/3 rev)`,
    };
  };

  // Confirm and Execute Helper Deletion
  const handleConfirmDeleteHelper = async () => {
    if (!deletingWorker) return;

    // 1. Guard check: do not delete helper with active bookings
    const activeBookings = bookings.filter(
      (b) =>
        (b.workerId === deletingWorker.id || b.assigned_helper_id === deletingWorker.id) &&
        ['searching_helper', 'assigned', 'accepted', 'in_progress'].includes(b.status)
    );

    if (activeBookings.length > 0) {
      setDeleteErrorMsg(
        `Cannot remove ${deletingWorker.name}: this helper currently has ${activeBookings.length} active booking(s). Please reassign or complete those bookings first.`
      );
      setTimeout(() => setDeleteErrorMsg(''), 7000);
      setDeletingWorker(null);
      return;
    }

    setIsDeleting(true);

    try {
      // 2. Comprehensive Supabase deletion, KYC storage purge & profile role reset
      if (isSupabaseConfigured && supabase) {
        const deleteResult = await deleteHelperFromSupabase(deletingWorker.id, {
          userId: deletingWorker.user_id,
          phone: deletingWorker.phone,
          docPaths: [
            deletingWorker.aadhaar_front_path,
            deletingWorker.aadhaar_back_path,
            deletingWorker.selfie_path,
          ],
        });

        if (!deleteResult.success) {
          throw new Error(deleteResult.error || 'Failed to remove helper from database');
        }

        await supabase.from('admin_audit_logs').insert([
          {
            admin_id: currentUser?.id || null,
            admin_email: currentUser?.email || null,
            action: 'helper_permanently_removed',
            previous_value: deletingWorker.verification_status || 'unsubmitted',
            new_value: 'deleted',
            details: {
              helper_id: deletingWorker.id,
              helper_name: deletingWorker.name,
              helper_phone: deletingWorker.phone || null,
              service: deletingWorker.service,
              primary_area: deletingWorker.primary_area || deletingWorker.area || 'Deoria',
            },
          },
        ]);
      }

      // 3. Update local state immediately
      removeWorker(deletingWorker.id);

      // 4. Success Toast Notification
      setAssignmentSuccessMsg(
        `Helper ${deletingWorker.name} removed permanently & logged to admin audit logs. KYC documents purged & account role reset.`
      );
      setTimeout(() => setAssignmentSuccessMsg(''), 5000);
      setConfirmDeleteAcknowledged(false);
      setDeletingWorker(null);
    } catch (err: unknown) {
      console.error('Failed to remove helper:', err);
      setDeleteErrorMsg(err instanceof Error ? err.message : 'Failed to remove helper record.');
      setTimeout(() => setDeleteErrorMsg(''), 6000);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-3 sm:px-6 py-6 sm:py-10 w-full max-w-full overflow-x-hidden">
      {/* Top Header (Single Back to App + Sign Out live in top Admin Header chrome) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-3 py-1 text-xs font-semibold text-white">
            <ShieldCheck className="h-3.5 w-3.5 text-amber-400" />
            MadadMitra Platform Operations
          </div>
          <h1 className="mt-2 font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
            Admin Command Center
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-500">
            Priority manual assignment queue, live dispatch monitor, helpers roster, KYC, promos, and growth demand
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            syncAdminBookings();
            loadActionBadgeCounts();
          }}
          disabled={syncingBookings}
          className="btn-ghost text-xs py-2 px-3 border border-slate-200 self-start sm:self-auto inline-flex items-center gap-1.5"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncingBookings ? 'animate-spin' : ''}`} />
          <span>Sync Ops Data</span>
        </button>
      </div>

      {/* Success Notification Banner */}
      {assignmentSuccessMsg && (
        <div className="mt-4 p-4 rounded-2xl bg-emerald-50 border-2 border-emerald-400 text-emerald-950 font-bold text-xs flex items-center justify-between shadow-sm animate-fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
            <span>{assignmentSuccessMsg}</span>
          </div>
          <button
            onClick={() => setAssignmentSuccessMsg('')}
            className="text-emerald-700 hover:text-emerald-950"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Error Notification Banner */}
      {deleteErrorMsg && (
        <div className="mt-4 p-4 rounded-2xl bg-rose-50 border-2 border-rose-400 text-rose-950 font-bold text-xs flex items-center justify-between shadow-sm animate-fade-in">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0" />
            <span>{deleteErrorMsg}</span>
          </div>
          <button
            onClick={() => setDeleteErrorMsg('')}
            className="text-rose-700 hover:text-rose-950"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* ==================================================================== */}
      {/* 2. PRIORITY "NEEDS MANUAL ASSIGNMENT" SECTION (TOP ALERT)            */}
      {/* ==================================================================== */}
      {manualNeededBookings.length > 0 && (
        <div className="mt-6 rounded-3xl border-2 border-rose-400 bg-rose-50/70 p-5 sm:p-6 shadow-md animate-fade-in">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-rose-200/80 pb-4">
            <div className="flex items-center gap-2.5">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-rose-600 text-white shadow-soft animate-bounce">
                <AlertTriangle className="h-5 w-5" />
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <span className="badge bg-rose-600 text-white font-black text-[10px] tracking-wide uppercase px-2 py-0.5">
                    🚨 URGENT ACTION
                  </span>
                  <span className="text-xs font-mono font-bold text-rose-800">
                    {manualNeededBookings.length} Bookings Failed 3 Auto-Dispatch Attempts
                  </span>
                </div>
                <h2 className="font-display text-lg sm:text-xl font-black text-rose-950 mt-0.5">
                  Priority "Needs Manual Assignment" Queue
                </h2>
              </div>
            </div>
            <p className="text-xs text-rose-800/90 max-w-sm leading-tight">
              These bookings could not be automatically accepted by 3 consecutive helpers. Local coordinator must assign a verified partner now.
            </p>
          </div>

          {/* List of Manual Needed Bookings */}
          <div className="mt-4 space-y-4">
            {manualNeededBookings.map((b) => renderManualQueueCard(b, true))}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* 3. GROUPED PLATFORM NAVIGATION (5 CATEGORIES + ACTION BADGES)        */}
      {/* ==================================================================== */}
      <nav
        aria-label="Admin sections"
        className="mt-8 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xs"
      >
        <div className="flex flex-wrap items-stretch gap-3">
          {/* Group 1: Operations */}
          <div className="flex flex-col gap-1.5 rounded-xl bg-slate-50/90 border border-slate-200/80 px-2.5 py-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 px-1">
              Operations
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('manual_queue')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'manual_queue'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'bg-white text-slate-700 border border-slate-200 hover:border-rose-300'
                }`}
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>Manual Queue</span>
                <span
                  className={`inline-flex items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-black ${
                    activeTab === 'manual_queue'
                      ? 'bg-white/20 text-white'
                      : manualNeededBookings.length > 0
                      ? 'bg-rose-600 text-white animate-pulse'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {manualNeededBookings.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'overview'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-white text-slate-700 border border-slate-200 hover:border-slate-300'
                }`}
              >
                <Sliders className="h-3.5 w-3.5 shrink-0" />
                <span>Overview</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('bookings')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'bookings'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-white text-slate-700 border border-slate-200 hover:border-slate-300'
                }`}
              >
                <CalendarCheck className="h-3.5 w-3.5 shrink-0" />
                <span>All Bookings</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    activeTab === 'bookings'
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {bookings.length}
                </span>
              </button>
            </div>
          </div>

          {/* Group 2: People */}
          <div className="flex flex-col gap-1.5 rounded-xl bg-slate-50/90 border border-slate-200/80 px-2.5 py-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 px-1">
              People
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('workers')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'workers'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-white text-slate-700 border border-slate-200 hover:border-slate-300'
                }`}
              >
                <Users className="h-3.5 w-3.5 shrink-0" />
                <span>Helpers</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    activeTab === 'workers'
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {workers.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('aadhaar')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'aadhaar'
                    ? 'bg-brand-600 text-white shadow-xs'
                    : 'bg-white text-slate-700 border border-slate-200 hover:border-brand-300'
                }`}
              >
                <FileCheck className="h-3.5 w-3.5 shrink-0" />
                <span>KYC</span>
                <span
                  title="Pending KYC verifications"
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-black ${
                    activeTab === 'aadhaar'
                      ? 'bg-white/20 text-white'
                      : pendingKycCount > 0
                      ? 'bg-amber-500 text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {pendingKycCount}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('customers')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'customers'
                    ? 'bg-sky-700 text-white shadow-xs'
                    : 'bg-white text-slate-700 border border-slate-200 hover:border-sky-300'
                }`}
              >
                <UserCheck className="h-3.5 w-3.5 shrink-0" />
                <span>Customers</span>
              </button>
            </div>
          </div>

          {/* Group 3: Money */}
          <div className="flex flex-col gap-1.5 rounded-xl bg-slate-50/90 border border-slate-200/80 px-2.5 py-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 px-1">
              Money
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('promos_payments')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'promos_payments'
                    ? 'bg-emerald-700 text-white shadow-xs'
                    : 'bg-white text-slate-700 border border-slate-200 hover:border-emerald-300'
                }`}
              >
                <Gift className="h-3.5 w-3.5 shrink-0" />
                <span>Promos &amp; Payments</span>
              </button>
            </div>
          </div>

          {/* Group 4: Content */}
          <div className="flex flex-col gap-1.5 rounded-xl bg-slate-50/90 border border-slate-200/80 px-2.5 py-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 px-1">
              Content
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('services_banners')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'services_banners'
                    ? 'bg-violet-700 text-white shadow-xs'
                    : 'bg-white text-slate-700 border border-slate-200 hover:border-violet-300'
                }`}
              >
                <Tag className="h-3.5 w-3.5 shrink-0" />
                <span>Services &amp; Banners</span>
              </button>
            </div>
          </div>

          {/* Group 5: Growth */}
          <div className="flex flex-col gap-1.5 rounded-xl bg-slate-50/90 border border-slate-200/80 px-2.5 py-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 px-1">
              Growth
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('waitlist')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'waitlist'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'bg-white text-slate-700 border border-slate-200 hover:border-amber-300'
                }`}
              >
                <Bell className="h-3.5 w-3.5 shrink-0" />
                <span>Waitlist</span>
                <span
                  title="New un-notified waitlist leads"
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-black ${
                    activeTab === 'waitlist'
                      ? 'bg-white/20 text-white'
                      : newWaitlistCount > 0
                      ? 'bg-amber-500 text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {newWaitlistCount}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('rework')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                  activeTab === 'rework'
                    ? 'bg-rose-700 text-white shadow-xs'
                    : 'bg-white text-slate-700 border border-slate-200 hover:border-rose-300'
                }`}
              >
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                <span>Re-work</span>
                <span
                  title="Open 48-hour re-work requests"
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-black ${
                    activeTab === 'rework'
                      ? 'bg-white/20 text-white'
                      : openReworkCount > 0
                      ? 'bg-rose-600 text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {openReworkCount}
                </span>
              </button>
            </div>
          </div>
        </div>
      </nav>

      {/* ==================================================================== */}
      {/* TAB 1: OVERVIEW & KPIS                                               */}
      {/* ==================================================================== */}
      {activeTab === 'overview' && (
        <div className="mt-6 space-y-6">
          {/* Test Traffic Metric Isolation Control */}
          <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-2xs">
            <div className="flex items-center gap-2 text-xs text-slate-700">
              <FlaskConical className="h-4 w-4 text-violet-600 shrink-0" />
              <span>
                <strong>Metrics Scope:</strong>{' '}
                {excludeTestInMetrics
                  ? `Excluding ${testBookingsCount} test booking(s) & ${testWorkersCount} test helper(s) from KPIs & funnel`
                  : 'Including test traffic in KPIs & funnel'}
              </span>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={excludeTestInMetrics}
                onChange={(e) => setExcludeTestInMetrics(e.target.checked)}
                className="rounded text-violet-600 focus:ring-violet-500 h-4 w-4"
              />
              <span>Exclude is_test from KPIs &amp; Funnel</span>
            </label>
          </div>

          {/* KPI CARDS GRID */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
            <div className="card p-4 sm:p-5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                Total Bookings
              </span>
              <div className="mt-2 font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
                {metricsBookings.length}
              </div>
              <p className="mt-1 text-[11px] text-slate-500">Across all Deoria mohallas</p>
            </div>

            <div className="card p-4 sm:p-5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                Searching / Active
              </span>
              <div className="mt-2 font-display text-2xl sm:text-3xl font-extrabold text-brand-600">
                {metricsSearchingBookings.length + metricsAssignedBookings.length}
              </div>
              <p className="mt-1 text-[11px] text-brand-700 font-medium">
                {metricsSearchingBookings.length} on radar • {metricsAssignedBookings.length} assigned
              </p>
            </div>

            <div className={`card p-4 sm:p-5 ${metricsManualNeededBookings.length > 0 ? 'bg-rose-50/50 border-rose-300' : ''}`}>
              <span className="text-[11px] font-bold uppercase tracking-wider text-rose-600 block">
                Manual Needed
              </span>
              <div className="mt-2 font-display text-2xl sm:text-3xl font-extrabold text-rose-600">
                {metricsManualNeededBookings.length}
              </div>
              <p className="mt-1 text-[11px] text-rose-700 font-semibold">
                {metricsManualNeededBookings.length > 0 ? 'Urgent coordinator action' : 'Queue clear'}
              </p>
            </div>

            <div className="card p-4 sm:p-5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                Dispatch-Eligible Helpers
              </span>
              <div className="mt-2 font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
                {verifiedHelpersCount} <span className="text-sm font-normal text-slate-400">/ {metricsWorkers.length} Verified</span>
              </div>
              <p className="mt-1 text-[11px] text-emerald-700 font-semibold">
                {onlineHelpersCount} Online ({verifiedOnlineHelpersCount} Verified)
              </p>
            </div>

            <div className="card p-4 sm:p-5 col-span-2 lg:col-span-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                Booking Fees
              </span>
              <div className="mt-2 font-display text-2xl sm:text-3xl font-extrabold text-emerald-600">
                ₹{verifiedBookingFeesAllTime}
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Today ₹{verifiedBookingFeesToday} • Week ₹{verifiedBookingFeesWeek}
              </p>
            </div>
          </div>

          {/* REVENUE & PROMO COST BREAKDOWN */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
            <div className="card p-4 sm:p-5 border-emerald-200 bg-emerald-50/30">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                  Verified Booking Fees Collected
                </span>
                <IndianRupee className="h-4 w-4 text-emerald-600 shrink-0" />
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-white border border-emerald-100 px-2 py-2">
                  <span className="block text-[10px] font-bold text-slate-400 uppercase">Today</span>
                  <span className="font-display text-base font-extrabold text-slate-900">
                    ₹{verifiedBookingFeesToday}
                  </span>
                </div>
                <div className="rounded-xl bg-white border border-emerald-100 px-2 py-2">
                  <span className="block text-[10px] font-bold text-slate-400 uppercase">This Week</span>
                  <span className="font-display text-base font-extrabold text-slate-900">
                    ₹{verifiedBookingFeesWeek}
                  </span>
                </div>
                <div className="rounded-xl bg-white border border-emerald-200 px-2 py-2">
                  <span className="block text-[10px] font-bold text-emerald-700 uppercase">All Time</span>
                  <span className="font-display text-base font-extrabold text-emerald-700">
                    ₹{verifiedBookingFeesAllTime}
                  </span>
                </div>
              </div>
              <p className="mt-2 text-[11px] text-slate-500">
                Excludes promo-waived &amp; cancelled orders (tiered ₹29–₹199 booking fees).
              </p>
            </div>

            <div className="card p-4 sm:p-5 border-amber-200 bg-amber-50/30">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-900">
                  Fees Waived via MADADDO
                </span>
                <Gift className="h-4 w-4 text-amber-600 shrink-0" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-display text-2xl sm:text-3xl font-extrabold text-amber-800">
                  ₹{promoWaivedAllTime}
                </span>
                <span className="text-xs font-bold text-amber-700">
                  ({promoWaivedCount} promo {promoWaivedCount === 1 ? 'booking' : 'bookings'})
                </span>
              </div>
              <p className="mt-2 text-[11px] text-amber-900/80 font-medium">
                Promo acquisition cost • Today: ₹{promoWaivedToday} • This Week: ₹{promoWaivedWeek}
              </p>
            </div>

            <div className="card p-4 sm:p-5 border-sky-200 bg-sky-50/30">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-sky-900">
                  Helper Pass / Credit Revenue
                </span>
                <CreditCard className="h-4 w-4 text-sky-600 shrink-0" />
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-display text-2xl sm:text-3xl font-extrabold text-sky-800">
                  ₹{helperCreditRevenueAllTime}
                </span>
                <span className="text-xs font-bold text-sky-700">
                  ({helperCreditsSoldAllTime} paid credits)
                </span>
              </div>
              <p className="mt-2 text-[11px] text-sky-900/80 font-medium">
                Today: ₹{helperCreditRevenueToday} • This Week: ₹{helperCreditRevenueWeek} (excludes free signup credits)
              </p>
            </div>
          </div>

          {/* LAUNCH FUNNEL & DISPATCH HEALTH */}
          <div className="card p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-brand-600 shrink-0" />
                <h3 className="font-display text-base font-extrabold text-slate-900">
                  Launch Conversion Funnel &amp; Dispatch SLA
                </h3>
              </div>
              <span className="text-[11px] font-semibold text-slate-500">
                Real-time conversion across Deoria bookings
              </span>
            </div>

            {bookingsPlacedCount === 0 ? (
              <div className="rounded-2xl border-2 border-dashed border-brand-200 bg-brand-50/50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-sm font-extrabold text-brand-950">
                    No bookings yet — share madadmitra.work in Raghav Nagar &amp; Civil Lines groups
                  </p>
                  <p className="text-xs text-brand-800/80">
                    Funnel metrics (Placed → Accepted → Completed, Avg Time to Accept, Helper Timeouts, Manual-Queue Rate) will populate automatically as orders arrive.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (typeof navigator !== 'undefined' && navigator.clipboard) {
                      navigator.clipboard.writeText('https://madadmitra.work');
                      showToast('Copied https://madadmitra.work to clipboard!', 'success');
                    }
                  }}
                  className="btn-secondary px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy madadmitra.work</span>
                </button>
              </div>
            ) : null}

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Placed -> Accepted -> Completed */}
              <div className="col-span-2 lg:col-span-1 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Placed → Accepted → Completed
                </span>
                <div className="mt-1.5 flex items-center gap-1.5 font-display text-lg font-black text-slate-900">
                  <span>{bookingsPlacedCount}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                  <span className="text-brand-600">{bookingsAcceptedCount}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                  <span className="text-emerald-600">{bookingsCompletedCount}</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  {bookingsPlacedCount > 0
                    ? `${Math.round((bookingsAcceptedCount / bookingsPlacedCount) * 100)}% accepted • ${Math.round((bookingsCompletedCount / bookingsPlacedCount) * 100)}% completed`
                    : '0% accepted • 0% completed'}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Avg Time to Accept
                </span>
                <div className="mt-1.5 font-display text-lg font-black text-slate-900">
                  {avgAcceptTimeLabel}
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  From booking placed to helper accept
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Helper Timeouts
                </span>
                <div className="mt-1.5 font-display text-lg font-black text-amber-700">
                  {helperTimeoutsCount}
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Offer expiries / declines across attempts
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Manual-Queue Rate
                </span>
                <div className="mt-1.5 font-display text-lg font-black text-rose-600">
                  {manualQueueRateLabel}
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  {manualNeededBookings.length} of {bookingsPlacedCount} bookings queued
                </p>
              </div>
            </div>
          </div>

          {/* CATALOG MODE & PLATFORM CONTROLS */}
          <div className="rounded-2xl border-2 border-brand-200 bg-white p-5 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${
                      catalogMode === 'verified_only'
                        ? 'bg-emerald-500 animate-pulse'
                        : 'bg-amber-500'
                    }`}
                  />
                  <h3 className="font-display text-base font-extrabold text-slate-900">
                    Platform Catalog Mode:{' '}
                    {catalogMode === 'verified_only'
                      ? 'Live Production (Aadhaar Verified Partners Only)'
                      : 'Showcase Demo Mode (All Workers)'}
                  </h3>
                </div>
                <p className="mt-1 text-xs text-slate-500 max-w-2xl leading-relaxed">
                  Controls customer-facing worker visibility. When set to Live Production, only helpers verified through consent-based Aadhaar KYC document review are displayed.
                </p>
              </div>

              <div className="flex items-center gap-2 bg-slate-100 p-1.5 rounded-xl self-start sm:self-auto">
                <button
                  type="button"
                  disabled={togglingCatalogMode}
                  onClick={() => {
                    if (catalogMode !== 'all') {
                      setShowDemoModeConfirm(true);
                    }
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    catalogMode === 'all'
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Demo Showcase (Locked)
                </button>
                <button
                  type="button"
                  disabled={togglingCatalogMode}
                  onClick={() => {
                    if (catalogMode !== 'verified_only') {
                      logCatalogModeToggle('verified_only');
                    }
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    catalogMode === 'verified_only'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Live Production Only
                </button>
              </div>
            </div>
          </div>

          {showDemoModeConfirm && (
            <Modal
              open={showDemoModeConfirm}
              onClose={() => setShowDemoModeConfirm(false)}
              title="Confirm Catalog Mode Change"
            >
              <div className="space-y-4 py-2 text-left">
                <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-4 flex items-start gap-3">
                  <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-950 space-y-1">
                    <p className="font-black text-sm">Warning: Enables simulated demo helpers</p>
                    <p className="leading-relaxed">
                      Switching out of <strong>Live Production Only</strong> allows unverified or simulated demo helper profiles to appear in customer views. This action is recorded in{' '}
                      <code className="font-mono">admin_audit_logs</code>.
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowDemoModeConfirm(false)}
                    className="btn-secondary px-4 py-2 text-xs font-bold cursor-pointer"
                  >
                    Keep Live Production
                  </button>
                  <button
                    type="button"
                    disabled={togglingCatalogMode}
                    onClick={() => logCatalogModeToggle('all')}
                    className="btn bg-amber-500 hover:bg-amber-400 text-slate-950 px-4 py-2 text-xs font-black rounded-xl cursor-pointer"
                  >
                    {togglingCatalogMode ? 'Logging...' : 'Confirm & Enable Demo Mode'}
                  </button>
                </div>
              </div>
            </Modal>
          )}

          {/* MOHALLA COVERAGE MATRIX (Area x Service Category with Title Case & Legend) */}
          <div className="card p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-extrabold text-slate-900">
                  Deoria Mohalla Dispatch Coverage Matrix ({COVERAGE_MATRIX_LOCALITIES.length} Localities)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Exact KYC-verified helper count per Deoria mohalla/colony and service category (includes helpers serving <span className="font-semibold text-slate-700">Deoria (All Areas)</span>)
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 text-emerald-900 px-2.5 py-1 font-bold">
                  <span className="h-2 w-2 rounded-full bg-emerald-600" />
                  ACTIVE = Verified online helper(s) ready
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 text-amber-900 px-2.5 py-1 font-bold border border-amber-300">
                  <span className="h-2 w-2 rounded-full bg-amber-600" />
                  GATED = No verified online helper in this area yet
                </span>
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-200">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase tracking-wider text-slate-600">
                  <tr>
                    <th className="px-3.5 py-3 sticky left-0 bg-slate-50 z-10 min-w-[160px]">
                      Deoria Mohalla / Area
                    </th>
                    {SERVICES.map((srv) => (
                      <th key={srv.id} className="px-2.5 py-3 text-center whitespace-nowrap">
                        {srv.title}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {(showAllMatrixAreas ? COVERAGE_MATRIX_LOCALITIES : COVERAGE_MATRIX_LOCALITIES.slice(0, 12)).map((loc) => {
                    const cleanLoc = toTitleCase(loc);
                    const areaVerifiedOnlineTotal = workers.filter((w) => {
                      const isVer =
                        w.verification_status === 'verified' &&
                        (w.verified === true || w.is_verified === true) &&
                        !w.is_suspended;
                      return doesHelperCoverLocality(w, cleanLoc) && isVer && (w.online || w.is_online);
                    }).length;

                    return (
                      <tr key={cleanLoc} className="hover:bg-slate-50/70">
                        <td className="px-3.5 py-2.5 sticky left-0 bg-white font-bold text-slate-900 border-r border-slate-100 whitespace-nowrap">
                          <div className="flex items-center justify-between gap-2">
                            <span>{cleanLoc}</span>
                            <span className="text-[10px] font-semibold text-slate-400">
                              ({areaVerifiedOnlineTotal} online)
                            </span>
                          </div>
                        </td>
                        {SERVICES.map((srv) => {
                          const matchingVerified = workers.filter((w) => {
                            const wCat = (w.service_category || w.service || '').toLowerCase();
                            const catMatch = wCat === srv.id || wCat.includes(srv.id);
                            const isVer =
                              w.verification_status === 'verified' &&
                              (w.verified === true || w.is_verified === true) &&
                              !w.is_suspended;
                            return catMatch && isVer && doesHelperCoverLocality(w, cleanLoc);
                          });
                          const verifiedTotal = matchingVerified.length;
                          const verifiedOnline = matchingVerified.filter((w) => w.online || w.is_online).length;

                          return (
                            <td key={srv.id} className="px-2 py-2.5 text-center whitespace-nowrap">
                              {verifiedOnline > 0 ? (
                                <span
                                  className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[10px] font-extrabold"
                                  title={`${verifiedOnline} verified online (${verifiedTotal} verified total) in ${cleanLoc}`}
                                >
                                  {verifiedOnline} Verified
                                </span>
                              ) : (
                                <span
                                  className="inline-flex items-center gap-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 text-[10px] font-bold"
                                  title={`GATED: No verified online helper in ${cleanLoc} yet (${verifiedTotal} verified offline)`}
                                >
                                  GATED ({verifiedTotal})
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {COVERAGE_MATRIX_LOCALITIES.length > 12 && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowAllMatrixAreas((prev) => !prev)}
                  className="btn-ghost text-xs font-bold px-3 py-1.5 text-brand-700 cursor-pointer"
                >
                  {showAllMatrixAreas
                    ? 'Show Core 12 Deoria Colonies'
                    : `Show All ${COVERAGE_MATRIX_LOCALITIES.length} Deoria Mohallas & Localities`}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 2: MANUAL QUEUE REAL-TIME DISPATCH COMMAND CENTER                */}
      {/* ==================================================================== */}
      {activeTab === 'manual_queue' && (
        <div className="mt-6 space-y-5">
          {/* Command Center Telemetry & Audio Alert Bar */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3">
              <span
                className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${
                  manualNeededBookings.length > 0
                    ? 'bg-rose-100 text-rose-700'
                    : 'bg-emerald-100 text-emerald-700'
                }`}
              >
                <Radio className={`h-5 w-5 ${realtimeStatus === 'live' ? 'animate-pulse' : ''}`} />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-sm sm:text-base font-extrabold text-slate-900">
                    Deoria Real-Time Dispatch Command Center
                  </h3>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${
                      realtimeStatus === 'live'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        realtimeStatus === 'live' ? 'bg-emerald-600' : 'bg-amber-500 animate-ping'
                      }`}
                    />
                    {realtimeStatus === 'live' ? 'Realtime connected' : 'Reconnecting'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Instant alerts when fallback bookings enter <code className="font-mono">manual_needed</code> •{' '}
                  <strong className="text-slate-700">{verifiedOnlineHelpersCount} Verified Online</strong> ({verifiedHelpersCount} Verified Total)
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const next = !soundEnabled;
                  setSoundEnabled(next);
                  if (next) playManualQueueChime();
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                  soundEnabled
                    ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                    : 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                <span>{soundEnabled ? 'Chime Alerts On' : 'Chime Muted'}</span>
              </button>

              <button
                type="button"
                onClick={syncAdminBookings}
                disabled={syncingBookings}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncingBookings ? 'animate-spin' : ''}`} />
                <span>{syncingBookings ? 'Syncing...' : 'Sync Queue'}</span>
              </button>
            </div>
          </div>

          {manualNeededBookings.length === 0 ? (
            <div className="card p-12 text-center space-y-3">
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-emerald-50 text-emerald-600">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <h3 className="font-display text-lg font-bold text-slate-900">
                Manual Queue is Currently Empty
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                All customer bookings have been matched with verified helpers, assigned, or completed. Whenever an auto-dispatch fails 3 attempts, it will surface here instantly via Realtime with an audio alert.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-rose-700 font-extrabold uppercase tracking-wide">
                  Active Queue: {manualNeededBookings.length} booking{manualNeededBookings.length === 1 ? '' : 's'} awaiting manual dispatch
                </p>
                <span className="text-[11px] text-slate-500 font-medium">
                  All manual assignments are logged in admin audit trail
                </span>
              </div>
              {manualNeededBookings.map((b) => renderManualQueueCard(b, false))}
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 3: ALL BOOKINGS WITH STATUS CONTROLS                            */}
      {/* ==================================================================== */}
      {activeTab === 'bookings' && (
        <div className="mt-6 space-y-4">
          {/* Filter & Date-Range + CSV Export Bar */}
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
              {(
                [
                  ['all', `All (${bookings.length})`],
                  ['searching_helper', `Searching (${searchingBookings.length})`],
                  ['manual_needed', `Manual (${manualNeededBookings.length})`],
                  ['assigned', `Assigned (${assignedBookings.length})`],
                  ['completed', `Done (${completedBookings.length})`],
                  ['cancelled', `Cancelled (${cancelledBookings.length})`],
                ] as const
              ).map(([fKey, fLabel]) => (
                <button
                  key={fKey}
                  onClick={() => setBookingFilter(fKey as Parameters<typeof setBookingFilter>[0])}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    bookingFilter === fKey
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {fLabel}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs">
                <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                <input
                  type="date"
                  aria-label="Filter bookings from date"
                  value={bookingDateFrom}
                  onChange={(e) => setBookingDateFrom(e.target.value)}
                  className="bg-transparent text-xs text-slate-700 outline-none"
                />
                <span className="text-slate-400">to</span>
                <input
                  type="date"
                  aria-label="Filter bookings to date"
                  value={bookingDateTo}
                  onChange={(e) => setBookingDateTo(e.target.value)}
                  className="bg-transparent text-xs text-slate-700 outline-none"
                />
                {(bookingDateFrom || bookingDateTo) && (
                  <button
                    type="button"
                    onClick={() => {
                      setBookingDateFrom('');
                      setBookingDateTo('');
                    }}
                    className="ml-1 text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>

              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search ID, name, area..."
                  value={bookingSearch}
                  onChange={(e) => setBookingSearch(e.target.value)}
                  className="input pl-9 py-2 text-xs"
                />
              </div>

              <button
                type="button"
                onClick={handleExportBookingsCsv}
                disabled={filteredBookings.length === 0}
                className="btn bg-slate-900 hover:bg-slate-800 text-white py-2 px-3.5 text-xs font-bold rounded-xl inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          {/* Bookings Table */}
          {filteredBookings.length === 0 ? (
            <div className="card p-10 text-center space-y-2">
              <p className="text-sm font-bold text-slate-800">
                {bookings.length === 0
                  ? 'No bookings yet — share madadmitra.work in Raghav Nagar & Civil Lines groups'
                  : 'No bookings matching this filter or date range.'}
              </p>
              {bookings.length > 0 && (bookingDateFrom || bookingDateTo || bookingSearch || bookingFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setBookingFilter('all');
                    setBookingSearch('');
                    setBookingDateFrom('');
                    setBookingDateTo('');
                  }}
                  className="btn-ghost text-xs text-brand-700 font-bold cursor-pointer"
                >
                  Reset Filters
                </button>
              )}
            </div>
          ) : (
            <div className="card overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Booking ID &amp; Date</th>
                    <th className="px-4 py-3">Service</th>
                    <th className="px-4 py-3">Customer &amp; Area</th>
                    <th className="px-4 py-3">Assigned Helper</th>
                    <th className="px-4 py-3">Amount &amp; Booking Fees</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Admin Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredBookings.map((b) => {
                    const promoWaived = isBookingPromoWaived(b);
                    const bookingFeeDisplay = promoWaived
                      ? 0
                      : Math.max(0, Number(b.platform_fee ?? b.fee ?? 0));
                    return (
                    <tr key={b.id} className={b.is_test ? 'bg-violet-50/35' : 'hover:bg-slate-50/70 transition-colors'}>
                      <td className="px-4 py-3 font-mono font-bold text-slate-700">
                        <div className="flex items-center gap-1.5">
                          <span>{b.bookingCode || b.id}</span>
                          <button
                            type="button"
                            onClick={() => handleToggleBookingIsTest(b)}
                            className={`badge text-[9px] font-black cursor-pointer ${
                              b.is_test ? 'bg-violet-600 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                            }`}
                            title="Toggle is_test flag"
                          >
                            {b.is_test ? 'TEST' : 'is_test'}
                          </button>
                        </div>
                        <div className="text-[10px] text-slate-400 font-normal">
                          {resolveBookingDateYmd(b)}
                        </div>
                        {b.startJobOtp && (
                          <span className="block text-[10px] text-amber-700 font-semibold">
                            OTP: {b.startJobOtp}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-900">
                        {SERVICE_LABELS[b.service] || b.service}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{b.customerName || 'Customer'}</div>
                        <div className="text-[11px] text-slate-500">📍 {toTitleCase(b.area, 'Deoria')}</div>
                        {b.customerPhone && (
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className="font-mono text-[10px] text-slate-600">
                              {revealedPhoneMap[`bk_${b.id}`] ? b.customerPhone : maskPhoneNumber(b.customerPhone)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleToggleRevealAdminPhone(`bk_${b.id}`, 'all_bookings', b.id)}
                              className="inline-flex items-center gap-0.5 rounded border border-slate-200 bg-white px-1 py-0.5 text-[9px] font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                            >
                              {revealedPhoneMap[`bk_${b.id}`] ? <EyeOff className="h-2.5 w-2.5" /> : <Eye className="h-2.5 w-2.5" />}
                              <span>{revealedPhoneMap[`bk_${b.id}`] ? 'Hide' : 'Reveal'}</span>
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {b.workerName ? (
                          <div className="font-bold text-slate-900 flex items-center gap-1">
                            <span>{b.workerName}</span>
                            <BadgeCheck className="h-3.5 w-3.5 text-brand-600" />
                          </div>
                        ) : (
                          <span className="text-slate-400 italic">None assigned</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono">
                        <div className="font-bold text-slate-900">₹{b.amount ?? b.totalAmount ?? 250}</div>
                        {promoWaived ? (
                          <div className="text-[10px] text-amber-700 font-bold">
                            MADADDO (₹0 booking fee)
                          </div>
                        ) : (
                          <div className="text-[10px] text-brand-600">
                            ₹{bookingFeeDisplay} booking fee
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`badge text-[10px] font-bold ${
                            b.status === 'assigned' || b.status === 'accepted'
                              ? 'bg-emerald-100 text-emerald-800'
                              : b.status === 'manual_needed'
                              ? 'bg-rose-100 text-rose-800 animate-pulse'
                              : b.status === 'searching_helper'
                              ? 'bg-amber-100 text-amber-800 animate-pulse'
                              : b.status === 'completed'
                              ? 'bg-slate-100 text-slate-700'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {b.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {b.status !== 'completed' && b.status !== 'cancelled' && (
                            <button
                              onClick={async () => {
                                const prevBooking = b;
                                const nowIso = new Date().toISOString();
                                const updated: Booking = { ...b, status: 'completed', completedAt: nowIso, updatedAt: nowIso };
                                updateBooking(updated);
                                if (isSupabaseConfigured && supabase && /^[0-9a-f-]{36}$/i.test(b.id)) {
                                  const { error } = await supabase
                                    .from('bookings')
                                    .update({ status: 'completed', completed_at: nowIso, updated_at: nowIso })
                                    .eq('id', b.id);
                                  if (error) {
                                    updateBooking(prevBooking);
                                    showToast(`Could not mark booking completed: ${error.message}`, 'error');
                                  }
                                }
                              }}
                              className="btn py-1 px-2 text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 rounded-lg"
                            >
                              Mark Done
                            </button>
                          )}
                          {b.status !== 'cancelled' && b.status !== 'completed' && (
                            <button
                              onClick={async () => {
                                if (!confirm(`Cancel booking ${b.id}?`)) return;
                                const prevBooking = b;
                                const nowIso = new Date().toISOString();
                                const updated: Booking = { ...b, status: 'cancelled', updatedAt: nowIso };
                                updateBooking(updated);
                                if (isSupabaseConfigured && supabase && /^[0-9a-f-]{36}$/i.test(b.id)) {
                                  const { error } = await supabase
                                    .from('bookings')
                                    .update({ status: 'cancelled', updated_at: nowIso })
                                    .eq('id', b.id);
                                  if (error) {
                                    updateBooking(prevBooking);
                                    showToast(`Could not cancel booking: ${error.message}`, 'error');
                                  }
                                }
                              }}
                              className="btn py-1 px-2 text-[10px] font-bold bg-slate-50 text-rose-600 border border-rose-200 hover:bg-rose-50 rounded-lg"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      </td>
                  </tr>
                  );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 4: HELPERS MANAGER                                               */}
      {/* ==================================================================== */}
      {activeTab === 'workers' && (
        <div className="mt-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search helper name, area..."
                  value={workerSearch}
                  onChange={(e) => setWorkerSearch(e.target.value)}
                  className="input pl-9 py-2 text-xs"
                />
              </div>

              <select
                value={workerFilterCategory}
                onChange={(e) => setWorkerFilterCategory(e.target.value)}
                className="input py-2 text-xs bg-white"
              >
                <option value="all">All Service Categories</option>
                {SERVICES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              <button
                onClick={handleRefreshHelpers}
                disabled={refreshingHelpers}
                className="btn py-2 px-3 text-xs font-bold rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center gap-1.5 shadow-sm transition-all cursor-pointer disabled:opacity-50"
                title="Refresh helpers directly from Supabase"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshingHelpers ? 'animate-spin text-brand-600' : 'text-slate-500'}`} />
                <span>{refreshingHelpers ? 'Refreshing...' : 'Refresh'}</span>
              </button>

              <button
                onClick={() => setShowAddWorkerModal(true)}
                className="btn-primary py-2 px-4 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 shadow-soft"
              >
                <PlusCircle className="h-4 w-4" />
                <span>+ Add Helper Manually</span>
              </button>
            </div>
          </div>

          {/* Helpers Roster Table */}
          <div className="card overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Helper</th>
                  <th className="px-4 py-3">Category &amp; Areas</th>
                  <th className="px-4 py-3">Performance Stats</th>
                  <th className="px-4 py-3">KYC Status &amp; Reviewed</th>
                  <th className="px-4 py-3">Online / Account</th>
                  <th className="px-4 py-3 text-right">Admin Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredWorkers.map((w) => {
                  const isVer = w.verification_status === 'verified' && (w.verified === true || w.is_verified === true);
                  const isOnline = !w.is_suspended && (w.online || w.is_online);
                  const stats = getHelperStatsSummary(w);
                  const verStatusLabel = isVer
                    ? 'Approved'
                    : w.verification_status === 'pending'
                    ? 'Pending'
                    : w.verification_status === 'rejected'
                    ? 'Rejected'
                    : 'Unsubmitted';
                  const reviewedAtFormatted = w.kyc_reviewed_at
                    ? new Date(w.kyc_reviewed_at).toLocaleString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : null;

                  return (
                    <tr
                      key={w.id}
                      className={`transition-colors ${
                        w.is_suspended
                          ? 'bg-rose-50/40'
                          : w.is_test
                          ? 'bg-violet-50/35'
                          : 'hover:bg-slate-50/70'
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${
                              w.avatarColor || 'bg-brand-600'
                            } text-white font-bold text-xs`}
                          >
                            {w.name.charAt(0)}
                          </div>
                          <div>
                            <div className="font-bold text-slate-900 flex flex-wrap items-center gap-1">
                              <span>{w.name}</span>
                              {isVer && <BadgeCheck className="h-3.5 w-3.5 text-brand-600" />}
                              {w.is_suspended && (
                                <span className="badge bg-rose-600 text-white text-[9px] font-black uppercase">
                                  Suspended
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => handleToggleHelperIsTest(w)}
                                className={`badge text-[9px] font-black cursor-pointer ${
                                  w.is_test
                                    ? 'bg-violet-600 text-white'
                                    : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                                }`}
                                title="Toggle is_test flag (test helpers remain visible in Admin for manual review/deletion)"
                              >
                                {w.is_test ? 'TEST' : 'Mark Test'}
                              </button>
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono flex flex-wrap items-center gap-1.5 mt-0.5">
                              <span>
                                {w.phone
                                  ? revealedPhoneMap[`wk_${w.id}`]
                                    ? w.phone
                                    : maskPhoneNumber(w.phone)
                                  : 'No phone'}
                              </span>
                              {w.phone && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleRevealAdminPhone(`wk_${w.id}`, 'helpers_manager', w.id)}
                                  className="inline-flex items-center gap-0.5 rounded border border-slate-200 bg-white px-1 py-0.5 text-[9px] font-sans font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                                >
                                  {revealedPhoneMap[`wk_${w.id}`] ? <EyeOff className="h-2.5 w-2.5" /> : <Eye className="h-2.5 w-2.5" />}
                                  <span>{revealedPhoneMap[`wk_${w.id}`] ? 'Hide' : 'Reveal'}</span>
                                </button>
                              )}
                              <span>• Rate Card (0% cut) • {w.lead_tokens_balance ?? 0} Credits</span>
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">
                          {SERVICE_LABELS[w.service] || w.service}
                        </div>
                        {(() => {
                          const primaryAreaDisplay = toTitleCase(w.primary_area || w.area || 'Deoria', 'Deoria');
                          const uniqueAreas = normalizeUniqueAreas(w.serviceable_areas, primaryAreaDisplay);
                          const secondaryAreas = uniqueAreas.filter(
                            (a) => a.toLowerCase() !== primaryAreaDisplay.toLowerCase()
                          );
                          return (
                            <>
                              <div className="text-[11px] text-slate-700 font-semibold">
                                {primaryAreaDisplay}
                              </div>
                              {secondaryAreas.length > 0 && (
                                <div className="text-[10px] text-slate-500 truncate max-w-[190px]">
                                  Also covers: {secondaryAreas.join(', ')}
                                </div>
                              )}
                            </>
                          );
                        })()}
                      </td>

                      {/* Per-Helper Stats: Completed Jobs, Timeouts, Cancellations, Rating (>= 3 reviews only) */}
                      <td className="px-4 py-3">
                        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                          <span className="text-slate-600">
                            Completed: <strong className="text-slate-900">{stats.completedJobs}</strong>
                          </span>
                          <span className="text-slate-600">
                            Rating:{' '}
                            <strong className={stats.reviewsCount >= 3 ? 'text-amber-700' : 'text-slate-500'}>
                              {stats.ratingLabel}
                            </strong>
                          </span>
                          <span className="text-slate-600">
                            Timeouts: <strong className="text-amber-700">{stats.timeouts}</strong>
                          </span>
                          <span className="text-slate-600">
                            Cancelled: <strong className="text-rose-700">{stats.cancellations}</strong>
                          </span>
                        </div>
                      </td>

                      {/* Verification Status + Reviewer Timestamp (opens Aadhaar KYC Review — never bypasses checklist) */}
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('aadhaar');
                            showToast(`Review documents & checklist for ${w.name} in Aadhaar KYC Review.`, 'info');
                          }}
                          title="Open Aadhaar KYC Review to inspect documents & verify checklist"
                          className={`badge cursor-pointer px-2.5 py-1 text-[10px] font-bold ${
                            verStatusLabel === 'Approved'
                              ? 'bg-emerald-100 text-emerald-800'
                              : verStatusLabel === 'Rejected'
                              ? 'bg-rose-100 text-rose-800'
                              : verStatusLabel === 'Pending'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {verStatusLabel}
                        </button>
                        <div className="mt-1 text-[10px] text-slate-500">
                          {reviewedAtFormatted ? `Reviewed: ${reviewedAtFormatted}` : 'Not reviewed yet'}
                        </div>
                      </td>

                      {/* Online & Force Offline */}
                      <td className="px-4 py-3">
                        <div className="flex flex-col items-start gap-1">
                          <button
                            disabled={Boolean(w.is_suspended)}
                            onClick={() => toggleWorkerOnline(w.id)}
                            className={`badge px-2.5 py-1 text-[10px] font-bold ${
                              w.is_suspended ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                            } ${
                              isOnline
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full mr-1.5 inline-block ${
                                isOnline ? 'bg-emerald-600 animate-pulse' : 'bg-slate-400'
                              }`}
                            />
                            {isOnline ? 'Online' : 'Offline'}
                          </button>

                          {isOnline && (
                            <button
                              type="button"
                              disabled={forcingOfflineId === w.id}
                              onClick={() => handleForceHelperOffline(w)}
                              className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 hover:underline cursor-pointer"
                            >
                              <PowerOff className="h-3 w-3" />
                              <span>{forcingOfflineId === w.id ? 'Updating...' : 'Force Offline'}</span>
                            </button>
                          )}
                        </div>
                      </td>

                      {/* Actions (Account Moderation clearly separated from Permanent Removal Danger Zone) */}
                      <td className="px-4 py-3 text-right">
                        <div className="flex flex-col items-end gap-2">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingWorker(w)}
                              className="btn py-1 px-2 text-[10px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Edit className="h-3 w-3" />
                              <span>Edit Cat/Area</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openHelperLedgerModal(w)}
                              className="btn py-1 px-2 text-[10px] font-bold bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Coins className="h-3 w-3" />
                              <span>Ledger / Credits</span>
                            </button>
                            <button
                              type="button"
                              disabled={suspendingWorkerId === w.id}
                              onClick={() => openSuspendModal(w)}
                              className={`btn py-1 px-2 text-[10px] font-bold rounded-lg inline-flex items-center gap-1 cursor-pointer ${
                                w.is_suspended
                                  ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200'
                                  : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200'
                              }`}
                            >
                              {w.is_suspended ? (
                                <>
                                  <Unlock className="h-3 w-3" />
                                  <span>Unsuspend</span>
                                </>
                              ) : (
                                <>
                                  <Ban className="h-3 w-3" />
                                  <span>Suspend</span>
                                </>
                              )}
                            </button>
                          </div>

                          {/* Destructive Action Separated */}
                          <div className="pt-1.5 border-t border-slate-200/80 flex items-center justify-end gap-1.5 w-full">
                            <span className="text-[9px] font-bold uppercase tracking-wider text-rose-500">
                              Danger Zone
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteAcknowledged(false);
                                setDeletingWorker(w);
                              }}
                              className="btn py-1 px-2 text-[10px] font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 rounded-lg inline-flex items-center gap-1 transition-colors cursor-pointer"
                              title="Permanently delete helper & purge KYC documents"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>Permanent Remove</span>
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 5: SERVICES & BANNERS                                            */}
      {/* ==================================================================== */}
      {activeTab === 'services_banners' && (
        <div className="mt-6 space-y-8">
          {/* SECTION 1: HOMEPAGE PROMOTIONAL CAROUSEL BANNERS */}
          <div className="card p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-display text-base font-extrabold text-slate-900">
                  Homepage Promotional Carousel Banners
                </h3>
                <p className="text-xs text-slate-500">
                  Manage active banner slides, real promo codes (<code className="font-mono">MADADDO</code>), and CTA triggers
                </p>
              </div>
              <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full">
                Legacy Cook package banner archived while Home Cook is Coming Soon
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {banners.map((b) => {
                const linkedPromo = resolvePromoForBanner(b);
                return (
                  <div
                    key={b.id}
                    className={`p-4 rounded-2xl border-2 transition-all ${
                      b.active ? 'border-brand-300 bg-brand-50/20' : 'border-slate-200 bg-slate-50 opacity-60'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="badge bg-slate-900 text-white font-black text-[10px]">
                        {b.label}
                      </span>
                      <button
                        onClick={() =>
                          setBanners((prev) =>
                            prev.map((x) => (x.id === b.id ? { ...x, active: !x.active } : x))
                          )
                        }
                        className={`badge text-[10px] font-bold cursor-pointer ${
                          b.active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {b.active ? 'Active' : 'Disabled'}
                      </button>
                    </div>

                    <h4 className="font-bold text-slate-900 text-sm mt-2">{b.title}</h4>
                    <p className="text-xs text-slate-500 mt-0.5">{b.subtitle}</p>

                    <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                      {linkedPromo ? (
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono font-black text-[11px] ${
                            linkedPromo.is_active
                              ? 'bg-violet-100 text-violet-900'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          <Tag className="h-3 w-3" />
                          {linkedPromo.code}
                          {!linkedPromo.is_active ? ' (Paused)' : ''}
                        </span>
                      ) : (
                        <span className="text-[11px] font-medium text-slate-400">
                          Informational CTA (no linked promo_code_id)
                        </span>
                      )}
                      <button
                        onClick={() => setEditingBanner(b)}
                        className="text-xs font-bold text-slate-700 hover:text-brand-600 underline cursor-pointer"
                      >
                        Edit Content
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* SECTION 1B: DATABASE-BACKED PROMO CODES (public.promo_codes) */}
          <div className="card p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-display text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <Tag className="h-4 w-4 text-violet-600" />
                  Promo Codes (<code className="font-mono text-xs">public.promo_codes</code>)
                </h3>
                <p className="text-xs text-slate-500">
                  Manage discount types, usage caps, active windows, and banner links without hardcoded promo strings.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={loadPromoCodes}
                  disabled={loadingPromoCodes}
                  className="btn-ghost text-xs py-1.5 px-3 border border-slate-200 flex items-center gap-1.5"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingPromoCodes ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={openNewPromoModal}
                  className="btn-primary text-xs py-1.5 px-3.5 flex items-center gap-1.5 font-bold"
                >
                  <PlusCircle className="h-3.5 w-3.5" />
                  New Promo Code
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {promoCodes.map((promo) => {
                const linkedCount = banners.filter((b) => b.promo_code_id === promo.id).length;
                const discountLabel =
                  promo.discount_type === 'full_waiver'
                    ? '100% Booking Fee Waiver'
                    : promo.discount_type === 'flat'
                    ? `₹${promo.discount_value} Flat Off`
                    : `${promo.discount_value}% Off Fee`;

                return (
                  <div
                    key={promo.id}
                    className={`rounded-2xl border p-4 space-y-2.5 transition-all ${
                      promo.is_active
                        ? 'border-violet-200 bg-violet-50/20'
                        : 'border-slate-200 bg-slate-50/80 opacity-75'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="rounded-lg bg-violet-900 px-2.5 py-1 font-mono text-xs font-black text-white">
                          {promo.code}
                        </span>
                        <span className="text-xs font-bold text-slate-700">{discountLabel}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleTogglePromoActive(promo)}
                          disabled={togglingPromoId === promo.id}
                          className={`badge text-[10px] font-bold cursor-pointer ${
                            promo.is_active
                              ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                              : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                          }`}
                        >
                          {togglingPromoId === promo.id
                            ? 'Saving...'
                            : promo.is_active
                            ? 'Active'
                            : 'Paused'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditPromoModal(promo)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:text-brand-700 hover:border-brand-300"
                        >
                          Edit
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px] text-slate-600 pt-1">
                      <div>
                        <span className="text-slate-400 block">Per Account</span>
                        <strong className="text-slate-800">{promo.per_account_limit}x</strong>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Max Total Uses</span>
                        <strong className="text-slate-800">
                          {promo.max_total_uses !== null ? promo.max_total_uses : 'Unlimited'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Linked Banners</span>
                        <strong className="text-slate-800">{linkedCount}</strong>
                      </div>
                      <div className="col-span-2 sm:col-span-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
                        <span>
                          Starts:{' '}
                          <strong className="text-slate-700">
                            {new Date(promo.starts_at).toLocaleDateString('en-IN')}
                          </strong>
                        </span>
                        <span>
                          Expires:{' '}
                          <strong className="text-slate-700">
                            {promo.expires_at
                              ? new Date(promo.expires_at).toLocaleDateString('en-IN')
                              : 'No expiry'}
                          </strong>
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* SECTION 2: THREE-STATE SERVICE CATEGORIES & AUDITED PRICING */}
          <div className="card p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-display text-base font-extrabold text-slate-900">
                  Service Categories &amp; Audited Pricing Controls
                </h3>
                <p className="text-xs text-slate-500">
                  Set each category as <strong>Live</strong>, <strong>Coming Soon</strong> (matches customer "Launching Soon"), or <strong>Hidden</strong>, and save price updates with an audit log entry.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                <span className="badge bg-emerald-100 text-emerald-800">Live</span>
                <span className="badge bg-amber-100 text-amber-800">Coming Soon</span>
                <span className="badge bg-slate-200 text-slate-700">Hidden</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {SERVICES.map((srv) => {
                const status = serviceStatuses[srv.id] || 'coming_soon';
                const savedPrice = Number(savedServicePricing[srv.id] ?? srv.startingPrice ?? 200);
                const draftPrice = Number(draftServicePricing[srv.id] ?? savedPrice);
                const isPriceDirty = draftPrice !== savedPrice;

                return (
                  <div
                    key={srv.id}
                    className={`p-4 rounded-2xl border-2 space-y-3 transition-all ${
                      status === 'live'
                        ? 'border-emerald-200 bg-emerald-50/20'
                        : status === 'coming_soon'
                        ? 'border-amber-200 bg-amber-50/20'
                        : 'border-slate-200 bg-slate-50 opacity-75'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="font-bold text-slate-900 text-sm leading-snug">{srv.title}</h4>
                      <span
                        className={`badge text-[10px] font-bold shrink-0 ${
                          status === 'live'
                            ? 'bg-emerald-100 text-emerald-800'
                            : status === 'coming_soon'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {status === 'live'
                          ? 'Live'
                          : status === 'coming_soon'
                          ? 'Coming Soon'
                          : 'Hidden'}
                      </span>
                    </div>

                    <p className="text-[11px] text-slate-500 line-clamp-2">{srv.description}</p>

                    {/* 3-State Status Switcher */}
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                        Category Status
                      </span>
                      <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-xl">
                        {(
                          [
                            ['live', 'Live'],
                            ['coming_soon', 'Soon'],
                            ['hidden', 'Hidden'],
                          ] as const
                        ).map(([stKey, stLabel]) => (
                          <button
                            key={stKey}
                            type="button"
                            disabled={savingStatusId === srv.id}
                            onClick={() => handleChangeServiceStatus(srv.id, srv.title, stKey)}
                            className={`py-1 px-1.5 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                              status === stKey
                                ? stKey === 'live'
                                  ? 'bg-emerald-600 text-white shadow-2xs'
                                  : stKey === 'coming_soon'
                                  ? 'bg-amber-500 text-slate-950 shadow-2xs'
                                  : 'bg-slate-700 text-white shadow-2xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {stLabel}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Explicit Audited Base Price Editor */}
                    <div className="pt-2 border-t border-slate-200/70 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-500 font-semibold">
                          Base Price (Saved: ₹{savedPrice})
                        </span>
                        <div className="flex items-center gap-1">
                          <span className="text-xs font-bold text-slate-700">₹</span>
                          <input
                            type="number"
                            min={49}
                            value={Number.isNaN(draftPrice) ? '' : draftPrice}
                            onChange={(e) =>
                              setDraftServicePricing((prev) => ({
                                ...prev,
                                [srv.id]: Number(e.target.value),
                              }))
                            }
                            aria-label={`Base price for ${srv.title}`}
                            className="input py-1 px-2 w-20 text-xs font-bold font-mono text-right bg-white"
                          />
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={!isPriceDirty || savingPriceId === srv.id || draftPrice < 49}
                        onClick={() => handleSaveServicePrice(srv.id, srv.title)}
                        className={`w-full py-1.5 px-3 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                          isPriceDirty
                            ? 'bg-slate-900 hover:bg-slate-800 text-white shadow-xs'
                            : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>
                          {savingPriceId === srv.id
                            ? 'Saving & Logging...'
                            : isPriceDirty
                            ? 'Save Price'
                            : 'Price Saved'}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB: AADHAAR KYC DOCUMENT REVIEW                                     */}
      {/* ==================================================================== */}
      {activeTab === 'aadhaar' && (
        <div className="mt-6">
          <AdminVerificationPanel onPendingCountChange={setPendingKycCount} />
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB: CUSTOMERS DIRECTORY & ABUSE BLOCKING                            */}
      {/* ==================================================================== */}
      {activeTab === 'customers' && (
        <AdminDisputesAndCustomersView
          bookings={bookings}
          adminId={currentUser?.id}
          adminEmail={currentUser?.email}
          showToast={showToast}
          mode="customers"
          onOpenReworkCountChange={setOpenReworkCount}
        />
      )}

      {/* ==================================================================== */}
      {/* TAB: WAITLIST DEMAND EXPLORER                                        */}
      {/* ==================================================================== */}
      {activeTab === 'waitlist' && (
        <AdminWaitlistDemandView
          adminId={currentUser?.id}
          adminEmail={currentUser?.email}
          showToast={showToast}
          onNewCountChange={setNewWaitlistCount}
        />
      )}

      {/* ==================================================================== */}
      {/* TAB: PROMO REDEMPTIONS & PAYMENT RECONCILIATION                      */}
      {/* ==================================================================== */}
      {activeTab === 'promos_payments' && (
        <AdminPromoPaymentsView
          bookings={bookings}
          adminId={currentUser?.id}
          adminEmail={currentUser?.email}
        />
      )}

      {/* ==================================================================== */}
      {/* TAB: 48-HOUR RE-WORK & DISPUTES TRACKER                              */}
      {/* ==================================================================== */}
      {activeTab === 'rework' && (
        <AdminDisputesAndCustomersView
          bookings={bookings}
          adminId={currentUser?.id}
          adminEmail={currentUser?.email}
          showToast={showToast}
          mode="rework"
          onOpenReworkCountChange={setOpenReworkCount}
        />
      )}

      {/* ==================================================================== */}
      {/* MODAL: EDIT HELPER CATEGORY, AREAS & RATE                            */}
      {/* ==================================================================== */}
      {editingWorker && (
        <Modal
          open={!!editingWorker}
          onClose={() => setEditingWorker(null)}
          title={`Edit Category & Areas — ${editingWorker.name}`}
        >
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Service Category:
                </label>
                <select
                  value={editingWorker.service_category || editingWorker.service || 'cook'}
                  onChange={(e) =>
                    setEditingWorker({
                      ...editingWorker,
                      service: e.target.value as ServiceId,
                      service_category: e.target.value,
                    })
                  }
                  className="input text-xs"
                >
                  {SERVICES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Rate Card Base (₹):
                </label>
                <input
                  type="number"
                  min={99}
                  value={editingWorker.pricePerVisit || 200}
                  onChange={(e) =>
                    setEditingWorker({
                      ...editingWorker,
                      pricePerVisit: Number(e.target.value),
                    })
                  }
                  className="input text-xs"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">
                Primary Base Operating Area (Mohalla):
              </label>
              <select
                value={editingWorker.primary_area || editingWorker.area || 'Raghav Nagar'}
                onChange={(e) =>
                  setEditingWorker({
                    ...editingWorker,
                    primary_area: e.target.value,
                    area: e.target.value,
                  })
                }
                className="input text-xs"
              >
                {DEORIA_LOCALITIES.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">
                Serviceable Localities in Deoria:
              </label>
              <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto p-2 border border-slate-200 rounded-xl bg-slate-50 text-xs">
                {DEORIA_LOCALITIES.map((loc) => {
                  const currentAreas = editingWorker.serviceable_areas || [editingWorker.area || 'Deoria'];
                  const isChecked = currentAreas.some((a) => a.toLowerCase() === loc.toLowerCase());

                  return (
                    <label key={loc} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setEditingWorker({
                              ...editingWorker,
                              serviceable_areas: [...currentAreas, loc],
                            });
                          } else {
                            setEditingWorker({
                              ...editingWorker,
                              serviceable_areas: currentAreas.filter(
                                (a) => a.toLowerCase() !== loc.toLowerCase()
                              ),
                            });
                          }
                        }}
                        className="rounded text-brand-600 focus:ring-brand-500 h-3.5 w-3.5"
                      />
                      <span>{loc}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="pt-3 flex justify-end gap-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditingWorker(null)}
                className="btn-ghost text-xs py-2 px-4"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveWorkerAreas}
                className="btn-primary text-xs py-2 px-5 font-bold"
              >
                Save Category &amp; Area Settings
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* ==================================================================== */}
      {/* MODAL: HELPER TOKEN LEDGER & AUDITED CREDIT ADJUSTMENT               */}
      {/* ==================================================================== */}
      {ledgerModalWorker && (
        <Modal
          open={!!ledgerModalWorker}
          onClose={() => {
            if (!savingCreditAdjust) setLedgerModalWorker(null);
          }}
          title={`Token Ledger & Credits — ${ledgerModalWorker.name}`}
          maxWidth="max-w-md"
        >
          <div className="space-y-4">
            <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-sky-800">
                  Current Lead Token Balance
                </p>
                <p className="font-display text-2xl font-black text-slate-900 mt-0.5">
                  {ledgerModalLoading
                    ? 'Loading...'
                    : `${ledgerModalSummary?.balance ?? ledgerModalWorker.lead_tokens_balance ?? 0} Credits`}
                </p>
              </div>
              <div className="text-right text-xs text-slate-600">
                <div>Accepted: <strong>{ledgerModalSummary?.totalLeadsAccepted ?? 0}</strong></div>
                <div>Used This Month: <strong>{ledgerModalSummary?.usedThisMonth ?? 0}</strong></div>
              </div>
            </div>

            {/* Audited Manual Adjustment Form */}
            <form
              onSubmit={handleSubmitCreditAdjustment}
              className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3"
            >
              <h4 className="text-xs font-extrabold text-slate-900 uppercase tracking-wide">
                Manual Credit Adjustment (Logged to token_ledger &amp; admin_audit_logs)
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Credit Delta (+/-) *
                  </label>
                  <input
                    type="number"
                    step={1}
                    value={creditAdjustDelta}
                    onChange={(e) => setCreditAdjustDelta(e.target.value)}
                    placeholder="e.g. 5 or -2"
                    className="input text-xs py-2 font-mono font-bold"
                    required
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Mandatory Adjustment Reason *
                  </label>
                  <input
                    type="text"
                    value={creditAdjustReason}
                    onChange={(e) => setCreditAdjustReason(e.target.value)}
                    placeholder="e.g. Goodwill refund for customer no-show"
                    className="input text-xs py-2"
                    required
                    minLength={3}
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={
                    savingCreditAdjust ||
                    !creditAdjustReason.trim() ||
                    creditAdjustReason.trim().length < 3 ||
                    !Number(creditAdjustDelta)
                  }
                  className="btn bg-slate-900 hover:bg-slate-800 text-white text-xs py-2 px-4 font-bold rounded-xl disabled:opacity-40 cursor-pointer"
                >
                  {savingCreditAdjust ? 'Applying & Auditing...' : 'Apply Credit Adjustment'}
                </button>
              </div>
            </form>

            {/* Token Ledger History */}
            <div className="space-y-2">
              <h4 className="text-xs font-extrabold text-slate-700">
                Recent <code className="font-mono">token_ledger</code> Entries
              </h4>
              {ledgerModalLoading ? (
                <div className="text-xs text-slate-500 py-4 text-center">Loading ledger history...</div>
              ) : !ledgerModalSummary || ledgerModalSummary.entries.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
                  No token_ledger rows recorded for this helper yet.
                </div>
              ) : (
                <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100 text-xs">
                  {ledgerModalSummary.entries.map((entry) => (
                    <div key={entry.id} className="px-3 py-2 flex items-center justify-between gap-2 bg-white">
                      <div className="min-w-0">
                        <span className="font-mono font-bold text-slate-800">{entry.reason}</span>
                        {entry.booking_id && (
                          <p className="text-[10px] text-slate-500 truncate">
                            Ref: {entry.booking_id}
                          </p>
                        )}
                        <p className="text-[10px] text-slate-400">
                          {new Date(entry.created_at).toLocaleString('en-IN')}
                        </p>
                      </div>
                      <span
                        className={`font-mono font-black text-sm shrink-0 ${
                          entry.delta > 0 ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {entry.delta > 0 ? `+${entry.delta}` : entry.delta}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* ==================================================================== */}
      {/* MODAL: ADD HELPER MANUALLY                                           */}
      {/* ==================================================================== */}
      {showAddWorkerModal && (
        <Modal
          open={showAddWorkerModal}
          onClose={() => setShowAddWorkerModal(false)}
          title="+ Add Service Helper Manually"
        >
          <form onSubmit={handleCreateHelper} className="space-y-3.5">
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Full Name *</label>
              <input
                type="text"
                required
                placeholder="e.g. Ramesh Kumar Prajapati"
                value={newHelper.name}
                onChange={(e) => setNewHelper({ ...newHelper, name: e.target.value })}
                className="input text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Phone Number *</label>
                <input
                  type="tel"
                  required
                  placeholder="9876543210"
                  value={newHelper.phone}
                  onChange={(e) => setNewHelper({ ...newHelper, phone: e.target.value })}
                  className="input text-xs"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Service Category</label>
                <select
                  value={newHelper.service}
                  onChange={(e) => setNewHelper({ ...newHelper, service: e.target.value })}
                  className="input text-xs"
                >
                  {SERVICES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Primary Area</label>
                <select
                  value={newHelper.primary_area}
                  onChange={(e) =>
                    setNewHelper({
                      ...newHelper,
                      primary_area: e.target.value,
                      serviceable_areas: Array.from(new Set([...newHelper.serviceable_areas, e.target.value])),
                    })
                  }
                  className="input text-xs"
                >
                  {DEORIA_LOCALITIES.map((loc) => (
                    <option key={loc} value={loc}>
                      {loc}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Rate Card Base (₹)</label>
                <input
                  type="number"
                  value={newHelper.pricePerVisit}
                  onChange={(e) => setNewHelper({ ...newHelper, pricePerVisit: Number(e.target.value) })}
                  className="input text-xs"
                />
              </div>
            </div>

            <div className="flex items-center gap-4 pt-2">
              <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={newHelper.verified}
                  onChange={(e) => setNewHelper({ ...newHelper, verified: e.target.checked })}
                  className="rounded text-brand-600 focus:ring-brand-500 h-4 w-4"
                />
                <span>KYC Verified Badge</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={newHelper.online}
                  onChange={(e) => setNewHelper({ ...newHelper, online: e.target.checked })}
                  className="rounded text-brand-600 focus:ring-brand-500 h-4 w-4"
                />
                <span>Available Online Now</span>
              </label>
            </div>

            <div className="pt-3 flex justify-end gap-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowAddWorkerModal(false)}
                className="btn-ghost text-xs py-2 px-4"
              >
                Cancel
              </button>
              <button type="submit" className="btn-primary text-xs py-2 px-5 font-bold">
                Save & Add Partner
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ==================================================================== */}
      {/* MODAL: EDIT PROMO BANNER CONTENT                                     */}
      {/* ==================================================================== */}
      {editingBanner && (
        <Modal
          open={!!editingBanner}
          onClose={() => setEditingBanner(null)}
          title={`Edit Banner — ${editingBanner.label}`}
        >
          <div className="space-y-3">
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Main Headline</label>
              <input
                type="text"
                value={editingBanner.title}
                onChange={(e) => setEditingBanner({ ...editingBanner, title: e.target.value })}
                className="input text-xs"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">Subtext / Details</label>
              <input
                type="text"
                value={editingBanner.subtitle}
                onChange={(e) => setEditingBanner({ ...editingBanner, subtitle: e.target.value })}
                className="input text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Linked Promo Code (<code className="font-mono text-[10px]">promo_code_id</code>)
                </label>
                <select
                  value={editingBanner.promo_code_id || ''}
                  onChange={(e) =>
                    setEditingBanner({
                      ...editingBanner,
                      promo_code_id: e.target.value || null,
                    })
                  }
                  className="input text-xs font-mono"
                >
                  <option value="">None (Informational CTA)</option>
                  {promoCodes.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} ({p.is_active ? 'Active' : 'Paused'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Button CTA</label>
                <input
                  type="text"
                  value={editingBanner.cta}
                  onChange={(e) => setEditingBanner({ ...editingBanner, cta: e.target.value })}
                  className="input text-xs"
                />
              </div>
            </div>

            <div className="pt-3 flex justify-end gap-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditingBanner(null)}
                className="btn-ghost text-xs py-2 px-4"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setBanners((prev) =>
                    prev.map((x) => (x.id === editingBanner.id ? editingBanner : x))
                  );
                  setEditingBanner(null);
                }}
                className="btn-primary text-xs py-2 px-5 font-bold"
              >
                Save Changes
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* ==================================================================== */}
      {/* MODAL: CREATE / EDIT DATABASE PROMO CODE (public.promo_codes)        */}
      {/* ==================================================================== */}
      {editingPromoDraft && (
        <Modal
          open={!!editingPromoDraft}
          onClose={() => !savingPromoCode && setEditingPromoDraft(null)}
          title={editingPromoDraft.id ? `Edit Promo Code — ${editingPromoDraft.code}` : 'New Promo Code'}
        >
          <form onSubmit={handleSavePromoCode} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Promo Code *
                </label>
                <input
                  type="text"
                  required
                  value={editingPromoDraft.code}
                  onChange={(e) =>
                    setEditingPromoDraft({
                      ...editingPromoDraft,
                      code: e.target.value.toUpperCase(),
                    })
                  }
                  placeholder="e.g. MADADDO"
                  className="input text-xs uppercase font-mono font-bold"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Discount Type *
                </label>
                <select
                  value={editingPromoDraft.discount_type}
                  onChange={(e) =>
                    setEditingPromoDraft({
                      ...editingPromoDraft,
                      discount_type: e.target.value as PromoDiscountType,
                      discount_value:
                        e.target.value === 'full_waiver' ? '100' : editingPromoDraft.discount_value,
                    })
                  }
                  className="input text-xs"
                >
                  <option value="full_waiver">Full Fee Waiver (100%)</option>
                  <option value="flat">Flat INR Off Booking Fee</option>
                  <option value="percentage">Percentage Off Booking Fee</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Discount Value {editingPromoDraft.discount_type === 'flat' ? '(₹)' : '(%)'}
                </label>
                <input
                  type="number"
                  min={1}
                  disabled={editingPromoDraft.discount_type === 'full_waiver'}
                  value={
                    editingPromoDraft.discount_type === 'full_waiver'
                      ? '100'
                      : editingPromoDraft.discount_value
                  }
                  onChange={(e) =>
                    setEditingPromoDraft({ ...editingPromoDraft, discount_value: e.target.value })
                  }
                  className="input text-xs disabled:bg-slate-100"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Per Account Limit *
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={editingPromoDraft.per_account_limit}
                  onChange={(e) =>
                    setEditingPromoDraft({ ...editingPromoDraft, per_account_limit: e.target.value })
                  }
                  className="input text-xs"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Max Total Uses (blank = ∞)
                </label>
                <input
                  type="number"
                  min={1}
                  value={editingPromoDraft.max_total_uses}
                  onChange={(e) =>
                    setEditingPromoDraft({ ...editingPromoDraft, max_total_uses: e.target.value })
                  }
                  placeholder="Unlimited"
                  className="input text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">Starts At *</label>
                <input
                  type="datetime-local"
                  required
                  value={editingPromoDraft.starts_at}
                  onChange={(e) =>
                    setEditingPromoDraft({ ...editingPromoDraft, starts_at: e.target.value })
                  }
                  className="input text-xs"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Expires At (optional)
                </label>
                <input
                  type="datetime-local"
                  value={editingPromoDraft.expires_at}
                  onChange={(e) =>
                    setEditingPromoDraft({ ...editingPromoDraft, expires_at: e.target.value })
                  }
                  className="input text-xs"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={editingPromoDraft.is_active}
                onChange={(e) =>
                  setEditingPromoDraft({ ...editingPromoDraft, is_active: e.target.checked })
                }
                className="h-4 w-4 accent-brand-600"
              />
              <span>Active and redeemable in checkout</span>
            </label>

            <div className="pt-3 flex justify-end gap-2 border-t border-slate-100">
              <button
                type="button"
                disabled={savingPromoCode}
                onClick={() => setEditingPromoDraft(null)}
                className="btn-ghost text-xs py-2 px-4"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingPromoCode}
                className="btn-primary text-xs py-2 px-5 font-bold"
              >
                {savingPromoCode ? 'Saving...' : 'Save Promo Code'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ==================================================================== */}
      {/* MODAL: CONFIRM SUSPEND / UNSUSPEND HELPER                            */}
      {/* ==================================================================== */}
      {suspendTargetWorker && (
        <Modal
          open={!!suspendTargetWorker}
          onClose={() => !suspendingWorkerId && setSuspendTargetWorker(null)}
          title={
            suspendTargetWorker.is_suspended
              ? `Unsuspend Helper — ${suspendTargetWorker.name}`
              : `Suspend Helper — ${suspendTargetWorker.name}`
          }
        >
          <div className="space-y-4">
            <div
              className={`rounded-2xl border p-3.5 text-xs flex items-start gap-3 ${
                suspendTargetWorker.is_suspended
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                  : 'border-amber-300 bg-amber-50 text-amber-950'
              }`}
            >
              {suspendTargetWorker.is_suspended ? (
                <Unlock className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <Ban className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
              )}
              <div>
                <p className="font-bold text-sm">
                  {suspendTargetWorker.is_suspended
                    ? `Restore dispatch eligibility for ${suspendTargetWorker.name}?`
                    : `Temporarily suspend ${suspendTargetWorker.name} and force offline?`}
                </p>
                <p className="mt-1 opacity-85 leading-relaxed">
                  {suspendTargetWorker.is_suspended
                    ? 'The helper account will become active again (stays offline until the helper goes online). This decision is written to admin_audit_logs.'
                    : 'Suspending immediately forces the helper offline and blocks new job offers without deleting KYC documents or ledger history. This action is logged to admin_audit_logs.'}
                </p>
              </div>
            </div>

            {!suspendTargetWorker.is_suspended && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Mandatory Suspension Reason *
                </label>
                <input
                  type="text"
                  value={suspendReasonInput}
                  onChange={(e) => setSuspendReasonInput(e.target.value)}
                  placeholder="e.g. Repeated no-shows / customer complaint"
                  className="input text-xs py-2"
                />
              </div>
            )}

            <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
              <button
                type="button"
                disabled={Boolean(suspendingWorkerId)}
                onClick={() => setSuspendTargetWorker(null)}
                className="btn-ghost text-xs py-2 px-4 rounded-xl"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  Boolean(suspendingWorkerId) ||
                  (!suspendTargetWorker.is_suspended && suspendReasonInput.trim().length < 3)
                }
                onClick={handleConfirmSuspendToggle}
                className={`btn text-xs py-2 px-4 font-bold rounded-xl shadow-soft flex items-center gap-1.5 disabled:opacity-40 cursor-pointer ${
                  suspendTargetWorker.is_suspended
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    : 'bg-amber-600 hover:bg-amber-500 text-white'
                }`}
              >
                {suspendingWorkerId ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : suspendTargetWorker.is_suspended ? (
                  <Unlock className="h-3.5 w-3.5" />
                ) : (
                  <Ban className="h-3.5 w-3.5" />
                )}
                <span>
                  {suspendingWorkerId
                    ? 'Updating...'
                    : suspendTargetWorker.is_suspended
                    ? 'Confirm Unsuspend'
                    : 'Confirm Suspend & Log'}
                </span>
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* ==================================================================== */}
      {/* MODAL: CONFIRM PERMANENT HELPER REMOVAL                              */}
      {/* ==================================================================== */}
      {deletingWorker && (
        <Modal
          open={!!deletingWorker}
          onClose={() => !isDeleting && setDeletingWorker(null)}
          title="Confirm Permanent Helper Removal"
        >
          <div className="space-y-4">
            <div className="flex items-start gap-3 p-3.5 bg-rose-50 border border-rose-200 rounded-2xl text-rose-950 text-xs">
              <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-sm text-rose-900">
                  Permanently remove {deletingWorker.name}? This action cannot be undone.
                </p>
                <p className="mt-1 text-slate-600 text-xs leading-relaxed">
                  All database records, KYC verifications, and partner links for this helper will be permanently removed and logged in <code className="font-mono">admin_audit_logs</code>. Consider using <strong>Suspend</strong> instead for temporary pauses.
                </p>
              </div>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">Service Category:</span>
                <span className="font-bold text-slate-900">
                  {SERVICE_LABELS[deletingWorker.service] || deletingWorker.service}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Phone:</span>
                <span className="font-mono text-slate-900">{deletingWorker.phone || 'N/A'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Primary Area:</span>
                <span className="font-semibold text-slate-900">
                  {toTitleCase(deletingWorker.primary_area || deletingWorker.area || 'Deoria', 'Deoria')}
                </span>
              </div>
            </div>

            <label className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50/50 p-3 text-xs text-rose-950 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={confirmDeleteAcknowledged}
                onChange={(e) => setConfirmDeleteAcknowledged(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded text-rose-600 focus:ring-rose-500"
              />
              <span>
                I confirm permanent deletion of <strong>{deletingWorker.name}</strong> and its KYC files (logged to <code className="font-mono">admin_audit_logs</code>).
              </span>
            </label>

            <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => {
                  setConfirmDeleteAcknowledged(false);
                  setDeletingWorker(null);
                }}
                className="btn-ghost text-xs py-2 px-4 rounded-xl"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting || !confirmDeleteAcknowledged}
                onClick={handleConfirmDeleteHelper}
                className="btn bg-rose-600 hover:bg-rose-500 text-white text-xs py-2 px-4 font-bold rounded-xl shadow-soft flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
              >
                {isDeleting ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    <span>Removing...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Yes, Permanently Remove</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal: Assign Verified Helper & Log to Audit Trail */}
      {assignModalBooking && (
        <Modal
          open={true}
          onClose={() => {
            if (assigningId !== assignModalBooking.id) {
              setAssignModalBooking(null);
            }
          }}
          title={`Assign Verified Helper • ${assignModalBooking.bookingCode || assignModalBooking.id}`}
          maxWidth="max-w-md"
        >
          {(() => {
            const eligible = getEligibleHelpersForBooking(assignModalBooking);
            const selectedHelper = eligible.find((h) => h.id === assignModalHelperId);
            const serviceLabel =
              SERVICE_LABELS[assignModalBooking.service] || assignModalBooking.service;
            return (
              <div className="space-y-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">{serviceLabel}</span>
                    <span className="font-mono font-bold text-rose-700">
                      Waiting {formatWaitingDuration(assignModalBooking.createdAt, nowTick)}
                    </span>
                  </div>
                  <p className="text-slate-600">
                    <strong>Area:</strong> {assignModalBooking.area || 'Deoria'}
                    {assignModalBooking.landmark ? ` (${assignModalBooking.landmark})` : ''} •{' '}
                    <strong>Attempts Made:</strong> {assignModalBooking.attempt_count || 3}
                  </p>
                  <p className="text-slate-600">
                    <strong>Customer:</strong> {assignModalBooking.customerName || 'Resident'}{' '}
                    {assignModalBooking.customerPhone ? `(${assignModalBooking.customerPhone})` : ''}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Select KYC-Verified Helper ({eligible.length} eligible)
                  </label>
                  <select
                    value={assignModalHelperId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAssignModalHelperId(val);
                      setSelectedHelpers((prev) => ({
                        ...prev,
                        [assignModalBooking.id]: val,
                      }));
                    }}
                    className="input w-full text-xs font-semibold py-2.5"
                  >
                    <option value="">-- Choose Verified Helper --</option>
                    {eligible.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name} ({h.primary_area || h.area || 'Deoria'}) • {SERVICE_LABELS[h.service] || h.service} •{' '}
                        {h.online || h.is_online ? 'Online' : 'Offline'}
                        {assignModalBooking.preferred_helper_id === h.id ? ' ★ Preferred' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedHelper && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-emerald-950 flex items-center gap-1.5">
                        <BadgeCheck className="h-4 w-4 text-emerald-600" />
                        {selectedHelper.name}
                      </span>
                      <span className="font-mono text-emerald-800">
                        {selectedHelper.phone || 'Verified Partner'}
                      </span>
                    </div>
                    <p className="text-emerald-800">
                      Locality: {selectedHelper.primary_area || selectedHelper.area || 'Deoria'} • Completed Jobs:{' '}
                      {selectedHelper.jobs ?? 0}
                    </p>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Dispatch / Audit Note (optional)
                  </label>
                  <input
                    type="text"
                    value={assignModalNote}
                    onChange={(e) => setAssignModalNote(e.target.value)}
                    placeholder="e.g. Confirmed availability over phone call"
                    className="input w-full text-xs py-2"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Confirming logs this assignment to <code className="font-mono">public.admin_audit_logs</code>.
                  </p>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={assigningId === assignModalBooking.id}
                    onClick={() => setAssignModalBooking(null)}
                    className="btn-ghost text-xs py-2 px-4 rounded-xl"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!assignModalHelperId || assigningId === assignModalBooking.id}
                    onClick={() =>
                      handleAssignHelperManually(
                        assignModalBooking,
                        assignModalHelperId,
                        assignModalNote
                      )
                    }
                    className="btn bg-rose-600 hover:bg-rose-500 text-white text-xs py-2 px-4 font-bold rounded-xl shadow-soft flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    {assigningId === assignModalBooking.id ? (
                      <>
                        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        <span>Assigning &amp; Logging...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        <span>Confirm &amp; Log Assignment</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })()}
        </Modal>
      )}
    </div>
  );
}
