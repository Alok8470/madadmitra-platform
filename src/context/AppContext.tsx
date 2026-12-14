import { createContext, useContext, useMemo, useState, useEffect, useCallback, useRef, type ReactNode, type Dispatch, type SetStateAction } from 'react';
import { CITIES, INITIAL_BOOKINGS } from '../data/mockData';
import { getStoredSession, saveSession, clearSession } from '../services/authService';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  fetchHelpersFromSupabase,
  createHelperInSupabase,
  updateHelperInSupabase,
  deleteHelperFromSupabase,
  setHelperVerificationInSupabase,
  mapHelperRowToWorker,
  checkHelperExistsInSupabase,
} from '../services/helperService';
import { handleHelperDeclineOrTimeout } from '../services/dispatchService';
import { refundTokenOnCustomerCancel } from '../services/tokenLedgerService';
import { fetchCustomerBookingsFromSupabase, mapDbBookingRowToBooking } from '../services/bookingService';
import type { Booking, Worker, UserProfile, UserRole, CatalogMode, VerificationStatus, ToastNotification } from '../types';

export type View = 'home' | 'worker-profile' | 'customer' | 'worker' | 'bookings' | 'admin' | 'partner-join' | 'partner-pass' | 'category' | 'wallet' | 'admin-login' | 'reset-password' | 'profile' | 'privacy-policy' | 'terms-of-service' | 'refund-policy';

const STORAGE_LIVE_WORKERS = 'madadmitra_live_workers';
const STORAGE_CATALOG_MODE = 'madadmitra_catalog_mode';

function getInitialWorkers(): Worker[] {
  try {
    const raw = localStorage.getItem(STORAGE_LIVE_WORKERS);
    const liveWorkers: Worker[] = raw ? JSON.parse(raw) : [];
    // Only return actual live partners registered through the KYC flow
    return liveWorkers.filter((w) => w.isRealPartner || w.id.startsWith('w_live_'));
  } catch {
    return [];
  }
}

function getInitialCatalogMode(): CatalogMode {
  return 'verified_only';
}

interface AppState {
  city: string;
  setCity: (c: string) => void;
  cities: string[];
  view: View;
  setView: (v: View) => void;
  selectedWorker: Worker | null;
  setSelectedWorker: (w: Worker | null) => void;
  preferredHelper: Worker | null;
  setPreferredHelper: (w: Worker | null) => void;
  selectedCategory: string | null;
  setSelectedCategory: (c: string | null) => void;
  selectedSubCategory: string | null;
  setSelectedSubCategory: (sub: string | null) => void;
  workers: Worker[];
  toggleWorkerOnline: (id: string) => void;
  toggleWorkerVerified: (id: string) => void;
  setWorkerVerified: (
    idOrPhone: string,
    verified: boolean,
    status?: VerificationStatus,
    rejectionReason?: string | null
  ) => void;
  bookings: Booking[];
  addBooking: (b: Booking) => void;
  updateBooking: (b: Booking) => void;
  cancelBooking: (id: string) => void;
  refreshBookings: () => Promise<void>;
  // worker dashboard
  freeBookingsLeft: number;
  decrementFreeBooking: () => void;
  // customer dashboard
  contractActive: boolean;
  setContractActive: (v: boolean) => void;
  workerAbsent: boolean;
  setWorkerAbsent: (v: boolean) => void;
  currentContractWorker: string;
  setContractWorker: (name: string) => void;
  // User Authentication
  currentUser: UserProfile | null;
  setCurrentUser: Dispatch<SetStateAction<UserProfile | null>>;
  logout: () => void;
  forceHelperLogout: (reason?: string) => Promise<void>;
  globalToast: ToastNotification | null;
  setGlobalToast: (t: ToastNotification | null) => void;
  showToast: (message: string, type?: 'info' | 'error' | 'success', durationMs?: number) => void;
  addWorker: (w: Worker) => void;
  updateWorker: (w: Worker) => void;
  removeWorker: (id: string) => void;
  refreshHelpers: () => Promise<void>;
  // Platform Deployment / Showcase Mode
  catalogMode: CatalogMode;
  setCatalogMode: (mode: CatalogMode) => void;
  // Global Auth Modal Controls
  authModalOpen: boolean;
  authModalRole: UserRole;
  authModalWorkerMode: 'login' | 'signup';
  openAuthModal: (role?: UserRole, mode?: 'login' | 'signup') => void;
  closeAuthModal: () => void;
}

const AppContext = createContext<AppState | null>(null);

const FREE_LIMIT = 5;

const VALID_CATEGORIES = new Set([
  'cook',
  'cleaner',
  'electrician',
  'plumber',
  'carpenter',
  'painter',
  'all-rounder',
  'tag-team',
]);

const CATEGORY_ALIASES: Record<string, string> = {
  maid: 'cleaner',
  'house-maid': 'cleaner',
  cleaning: 'cleaner',
  cleaners: 'cleaner',
  chef: 'cook',
  cooking: 'cook',
  electrical: 'electrician',
  plumbing: 'plumber',
  carpentry: 'carpenter',
  painting: 'painter',
  allrounder: 'all-rounder',
  tagteam: 'tag-team',
};

function normalizeCategorySlug(raw?: string | null): string {
  const clean = (raw || '').trim().toLowerCase();
  const mapped = CATEGORY_ALIASES[clean] || clean;
  return VALID_CATEGORIES.has(mapped) ? mapped : 'cleaner';
}

function getViewFromPathname(): View {
  if (typeof window === 'undefined') return 'home';
  const path = window.location.pathname
    .replace(/^\/+|\/+$/g, '')
    .replace(/\.html$/i, '')
    .toLowerCase();
  if (path === 'bookings') return 'bookings';
  if (path === 'worker') return 'worker';
  if (path === 'customer') return 'customer';
  if (path === 'admin') return 'admin';
  if (path === 'admin-login') return 'admin-login';
  if (path === 'partner-join') return 'partner-join';
  if (path === 'partner-pass') return 'partner-pass';
  if (path === 'category' || path.startsWith('category/')) return 'category';
  if (path === 'wallet') return 'wallet';
  if (path === 'reset-password') return 'reset-password';
  if (path === 'profile') return 'profile';
  if (path === 'privacy-policy') return 'privacy-policy';
  if (path === 'terms-of-service') return 'terms-of-service';
  if (path === 'refund-policy') return 'refund-policy';
  return 'home';
}

function getInitialCategoryFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const service = params.get('service') || params.get('category');
  if (service) return normalizeCategorySlug(service);
  const path = window.location.pathname
    .replace(/^\/+|\/+$/g, '')
    .replace(/\.html$/i, '')
    .toLowerCase();
  if (path.startsWith('category/')) {
    const slug = path.slice('category/'.length).split('/')[0];
    return normalizeCategorySlug(slug);
  }
  if (path === 'category') return 'cleaner';
  return null;
}

function getInitialSubCategoryFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const sub = params.get('sub');
  return sub ? sub.trim().toLowerCase() : null;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [city, setCity] = useState<string>('Deoria (All Areas)');
  const [view, setViewState] = useState<View>(getViewFromPathname);
  const [selectedWorker, setSelectedWorker] = useState<Worker | null>(null);
  const [preferredHelper, setPreferredHelper] = useState<Worker | null>(null);
  const [selectedCategory, setSelectedCategoryState] = useState<string | null>(getInitialCategoryFromUrl);
  const [selectedSubCategory, setSelectedSubCategoryState] = useState<string | null>(getInitialSubCategoryFromUrl);
  const selectedCategoryRef = useRef<string | null>(selectedCategory);
  const selectedSubCategoryRef = useRef<string | null>(selectedSubCategory);
  useEffect(() => {
    selectedCategoryRef.current = selectedCategory;
  }, [selectedCategory]);
  useEffect(() => {
    selectedSubCategoryRef.current = selectedSubCategory;
  }, [selectedSubCategory]);

  const setSelectedCategory = useCallback((cat: string | null) => {
    const next = cat ? normalizeCategorySlug(cat) : null;
    selectedCategoryRef.current = next;
    setSelectedCategoryState(next);
    if (typeof window !== 'undefined' && next) {
      const cleanPath = window.location.pathname.replace(/\.html$/i, '').toLowerCase();
      if (cleanPath === '/category' || cleanPath.startsWith('/category/')) {
        const sub = selectedSubCategoryRef.current;
        const nextUrl = sub
          ? `/category?service=${encodeURIComponent(next)}&sub=${encodeURIComponent(sub)}`
          : `/category?service=${encodeURIComponent(next)}`;
        if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
          window.history.replaceState(null, '', nextUrl);
        }
      }
    }
  }, []);

  const setSelectedSubCategory = useCallback((sub: string | null) => {
    const next = sub ? sub.trim().toLowerCase() : null;
    selectedSubCategoryRef.current = next;
    setSelectedSubCategoryState(next);
    if (typeof window !== 'undefined') {
      const cleanPath = window.location.pathname.replace(/\.html$/i, '').toLowerCase();
      if (cleanPath === '/category' || cleanPath.startsWith('/category/')) {
        const cat = normalizeCategorySlug(selectedCategoryRef.current);
        const nextUrl = next
          ? `/category?service=${encodeURIComponent(cat)}&sub=${encodeURIComponent(next)}`
          : `/category?service=${encodeURIComponent(cat)}`;
        if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
          window.history.replaceState(null, '', nextUrl);
        }
      }
    }
  }, []);
  const [workers, setWorkers] = useState<Worker[]>(getInitialWorkers);
  const [catalogMode, setCatalogModeState] = useState<CatalogMode>(getInitialCatalogMode);
  const [bookings, setBookings] = useState<Booking[]>(INITIAL_BOOKINGS);
  const [freeBookingsLeft, setFreeBookingsLeft] = useState<number>(FREE_LIMIT);
  const [contractActive, setContractActive] = useState<boolean>(false);
  const [workerAbsent, setWorkerAbsent] = useState<boolean>(false);
  const [currentContractWorker, setContractWorker] = useState<string>('');
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(getStoredSession);

  const currentUserRef = useRef<UserProfile | null>(currentUser);
  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  const workersRef = useRef<Worker[]>(workers);
  useEffect(() => {
    workersRef.current = workers;
  }, [workers]);

  const bookingsRef = useRef<Booking[]>(bookings);
  useEffect(() => {
    bookingsRef.current = bookings;
  }, [bookings]);

  const authEventEpochRef = useRef(0);

  // Global Toast Notification State
  const [globalToast, setGlobalToast] = useState<ToastNotification | null>(null);

  const showToast = useCallback(
    (message: string, type: 'info' | 'error' | 'success' = 'info', durationMs = 6000) => {
      setGlobalToast({ message, type });
      setTimeout(() => {
        setGlobalToast((cur) => (cur?.message === message ? null : cur));
      }, durationMs);
    },
    []
  );

  // Automatic Real-Time Logout & Session Cleanup for Helper
  const forceHelperLogout = useCallback(
    async (reason?: string) => {
      try {
        if (isSupabaseConfigured && supabase) {
          await supabase.auth.signOut();
        }
      } catch (err) {
        console.warn('Supabase auth.signOut note:', err);
      }

      clearSession();
      try {
        localStorage.removeItem(STORAGE_LIVE_WORKERS);
      } catch (e) {
        console.debug('Failed to remove local worker storage:', e);
      }

      setCurrentUser(null);
      setViewState('home');
      if (typeof window !== 'undefined' && window.location.pathname !== '/') {
        window.history.pushState(null, '', '/');
      }

      showToast(
        reason || 'Your helper account has been removed by the administrator.',
        'error',
        7000
      );
    },
    [showToast]
  );

  // Global Auth Modal state
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalRole, setAuthModalRole] = useState<UserRole>('customer');
  const [authModalWorkerMode, setAuthModalWorkerMode] = useState<'login' | 'signup'>('login');

  const openAuthModal = useCallback((role: UserRole = 'customer', mode: 'login' | 'signup' = 'login') => {
    setAuthModalRole(role);
    setAuthModalWorkerMode(mode);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
  }, []);

  const setCatalogMode = useCallback((mode: CatalogMode) => {
    setCatalogModeState(mode);
    try {
      localStorage.setItem(STORAGE_CATALOG_MODE, mode);
    } catch (e) {
      console.error('Failed to save catalog mode', e);
    }
  }, []);

  // Sync browser URL with view state
  const setView = useCallback((newView: View) => {
    setViewState(newView);
    if (typeof window !== 'undefined') {
      if (newView === 'category') {
        const cat = normalizeCategorySlug(selectedCategoryRef.current);
        selectedCategoryRef.current = cat;
        setSelectedCategoryState(cat);
        const sub = selectedSubCategoryRef.current;
        const nextUrl = sub
          ? `/category?service=${encodeURIComponent(cat)}&sub=${encodeURIComponent(sub)}`
          : `/category?service=${encodeURIComponent(cat)}`;
        if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
          window.history.pushState(null, '', nextUrl);
        }
        return;
      }
      const newPath = newView === 'home' ? '/' : `/${newView}`;
      if (window.location.pathname !== newPath || window.location.search) {
        window.history.pushState(null, '', newPath);
      }
    }
  }, []);

  // Handle browser Back / Forward buttons
  useEffect(() => {
    const handlePopState = () => {
      const nextView = getViewFromPathname();
      setViewState(nextView);
      if (nextView === 'category') {
        const nextCat = getInitialCategoryFromUrl() || 'cleaner';
        const nextSub = getInitialSubCategoryFromUrl();
        selectedCategoryRef.current = nextCat;
        selectedSubCategoryRef.current = nextSub;
        setSelectedCategoryState(nextCat);
        setSelectedSubCategoryState(nextSub);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Sync helpers with Supabase public.helpers table on mount and via Realtime
  const refreshHelpers = useCallback(async () => {
    try {
      const supaHelpers = await fetchHelpersFromSupabase();
      if (supaHelpers.length > 0) {
        setWorkers(supaHelpers);
        try {
          localStorage.setItem(STORAGE_LIVE_WORKERS, JSON.stringify(supaHelpers));
        } catch (e) {
          console.error(e);
        }
      }
    } catch (err) {
      console.warn('Could not refresh helpers from Supabase:', err);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function loadHelpersFromSupabase() {
      try {
        const supaHelpers = await fetchHelpersFromSupabase();
        if (isMounted && supaHelpers.length > 0) {
          setWorkers(supaHelpers);
          try {
            localStorage.setItem(STORAGE_LIVE_WORKERS, JSON.stringify(supaHelpers));
          } catch (e) {
            console.error(e);
          }
        }
      } catch (err) {
        console.warn('Could not load helpers from Supabase on mount:', err);
      }
    }

    loadHelpersFromSupabase();

    // Supabase Realtime channel for helpers and bookings
    if (isSupabaseConfigured && supabase) {
      const channel = supabase
        .channel('helpers_live_sync')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'helpers' },
          (payload) => {
            if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
              const mapped = mapHelperRowToWorker(payload.new);
              setWorkers((prev) => {
                const exists = prev.some((w) => w.id === mapped.id);
                const next = exists
                  ? prev.map((w) => (w.id === mapped.id ? { ...w, ...mapped } : w))
                  : [mapped, ...prev];
                try {
                  localStorage.setItem(STORAGE_LIVE_WORKERS, JSON.stringify(next));
                } catch (err) {
                  console.debug('Failed to cache live workers:', err);
                }
                return next;
              });
            } else if (payload.eventType === 'DELETE') {
              const oldRecord = (payload.old as Record<string, unknown>) || {};
              const deletedId = typeof oldRecord.id === 'string' ? oldRecord.id : undefined;
              const deletedUserId = typeof oldRecord.user_id === 'string' ? oldRecord.user_id : undefined;
              const deletedPhone = oldRecord.phone;

              const storedUser = getStoredSession();
              const activeUser = currentUserRef.current || storedUser;
              let shouldForceLogout = false;

              if (activeUser && activeUser.role === 'worker') {
                const myPhone = activeUser.phone ? activeUser.phone.replace(/\D/g, '').slice(-10) : '';
                const delPhone = deletedPhone ? String(deletedPhone).replace(/\D/g, '').slice(-10) : '';
                const targetWorker = workersRef.current.find((w) => w.id === deletedId);
                const targetWorkerPhone = targetWorker?.phone ? targetWorker.phone.replace(/\D/g, '').slice(-10) : '';

                const isMe =
                  Boolean(deletedId && (deletedId === activeUser.id || (targetWorker && targetWorker.user_id === activeUser.id))) ||
                  Boolean(deletedUserId && deletedUserId === activeUser.id) ||
                  Boolean(delPhone && myPhone && delPhone === myPhone) ||
                  Boolean(targetWorkerPhone && myPhone && targetWorkerPhone === myPhone);

                if (isMe) {
                  shouldForceLogout = true;
                }
              }

              setWorkers((prev) => {
                const next = prev.filter((w) => w.id !== deletedId);
                try {
                  localStorage.setItem(STORAGE_LIVE_WORKERS, JSON.stringify(next));
                } catch (err) {
                  console.debug('Failed to cache live workers after DELETE:', err);
                }
                return next;
              });

              if (shouldForceLogout) {
                console.warn('Realtime event: Logged-in helper record deleted by admin. Triggering real-time logout.');
                forceHelperLogout('Your helper account has been removed by the administrator.');
              }
            }
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'bookings' },
          (payload) => {
            if (payload.eventType === 'UPDATE' || payload.eventType === 'INSERT') {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const row = payload.new as Record<string, any>;
              if (!row?.id) return;
              setBookings((prev) => {
                const exists = prev.some((b) => b.id === row.id);
                if (exists) {
                  return prev.map((b) => {
                    if (b.id !== row.id) return b;
                    return {
                      ...b,
                      status: row.status || b.status,
                      workerName: row.worker_name || b.workerName,
                      workerId: row.worker_id || row.assigned_helper_id || b.workerId,
                      workerPhone: row.worker_phone || b.workerPhone,
                      assigned_helper_id: row.assigned_helper_id || b.assigned_helper_id,
                      current_offer_helper_id: row.current_offer_helper_id,
                      offer_expires_at: row.offer_expires_at ?? b.offer_expires_at,
                      attempt_count: row.attempt_count ?? b.attempt_count,
                      rejected_helper_ids: row.rejected_helper_ids ?? b.rejected_helper_ids,
                      paymentStatus: row.payment_status ?? b.paymentStatus,
                      payment_ref: row.payment_ref ?? b.payment_ref,
                      updatedAt: row.updated_at ?? b.updatedAt,
                      completedAt: row.completed_at ?? b.completedAt,
                    };
                  });
                }
                const activeUser = currentUserRef.current;
                if (
                  activeUser &&
                  (row.customer_id === activeUser.id ||
                    row.assigned_helper_id === activeUser.id ||
                    row.current_offer_helper_id === activeUser.id ||
                    activeUser.role === 'admin')
                ) {
                  return [mapDbBookingRowToBooking(row), ...prev];
                }
                return prev;
              });
            }
          }
        )
        .subscribe();

      interface BookingAssignedDetail {
        bookingId?: string;
        helper?: { id?: string; name?: string; phone?: string };
      }
      interface BookingStatusDetail {
        bookingId?: string;
        status?: Booking['status'];
        attempt_count?: number;
        current_offer_helper_id?: string | null;
        offer_expires_at?: string | null;
        rejected_helper_ids?: string[];
        helper?: { id?: string; name?: string; phone?: string };
        candidate?: { id?: string; name?: string; phone?: string };
      }

      const handleAssignedWindow = (e: Event) => {
        const detail = (e as CustomEvent<BookingAssignedDetail>)?.detail;
        if (detail?.bookingId && detail?.helper) {
          setBookings((prev) =>
            prev.map((b) =>
              b.id === detail.bookingId
                ? {
                    ...b,
                    status: 'assigned',
                    workerName: detail.helper?.name || b.workerName,
                    workerId: detail.helper?.id || b.workerId,
                    workerPhone: detail.helper?.phone || b.workerPhone,
                    assigned_helper_id: detail.helper?.id || b.assigned_helper_id,
                  }
                : b
            )
          );
        }
      };

      const handleBookingStatusUpdated = (e: Event) => {
        const detail = (e as CustomEvent<BookingStatusDetail>)?.detail;
        if (detail?.bookingId && detail?.status) {
          setBookings((prev) =>
            prev.map((b) => {
              if (b.id !== detail.bookingId) return b;
              const isConfirmed = detail.status === 'assigned' || detail.status === 'accepted';
              return {
                ...b,
                status: detail.status!,
                attempt_count: detail.attempt_count ?? b.attempt_count,
                current_offer_helper_id: detail.current_offer_helper_id !== undefined ? detail.current_offer_helper_id : b.current_offer_helper_id,
                offer_expires_at: detail.offer_expires_at !== undefined ? detail.offer_expires_at : b.offer_expires_at,
                rejected_helper_ids: detail.rejected_helper_ids ?? b.rejected_helper_ids,
                workerName: isConfirmed
                  ? (detail.helper?.name || detail.candidate?.name || b.workerName)
                  : b.workerName,
                workerId: isConfirmed
                  ? (detail.helper?.id || detail.candidate?.id || b.workerId)
                  : b.workerId,
                workerPhone: isConfirmed
                  ? (detail.helper?.phone || detail.candidate?.phone || b.workerPhone)
                  : b.workerPhone,
                assigned_helper_id: isConfirmed
                  ? (detail.helper?.id || detail.candidate?.id || b.assigned_helper_id)
                  : b.assigned_helper_id,
              };
            })
          );
        }
      };

      window.addEventListener('madadmitra:booking_assigned', handleAssignedWindow);
      window.addEventListener('madadmitra:booking_status_updated', handleBookingStatusUpdated);

      return () => {
        isMounted = false;
        supabase.removeChannel(channel);
        window.removeEventListener('madadmitra:booking_assigned', handleAssignedWindow);
        window.removeEventListener('madadmitra:booking_status_updated', handleBookingStatusUpdated);
      };
    }

    const handleAssignedWindowFallback = (e: Event) => {
      const detail = (e as CustomEvent<{ bookingId?: string; helper?: { id?: string; name?: string; phone?: string } }>)?.detail;
      if (detail?.bookingId && detail?.helper) {
        setBookings((prev) =>
          prev.map((b) =>
            b.id === detail.bookingId
              ? {
                  ...b,
                  status: 'assigned',
                  workerName: detail.helper?.name || b.workerName,
                  workerId: detail.helper?.id || b.workerId,
                  workerPhone: detail.helper?.phone || b.workerPhone,
                  assigned_helper_id: detail.helper?.id || b.assigned_helper_id,
                }
              : b
          )
        );
      }
    };

    const handleBookingStatusUpdatedFallback = (e: Event) => {
      const detail = (e as CustomEvent<{
        bookingId?: string;
        status?: Booking['status'];
        attempt_count?: number;
        current_offer_helper_id?: string | null;
        offer_expires_at?: string | null;
        rejected_helper_ids?: string[];
        helper?: { id?: string; name?: string; phone?: string };
        candidate?: { id?: string; name?: string; phone?: string };
      }>)?.detail;
      if (detail?.bookingId && detail?.status) {
        setBookings((prev) =>
          prev.map((b) => {
            if (b.id !== detail.bookingId) return b;
            const isConfirmed = detail.status === 'assigned' || detail.status === 'accepted';
            return {
              ...b,
              status: detail.status!,
              attempt_count: detail.attempt_count ?? b.attempt_count,
              current_offer_helper_id: detail.current_offer_helper_id !== undefined ? detail.current_offer_helper_id : b.current_offer_helper_id,
              offer_expires_at: detail.offer_expires_at !== undefined ? detail.offer_expires_at : b.offer_expires_at,
              rejected_helper_ids: detail.rejected_helper_ids ?? b.rejected_helper_ids,
              workerName: isConfirmed
                ? (detail.helper?.name || detail.candidate?.name || b.workerName)
                : b.workerName,
              workerId: isConfirmed
                ? (detail.helper?.id || detail.candidate?.id || b.workerId)
                : b.workerId,
              workerPhone: isConfirmed
                ? (detail.helper?.phone || detail.candidate?.phone || b.workerPhone)
                : b.workerPhone,
              assigned_helper_id: isConfirmed
                ? (detail.helper?.id || detail.candidate?.id || b.assigned_helper_id)
                : b.assigned_helper_id,
            };
          })
        );
      }
    };

    window.addEventListener('madadmitra:booking_assigned', handleAssignedWindowFallback);
    window.addEventListener('madadmitra:booking_status_updated', handleBookingStatusUpdatedFallback);

    return () => {
      isMounted = false;
      window.removeEventListener('madadmitra:booking_assigned', handleAssignedWindowFallback);
      window.removeEventListener('madadmitra:booking_status_updated', handleBookingStatusUpdatedFallback);
    };
  }, [forceHelperLogout]);

  // ── Background 2-Minute Accept Window Cascade Watcher ──
  // Ensures any 'searching_helper' booking automatically cascades to the next nearest
  // online verified helper (up to 3 attempts -> manual_needed) even if the checkout modal is closed.
  const cascadedOfferKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];

    bookings.forEach((b) => {
      if (b.status !== 'searching_helper' || !b.current_offer_helper_id || !b.offer_expires_at) {
        return;
      }
      const offerKey = `${b.id}:${b.attempt_count || 1}:${b.current_offer_helper_id}`;
      if (cascadedOfferKeysRef.current.has(offerKey)) {
        return;
      }

      const expiresAtMs = new Date(b.offer_expires_at).getTime();
      if (Number.isNaN(expiresAtMs)) return;

      const delayMs = Math.max(500, expiresAtMs - Date.now() + 1000);
      const timer = setTimeout(() => {
        if (cascadedOfferKeysRef.current.has(offerKey)) return;
        cascadedOfferKeysRef.current.add(offerKey);

        handleHelperDeclineOrTimeout(b.id, b.current_offer_helper_id!, {
          serviceCategory: b.service,
          customerArea: b.area,
          existingRejectedIds: b.rejected_helper_ids || [],
          localWorkers: workers,
          currentAttemptCount: b.attempt_count || 1,
        })
          .then((res) => {
            setBookings((prev) =>
              prev.map((curr) => {
                if (curr.id !== b.id || curr.status !== 'searching_helper') return curr;
                return {
                  ...curr,
                  status: res.status,
                  current_offer_helper_id: res.current_offer_helper_id,
                  offer_expires_at: res.offer_expires_at,
                  attempt_count: res.attempt_count,
                  rejected_helper_ids: res.rejected_helper_ids,
                };
              })
            );
          })
          .catch((err) => {
            cascadedOfferKeysRef.current.delete(offerKey);
            console.warn('Background offer timeout cascade note:', err);
          });
      }, delayMs);

      timers.push(timer);
    });

    return () => {
      timers.forEach((t) => clearTimeout(t));
    };
  }, [bookings, workers]);

  // ── Persistent Session Across Refreshes via onAuthStateChange ──
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;

    let isMounted = true;
    const pendingTimeouts: ReturnType<typeof setTimeout>[] = [];

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (!isMounted) return;
        const currentEpoch = ++authEventEpochRef.current;

        if (event === 'PASSWORD_RECOVERY') {
          setViewState('reset-password');
          if (typeof window !== 'undefined' && window.location.pathname !== '/reset-password') {
            window.history.pushState(null, '', '/reset-password');
          }
          return;
        }

        // On SIGNED_OUT or when there is no active session, immediately reset all states to null
        if (event === 'SIGNED_OUT' || !session?.user) {
          clearSession();
          if (isMounted) {
            setCurrentUser(null);
            setSelectedWorker(null);
            setWorkers((prev) => prev.filter((w) => !w.user_id));
          }
          return;
        }

        const activeUserId = session.user.id;
        const activeUserEmail = session.user.email?.toLowerCase();
        const stored = getStoredSession();
        const prevUser = currentUserRef.current;

        // 1. When user signs in or when signed-in user.id or user.email changes, clear previous user's cached profile and helper state immediately
        const isDifferentUser =
          (prevUser && (prevUser.id !== activeUserId || (prevUser.email && prevUser.email.toLowerCase() !== activeUserEmail))) ||
          (stored && (stored.id !== activeUserId || (stored.email && stored.email.toLowerCase() !== activeUserEmail)));

        if (event === 'SIGNED_IN' || isDifferentUser) {
          clearSession();
          if (isMounted) {
            setCurrentUser(null);
            setSelectedWorker(null);
            setWorkers((prev) => prev.filter((w) => !w.user_id));
          }
        }

        // NEVER synchronously await supabase database queries inside onAuthStateChange
        // callback to prevent auth lock deadlock. Always defer with setTimeout.
        const timeoutId = setTimeout(async () => {
          if (!isMounted || authEventEpochRef.current !== currentEpoch) return;

          try {
            // Strictly fetch public.profiles for the active session.user.id
            const { data: profileRow, error: profileErr } = await supabase
              .from('profiles')
              .select('*')
              .eq('id', session.user.id)
              .maybeSingle();

            if (!isMounted || authEventEpochRef.current !== currentEpoch) return;

            if (profileErr) {
              console.warn('Profile fetch note in onAuthStateChange:', profileErr.message);
            }

            // Security: Never promote admin from mutable user_metadata or startsWith('admin@')
            const appMetaRole = session.user.app_metadata?.role as UserRole | undefined;
            const resolvedRole: UserRole =
              appMetaRole === 'admin' || profileRow?.role === 'admin'
                ? 'admin'
                : (profileRow?.role as UserRole) || 'customer';

            const rawName = profileRow?.full_name;
            const metaName = session.user.user_metadata?.full_name;
            const resolvedFullName =
              rawName && rawName.toLowerCase() !== 'customer'
                ? rawName
                : metaName && metaName.toLowerCase() !== 'customer'
                ? metaName
                : resolvedRole === 'admin'
                ? 'System Admin'
                : rawName || 'MadadMitra User';

            // If DB had 'Customer' but metadata had the real name, repair DB
            if (profileRow && resolvedFullName !== rawName && resolvedFullName !== 'MadadMitra User') {
              const { error: repairErr } = await supabase
                .from('profiles')
                .update({ full_name: resolvedFullName })
                .eq('id', session.user.id);
              if (repairErr) {
                console.warn('Profile name repair note:', repairErr.message);
              }
            }

            if (!isMounted || authEventEpochRef.current !== currentEpoch) return;

            const restoredProfile: UserProfile = {
              id: session.user.id,
              email: session.user.email || profileRow?.email,
              fullName: resolvedFullName,
              phone: profileRow?.phone || session.user.user_metadata?.phone || session.user.phone || '',
              role: resolvedRole,
              city: profileRow?.city || 'Deoria',
              area: profileRow?.area || '',
              avatarUrl: profileRow?.avatar_url || '',
              upi_id: profileRow?.upi_id || '',
              createdAt: profileRow?.created_at || session.user.created_at || new Date().toISOString(),
            };

            // Strictly fetch public.helpers matching .eq('user_id', session.user.id)
            if (restoredProfile.role === 'worker') {
              const { data: helperRow, error: helperErr } = await supabase
                .from('helpers')
                .select('*')
                .eq('user_id', session.user.id)
                .maybeSingle();

              if (!isMounted || authEventEpochRef.current !== currentEpoch) return;

              if (helperErr) {
                console.warn('Helper fetch note in onAuthStateChange:', helperErr.message);
              }

              if (helperRow && isMounted) {
                restoredProfile.service = helperRow.service_category || helperRow.service;
                restoredProfile.upi_id = helperRow.upi_id || restoredProfile.upi_id || '';
                restoredProfile.kyc = {
                  aadhaarLastFour: helperRow.aadhaar_last4 || '',
                  status: helperRow.verification_status || (helperRow.is_verified ? 'verified' : 'unsubmitted'),
                };
                restoredProfile.sikkaBalance = helperRow.lead_tokens_balance || 0;

                const mapped = mapHelperRowToWorker(helperRow);
                setWorkers((prev) => {
                  const filtered = prev.filter((w) => w.id !== mapped.id && (!w.user_id || w.user_id === session.user.id));
                  return [mapped, ...filtered];
                });
              } else if (isMounted) {
                // Ensure no worker tied to another user is kept
                setWorkers((prev) => prev.filter((w) => !w.user_id || w.user_id === session.user.id));
              }
            } else {
              // Non-worker account (Admin or Customer): remove any worker mapping tied to this user
              if (isMounted) {
                setWorkers((prev) => prev.filter((w) => !w.user_id || w.user_id !== session.user.id));
              }
            }

            if (isMounted && authEventEpochRef.current === currentEpoch) {
              saveSession(restoredProfile);
              setCurrentUser(restoredProfile);
            }
          } catch (err) {
            console.warn('Error restoring profile from onAuthStateChange:', err);
          }
        }, 0);
        pendingTimeouts.push(timeoutId);
      }
    );

    return () => {
      isMounted = false;
      pendingTimeouts.forEach((id) => clearTimeout(id));
      authListener.subscription.unsubscribe();
    };
  }, []);

  const toggleWorkerOnline = useCallback((id: string) => {
    const existing = workersRef.current.find((w) => w.id === id);
    if (!existing) return;
    const prevOnline = Boolean(existing.online);
    const nextOnline = !prevOnline;

    setWorkers((prev) => {
      const updated = prev.map((w) =>
        w.id === id ? { ...w, online: nextOnline, is_online: nextOnline } : w
      );
      try {
        const liveOnly = updated.filter((x) => x.isRealPartner || x.id.startsWith('w_live_'));
        localStorage.setItem(STORAGE_LIVE_WORKERS, JSON.stringify(liveOnly));
      } catch (e) {
        console.error(e);
      }
      return updated;
    });

    updateHelperInSupabase(id, { online: nextOnline, is_online: nextOnline })
      .then((res) => {
        if (!res.success) {
          setWorkers((prev) =>
            prev.map((w) => (w.id === id ? { ...w, online: prevOnline, is_online: prevOnline } : w))
          );
          showToast(res.error || 'Could not sync helper online status.', 'error');
        }
      })
      .catch((err) => {
        console.warn(err);
      });
  }, [showToast]);

  const toggleWorkerVerified = useCallback((id: string) => {
    const existing = workersRef.current.find((w) => w.id === id);
    if (!existing) return;
    const wasVerified = existing.verification_status === 'verified' && Boolean(existing.verified || existing.is_verified);
    const nextVerified = !wasVerified;

    setWorkers((prev) => {
      const updated = prev.map((w) =>
        w.id === id
          ? {
              ...w,
              verified: nextVerified,
              is_verified: nextVerified,
              verification_status: nextVerified ? ('verified' as VerificationStatus) : ('unsubmitted' as VerificationStatus),
            }
          : w
      );
      try {
        const liveOnly = updated.filter((x) => x.isRealPartner || x.id.startsWith('w_live_'));
        localStorage.setItem(STORAGE_LIVE_WORKERS, JSON.stringify(liveOnly));
      } catch (e) {
        console.error(e);
      }
      return updated;
    });

    setHelperVerificationInSupabase(id, nextVerified ? 'verified' : 'unsubmitted').catch(console.warn);
  }, []);

  const setWorkerVerified = useCallback((
    idOrPhone: string,
    verified: boolean,
    status?: VerificationStatus,
    rejectionReason?: string | null
  ) => {
    const finalStatus: VerificationStatus = status || (verified ? 'verified' : 'unsubmitted');
    const isVer = finalStatus === 'verified' && verified;

    setWorkers((prev) => {
      const updated = prev.map((w) => {
        const matches =
          w.id === idOrPhone ||
          (w.phone && idOrPhone && w.phone.replace(/\D/g, '').endsWith(idOrPhone.replace(/\D/g, '').slice(-10))) ||
          (w.name && idOrPhone && w.name.toLowerCase() === idOrPhone.toLowerCase());
        return matches
          ? {
              ...w,
              verified: isVer,
              is_verified: isVer,
              verification_status: finalStatus,
              rejection_reason: rejectionReason || null,
              isRealPartner: isVer ? true : w.isRealPartner,
            }
          : w;
      });
      try {
        const liveOnly = updated.filter((x) => x.isRealPartner || x.id.startsWith('w_live_'));
        localStorage.setItem(STORAGE_LIVE_WORKERS, JSON.stringify(liveOnly));
      } catch (e) {
        console.error(e);
      }
      return updated;
    });

    setHelperVerificationInSupabase(idOrPhone, finalStatus, rejectionReason).catch(console.warn);
  }, []);

  const addBooking = useCallback((b: Booking) =>
    setBookings((prev) => {
      const exists = prev.some((x) => x.id === b.id);
      return exists ? prev.map((x) => (x.id === b.id ? b : x)) : [b, ...prev];
    }), []);

  const refreshBookings = useCallback(async () => {
    const uid = currentUser?.id;
    if (!uid) return;
    const dbBookings = await fetchCustomerBookingsFromSupabase(uid);
    if (dbBookings.length > 0) {
      setBookings((prev) => {
        const dbIds = new Set(dbBookings.map((b) => b.id));
        const localExtra = prev.filter((b) => !dbIds.has(b.id) && b.customerId === uid);
        return [...dbBookings, ...localExtra];
      });
    }
  }, [currentUser?.id]);

  useEffect(() => {
    refreshBookings();
  }, [refreshBookings]);

  const updateBooking = useCallback((b: Booking) =>
    setBookings((prev) => {
      const exists = prev.some((x) => x.id === b.id);
      if (exists) {
        return prev.map((x) => (x.id === b.id ? b : x));
      }
      return [b, ...prev];
    }), []);

  const cancelBooking = useCallback((id: string) => {
    const target = bookingsRef.current.find((b) => b.id === id);
    const previousStatus = target?.status;
    setBookings((prev) =>
      prev.map((b) => (b.id === id ? { ...b, status: 'cancelled' as const } : b))
    );

    if (target) {
      const wasAcceptedByHelper =
        target.status === 'accepted' ||
        target.status === 'assigned' ||
        target.status === 'in_progress';
      const helperIdToRefund = target.assigned_helper_id || target.workerId;

      if (wasAcceptedByHelper && helperIdToRefund) {
        const matchedHelper = workersRef.current.find((w) => w.id === helperIdToRefund);
        refundTokenOnCustomerCancel(
          helperIdToRefund,
          target.id,
          matchedHelper?.user_id
        ).catch(console.warn);
      }

      if (isSupabaseConfigured && supabase) {
        Promise.resolve(
          supabase
            .from('bookings')
            .update({
              status: 'cancelled',
              updated_at: new Date().toISOString(),
            })
            .eq('id', id)
        )
          .then(({ error }) => {
            if (error) {
              console.warn('Booking cancel sync warning:', error.message);
              if (previousStatus) {
                setBookings((prev) =>
                  prev.map((b) => (b.id === id ? { ...b, status: previousStatus } : b))
                );
              }
              showToast('Could not cancel booking on server. Please try again.', 'error');
            }
          })
          .catch((err: unknown) => {
            console.warn('Booking cancel exception:', err);
            if (previousStatus) {
              setBookings((prev) =>
                prev.map((b) => (b.id === id ? { ...b, status: previousStatus } : b))
              );
            }
            showToast('Network error while cancelling booking.', 'error');
          });
      }
    }
  }, [showToast]);

  const decrementFreeBooking = useCallback(() =>
    setFreeBookingsLeft((n) => Math.max(0, n - 1)), []);

  const addWorker = useCallback((w: Worker) => {
    const isApproved = w.verification_status === 'verified' && (w.is_verified === true || w.verified === true);
    const partnerWorker: Worker = {
      ...w,
      isRealPartner: true,
      verified: isApproved,
      is_verified: isApproved,
      verification_status: isApproved ? 'verified' : (w.verification_status || 'unsubmitted'),
    };
    setWorkers((prev) => {
      const updated = [partnerWorker, ...prev.filter((x) => x.id !== partnerWorker.id)];
      try {
        const liveOnly = updated.filter((x) => x.isRealPartner || x.id.startsWith('w_live_'));
        localStorage.setItem(STORAGE_LIVE_WORKERS, JSON.stringify(liveOnly));
      } catch (e) {
        console.error('Failed to save worker to local storage', e);
      }
      return updated;
    });

    createHelperInSupabase(partnerWorker).catch(console.warn);
  }, []);

  const updateWorker = useCallback((w: Worker) => {
    setWorkers((prev) => {
      const updated = prev.map((x) => (x.id === w.id ? { ...x, ...w } : x));
      try {
        const liveOnly = updated.filter((x) => x.isRealPartner || x.id.startsWith('w_live_'));
        localStorage.setItem(STORAGE_LIVE_WORKERS, JSON.stringify(liveOnly));
      } catch (e) {
        console.error('Failed to save worker to local storage', e);
      }
      return updated;
    });

    updateHelperInSupabase(w.id, w).catch(console.warn);
  }, []);

  const removeWorker = useCallback((id: string) => {
    setWorkers((prev) => {
      const updated = prev.filter((w) => w.id !== id);
      try {
        const liveOnly = updated.filter((x) => x.isRealPartner || x.id.startsWith('w_live_'));
        localStorage.setItem(STORAGE_LIVE_WORKERS, JSON.stringify(liveOnly));
      } catch (e) {
        console.error('Failed to update local storage after worker delete', e);
      }
      return updated;
    });

    deleteHelperFromSupabase(id).catch(console.warn);
  }, []);

  // ── Session Verification Guard on App Load & Tab Wakeup ──
  const lastWakeupVerifyRef = useRef(0);
  useEffect(() => {
    if (!currentUser || currentUser.role !== 'worker') return;

    let isSubscribed = true;
    const userToVerify = currentUser;

    const verifyCurrentSession = async () => {
      const now = Date.now();
      if (now - lastWakeupVerifyRef.current < 10000) return;
      lastWakeupVerifyRef.current = now;

      const exists = await checkHelperExistsInSupabase(userToVerify);
      if (isSubscribed && !exists) {
        console.warn('Session verification guard: Helper record not found in public.helpers.');
        await forceHelperLogout('Your helper account has been removed by the administrator.');
      }
    };

    verifyCurrentSession();

    const handleWakeup = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        verifyCurrentSession();
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleWakeup);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', handleWakeup);
    }

    return () => {
      isSubscribed = false;
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleWakeup);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', handleWakeup);
      }
    };
  }, [currentUser?.id, currentUser?.role, currentUser, forceHelperLogout]);

  const logout = useCallback(async () => {
    try {
      if (isSupabaseConfigured && supabase) {
        await supabase.auth.signOut();
      }
    } catch (err) {
      console.warn('Supabase auth.signOut note:', err);
    }
    clearSession();
    setCurrentUser(null);
    setBookings(INITIAL_BOOKINGS);
    setSelectedWorker(null);
    setWorkers((prev) => prev.filter((w) => !w.user_id));
    setView('home');
  }, [setView]);

  const value = useMemo<AppState>(
    () => ({
      city,
      setCity,
      cities: CITIES,
      view,
      setView,
      selectedWorker,
      setSelectedWorker,
      preferredHelper,
      setPreferredHelper,
      selectedCategory,
      setSelectedCategory,
      selectedSubCategory,
      setSelectedSubCategory,
      workers,
      toggleWorkerOnline,
      toggleWorkerVerified,
      setWorkerVerified,
      bookings,
      addBooking,
      updateBooking,
      cancelBooking,
      refreshBookings,
      freeBookingsLeft,
      decrementFreeBooking,
      contractActive,
      setContractActive,
      workerAbsent,
      setWorkerAbsent,
      currentContractWorker,
      setContractWorker,
      currentUser,
      setCurrentUser,
      logout,
      forceHelperLogout,
      globalToast,
      setGlobalToast,
      showToast,
      addWorker,
      updateWorker,
      removeWorker,
      refreshHelpers,
      catalogMode,
      setCatalogMode,
      authModalOpen,
      authModalRole,
      authModalWorkerMode,
      openAuthModal,
      closeAuthModal,
    }),
    [
      city,
      view,
      setView,
      selectedWorker,
      preferredHelper,
      selectedCategory,
      setSelectedCategory,
      selectedSubCategory,
      setSelectedSubCategory,
      workers,
      toggleWorkerOnline,
      toggleWorkerVerified,
      setWorkerVerified,
      bookings,
      addBooking,
      updateBooking,
      cancelBooking,
      refreshBookings,
      freeBookingsLeft,
      decrementFreeBooking,
      contractActive,
      workerAbsent,
      currentContractWorker,
      currentUser,
      logout,
      forceHelperLogout,
      globalToast,
      showToast,
      addWorker,
      updateWorker,
      removeWorker,
      refreshHelpers,
      catalogMode,
      setCatalogMode,
      authModalOpen,
      authModalRole,
      authModalWorkerMode,
      openAuthModal,
      closeAuthModal,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}