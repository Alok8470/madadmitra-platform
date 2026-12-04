import { useState, useEffect, useCallback } from 'react';
import {
  Bell,
  Gift,
  ShieldAlert,
  Users,
  Search,
  RefreshCw,
  CheckCircle2,
  Phone,
  Ban,
  Unlock,
  PlusCircle,
  Save,
  CreditCard,
  Sparkles,
  MapPin,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { SERVICE_LABELS, type ServiceId } from '../data/mockData';
import { toTitleCase } from '../utils/formatters';
import {
  fetchReworkRequestsForAdmin,
  createReworkRequest,
  updateReworkRequestStatus,
  type ReworkRequestRecord,
  type ReworkStatus,
} from '../services/reworkService';
import type { Booking, ServiceDemandLog } from '../types';

const STORAGE_DEMAND_LOGS = 'madadmitra_demand_logs';

interface AdminPromoRedemptionRow {
  id: string;
  user_id: string;
  promo_code: string;
  booking_id?: string | null;
  created_at: string;
  userName?: string;
  userPhone?: string;
}

interface AdminCustomerRow {
  id: string;
  full_name: string;
  phone: string;
  email: string;
  area: string;
  role: string;
  is_blocked: boolean;
  blocked_reason?: string | null;
  blocked_at?: string | null;
  bookingsCount: number;
  fromDb: boolean;
}

function formatShortDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// ============================================================================
// 1. WAITLIST DEMAND VIEW (Grouped by Service Category & Deoria Area)
// ============================================================================
export function AdminWaitlistDemandView({
  showToast,
}: {
  showToast: (msg: string, type?: 'info' | 'error' | 'success') => void;
}) {
  const [leads, setLeads] = useState<(ServiceDemandLog & { lead_type?: string })[]>([]);
  const [loading, setLoading] = useState(false);
  const [leadFilter, setLeadFilter] = useState<'all' | 'notify_me' | 'request_now'>('all');

  const loadDemandLeads = useCallback(async () => {
    setLoading(true);
    try {
      let localLeads: (ServiceDemandLog & { lead_type?: string })[] = [];
      try {
        const raw = localStorage.getItem(STORAGE_DEMAND_LOGS);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) localLeads = parsed;
        }
      } catch {
        // ignore localStorage read errors
      }

      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase
          .from('service_demand_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(500);

        if (!error && Array.isArray(data)) {
          const dbLeads = data as (ServiceDemandLog & { lead_type?: string })[];
          const seenKeys = new Set(
            dbLeads.map(
              (l) => `${l.phone || ''}_${l.area || ''}_${l.service_category || ''}_${l.created_at?.slice(0, 16) || ''}`
            )
          );
          const merged = [
            ...dbLeads,
            ...localLeads.filter(
              (l) =>
                !seenKeys.has(
                  `${l.phone || ''}_${l.area || ''}_${l.service_category || ''}_${l.created_at?.slice(0, 16) || ''}`
                )
            ),
          ];
          setLeads(merged);
          return;
        } else if (error) {
          console.warn('service_demand_logs admin read warning:', error.message);
        }
      }

      setLeads(localLeads);
    } catch (err) {
      console.warn('Error loading demand leads:', err);
      showToast('Could not load waitlist demand logs.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadDemandLeads();
  }, [loadDemandLeads]);

  const normalizedLeads = leads.map((l) => {
    const inferredType =
      l.lead_type || (l.service_category ? 'notify_me' : 'request_now');
    return {
      ...l,
      inferredType,
      cleanArea: toTitleCase(l.area || 'Deoria', 'Deoria'),
      categoryLabel: l.service_category
        ? SERVICE_LABELS[l.service_category as ServiceId] || toTitleCase(l.service_category)
        : 'Other / Request Now',
    };
  });

  const filteredLeads = normalizedLeads.filter((l) => {
    if (leadFilter === 'notify_me') return l.inferredType === 'notify_me';
    if (leadFilter === 'request_now') return l.inferredType === 'request_now';
    return true;
  });

  // Group by Service Category + Deoria Area
  const groupedMap = new Map<
    string,
    {
      key: string;
      categoryLabel: string;
      area: string;
      totalCount: number;
      notifyCount: number;
      requestNowCount: number;
      latestAt: string;
    }
  >();

  filteredLeads.forEach((l) => {
    const key = `${l.categoryLabel}__${l.cleanArea}`;
    const existing = groupedMap.get(key);
    if (!existing) {
      groupedMap.set(key, {
        key,
        categoryLabel: l.categoryLabel,
        area: l.cleanArea,
        totalCount: 1,
        notifyCount: l.inferredType === 'notify_me' ? 1 : 0,
        requestNowCount: l.inferredType === 'request_now' ? 1 : 0,
        latestAt: l.created_at || '',
      });
    } else {
      existing.totalCount += 1;
      if (l.inferredType === 'notify_me') existing.notifyCount += 1;
      if (l.inferredType === 'request_now') existing.requestNowCount += 1;
      if ((l.created_at || '') > existing.latestAt) {
        existing.latestAt = l.created_at || '';
      }
    }
  });

  const groupedList = Array.from(groupedMap.values()).sort(
    (a, b) => b.totalCount - a.totalCount
  );

  return (
    <div className="mt-6 space-y-6">
      <div className="card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-800">
            <Bell className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-display text-base font-extrabold text-slate-900">
              Waitlist Demand Explorer ("Notify Me" &amp; "Request Now")
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Grouped by service category &amp; Deoria mohalla to prioritize which category to launch next
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs">
            {(
              [
                ['all', `All (${normalizedLeads.length})`],
                ['notify_me', 'Notify Me'],
                ['request_now', 'Request Now'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setLeadFilter(k)}
                className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                  leadFilter === k ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={loadDemandLeads}
            disabled={loading}
            className="btn py-2 px-3 text-xs font-bold rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Grouped Demand Priority Matrix */}
      <div className="card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h4 className="font-display text-sm font-extrabold text-slate-900 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-600" />
            <span>Demand Clusters by Category &amp; Deoria Area</span>
          </h4>
          <span className="text-xs font-bold text-slate-500">
            {groupedList.length} cluster{groupedList.length === 1 ? '' : 's'}
          </span>
        </div>

        {groupedList.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-xs text-slate-500">
            No waitlist requests logged yet. When Deoria residents click "Notify Me" or "Request Now", demand clusters will rank here automatically.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Rank</th>
                  <th className="px-4 py-3">Service Category</th>
                  <th className="px-4 py-3">Deoria Area / Colony</th>
                  <th className="px-4 py-3 text-center">Notify Me</th>
                  <th className="px-4 py-3 text-center">Request Now</th>
                  <th className="px-4 py-3 text-center">Total Leads</th>
                  <th className="px-4 py-3">Latest Lead</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {groupedList.map((g, idx) => (
                  <tr key={g.key} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono font-bold text-slate-500">
                      #{idx + 1}
                    </td>
                    <td className="px-4 py-3 font-bold text-slate-900">
                      {g.categoryLabel}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-700">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-brand-600" />
                        {g.area}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center font-semibold text-amber-700">
                      {g.notifyCount}
                    </td>
                    <td className="px-4 py-3 text-center font-semibold text-brand-700">
                      {g.requestNowCount}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="badge bg-slate-900 text-white font-black text-xs px-2.5 py-0.5">
                        {g.totalCount}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {formatShortDateTime(g.latestAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recent Waitlist Submissions */}
      {filteredLeads.length > 0 && (
        <div className="card p-5 space-y-3">
          <h4 className="font-display text-sm font-extrabold text-slate-900">
            Recent Individual Waitlist Leads ({filteredLeads.length})
          </h4>
          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Phone</th>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5">Category</th>
                  <th className="px-4 py-2.5">Deoria Area</th>
                  <th className="px-4 py-2.5">Submitted At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredLeads.slice(0, 50).map((lead) => (
                  <tr key={lead.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-2.5 font-mono font-bold text-slate-800">
                      {lead.phone ? (
                        <a href={`tel:+91${lead.phone.slice(-10)}`} className="text-brand-700 hover:underline">
                          +91 {lead.phone.slice(-10)}
                        </a>
                      ) : (
                        <span className="text-slate-400">Logged-in user</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`badge text-[10px] font-bold ${
                          lead.inferredType === 'notify_me'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-brand-100 text-brand-800'
                        }`}
                      >
                        {lead.inferredType === 'notify_me' ? 'Notify Me' : 'Request Now'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-slate-800">
                      {lead.categoryLabel}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{lead.cleanArea}</td>
                    <td className="px-4 py-2.5 text-slate-500">
                      {formatShortDateTime(lead.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 2. PROMO & PAYMENTS RECONCILIATION VIEW
// ============================================================================
export function AdminPromoPaymentsView({
  bookings,
}: {
  bookings: Booking[];
}) {
  const [redemptions, setRedemptions] = useState<AdminPromoRedemptionRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [payFilter, setPayFilter] = useState<'all' | 'booking_fee_paid' | 'promo_waived' | 'pending' | 'refunded'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const loadReconciliation = useCallback(async () => {
    setLoading(true);
    try {
      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase
          .from('promo_redemptions')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(300);

        if (!error && Array.isArray(data)) {
          const userIds = Array.from(new Set(data.map((r: any) => r.user_id).filter(Boolean)));
          const profileMap = new Map<string, { full_name?: string; phone?: string }>();
          if (userIds.length > 0) {
            const { data: profilesData } = await supabase
              .from('profiles')
              .select('id, full_name, phone')
              .in('id', userIds);
            if (Array.isArray(profilesData)) {
              profilesData.forEach((p: any) => {
                profileMap.set(p.id, { full_name: p.full_name, phone: p.phone });
              });
            }
          }

          setRedemptions(
            data.map((row: any) => {
              const p = profileMap.get(row.user_id);
              const matchedBooking = bookings.find(
                (b) => b.id === row.booking_id || b.customerId === row.user_id
              );
              return {
                id: String(row.id),
                user_id: String(row.user_id),
                promo_code: String(row.promo_code || 'MADADDO'),
                booking_id: row.booking_id || null,
                created_at: String(row.created_at || ''),
                userName: p?.full_name || matchedBooking?.customerName || 'Customer',
                userPhone: p?.phone || matchedBooking?.customerPhone || '',
              };
            })
          );
          return;
        }
      }

      // Fallback from local bookings tagged as MADADDO / promo_waived
      const fallbackRows: AdminPromoRedemptionRow[] = bookings
        .filter(
          (b) =>
            b.paymentStatus === 'promo_waived' ||
            b.paymentStatus === 'zero_fee_promo' ||
            Boolean(b.notes && b.notes.toUpperCase().includes('MADADDO'))
        )
        .map((b) => ({
          id: `local_promo_${b.id}`,
          user_id: b.customerId || 'local-user',
          promo_code: 'MADADDO',
          booking_id: b.id,
          created_at: b.createdAt || b.date || '',
          userName: b.customerName || 'Customer',
          userPhone: b.customerPhone || '',
        }));
      setRedemptions(fallbackRows);
    } finally {
      setLoading(false);
    }
  }, [bookings]);

  useEffect(() => {
    loadReconciliation();
  }, [loadReconciliation]);

  const filteredBookings = bookings.filter((b) => {
    const ps = b.paymentStatus || 'pending';
    if (payFilter === 'booking_fee_paid' && ps !== 'booking_fee_paid' && ps !== 'paid' && ps !== 'paid_online') {
      return false;
    }
    if (payFilter === 'promo_waived' && ps !== 'promo_waived' && ps !== 'zero_fee_promo') {
      return false;
    }
    if (payFilter === 'pending' && ps !== 'pending') return false;
    if (payFilter === 'refunded' && ps !== 'refunded' && ps !== 'disputed') return false;

    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      b.id.toLowerCase().includes(q) ||
      (b.bookingCode || '').toLowerCase().includes(q) ||
      (b.payment_ref || '').toLowerCase().includes(q) ||
      (b.customerName || '').toLowerCase().includes(q) ||
      (b.customerPhone || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="mt-6 space-y-6">
      {/* MADADDO Promo Redemptions Table */}
      <div className="card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-800">
              <Gift className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-extrabold text-slate-900">
                Promo Redemptions Audit (<code className="font-mono">public.promo_redemptions</code>)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Strict one-per-account <strong className="text-slate-700">MADADDO</strong> usage history alongside customer &amp; booking IDs
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadReconciliation}
            disabled={loading}
            className="btn py-2 px-3 text-xs font-bold rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {redemptions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-xs text-slate-500">
            No <code className="font-mono">MADADDO</code> promo redemptions recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Promo Code</th>
                  <th className="px-4 py-3">Customer / User</th>
                  <th className="px-4 py-3">User UUID</th>
                  <th className="px-4 py-3">Linked Booking</th>
                  <th className="px-4 py-3">Redeemed At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {redemptions.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <span className="badge bg-amber-100 text-amber-900 font-mono font-black text-[11px]">
                        {r.promo_code}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">{r.userName || 'Customer'}</div>
                      {r.userPhone && (
                        <div className="text-[11px] font-mono text-slate-500">{r.userPhone}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                      {r.user_id}
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-slate-800">
                      {r.booking_id || '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {formatShortDateTime(r.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Bookings Payment Reconciliation Table */}
      <div className="card p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-800">
              <CreditCard className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-extrabold text-slate-900">
                Booking Fees &amp; <code className="font-mono">payment_ref</code> Reconciliation
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Cross-check <code className="font-mono">payment_status</code> and gateway <code className="font-mono">payment_ref</code> per booking
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs">
              {(
                [
                  ['all', 'All'],
                  ['booking_fee_paid', 'Fee Paid'],
                  ['promo_waived', 'MADADDO Waived'],
                  ['pending', 'Pending'],
                  ['refunded', 'Refunded/Disputed'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setPayFilter(k)}
                  className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                    payFilter === k ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Booking ID, payment_ref..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="input pl-9 py-2 text-xs"
              />
            </div>
          </div>
        </div>

        {filteredBookings.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-xs text-slate-500">
            No booking payment records match this filter.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Booking</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Booking Fees</th>
                  <th className="px-4 py-3">payment_status</th>
                  <th className="px-4 py-3">payment_ref</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredBookings.map((b) => {
                  const ps = b.paymentStatus || 'pending';
                  const feeVal = Math.max(0, Number(b.platform_fee ?? b.fee ?? 0));
                  return (
                    <tr key={b.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono font-bold text-slate-800">
                        <div>{b.bookingCode || b.id}</div>
                        <div className="text-[10px] font-sans font-medium text-slate-500">
                          {SERVICE_LABELS[b.service] || b.service} • {toTitleCase(b.area, 'Deoria')}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{b.customerName || 'Resident'}</div>
                        <div className="text-[11px] font-mono text-slate-500">{b.customerPhone || '—'}</div>
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-slate-900">
                        ₹{feeVal}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`badge font-mono text-[10px] font-bold ${
                            ps === 'booking_fee_paid' || ps === 'paid' || ps === 'paid_online'
                              ? 'bg-emerald-100 text-emerald-800'
                              : ps === 'promo_waived' || ps === 'zero_fee_promo'
                              ? 'bg-amber-100 text-amber-900'
                              : ps === 'refunded' || ps === 'disputed'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {ps}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-600">
                        {b.payment_ref || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 3. 48-HOUR RE-WORK / DISPUTES & CUSTOMER LOOKUP WITH BLOCK TOGGLE
// ============================================================================
export function AdminDisputesAndCustomersView({
  bookings,
  adminId,
  adminEmail,
  showToast,
}: {
  bookings: Booking[];
  adminId?: string | null;
  adminEmail?: string | null;
  showToast: (msg: string, type?: 'info' | 'error' | 'success') => void;
}) {
  // Re-work / Disputes State
  const [reworks, setReworks] = useState<ReworkRequestRecord[]>([]);
  const [loadingReworks, setLoadingReworks] = useState(false);
  const [reworkFilter, setReworkFilter] = useState<'all' | ReworkStatus>('all');
  const [reworkDraftStatus, setReworkDraftStatus] = useState<Record<string, ReworkStatus>>({});
  const [reworkDraftNotes, setReworkDraftNotes] = useState<Record<string, string>>({});
  const [savingReworkId, setSavingReworkId] = useState<string | null>(null);
  const [showAddRework, setShowAddRework] = useState(false);
  const [newReworkForm, setNewReworkForm] = useState({
    bookingId: '',
    customerName: '',
    customerPhone: '',
    area: 'Raghav Nagar',
    serviceName: 'House Maid & Cleaning',
    issueSummary: '',
  });

  // Customer Search & Block State
  const [customerPhoneQuery, setCustomerPhoneQuery] = useState('');
  const [customers, setCustomers] = useState<AdminCustomerRow[]>([]);
  const [loadingCustomers, setLoadingCustomers] = useState(false);
  const [togglingBlockId, setTogglingBlockId] = useState<string | null>(null);
  const [blockReasonById, setBlockReasonById] = useState<Record<string, string>>({});

  const loadReworks = useCallback(async () => {
    setLoadingReworks(true);
    try {
      const list = await fetchReworkRequestsForAdmin();
      setReworks(list);
      const statuses: Record<string, ReworkStatus> = {};
      const notes: Record<string, string> = {};
      list.forEach((r) => {
        statuses[r.id] = r.status;
        notes[r.id] = r.admin_notes || '';
      });
      setReworkDraftStatus(statuses);
      setReworkDraftNotes(notes);
    } finally {
      setLoadingReworks(false);
    }
  }, []);

  const loadCustomers = useCallback(async () => {
    setLoadingCustomers(true);
    try {
      const bookingCountByPhoneOrId = new Map<string, number>();
      bookings.forEach((b) => {
        if (b.customerId) {
          bookingCountByPhoneOrId.set(
            b.customerId,
            (bookingCountByPhoneOrId.get(b.customerId) || 0) + 1
          );
        }
        const digits = (b.customerPhone || '').replace(/\D/g, '').slice(-10);
        if (digits) {
          bookingCountByPhoneOrId.set(digits, (bookingCountByPhoneOrId.get(digits) || 0) + 1);
        }
      });

      const mergedRows: AdminCustomerRow[] = [];
      const seenKeys = new Set<string>();

      if (isSupabaseConfigured && supabase) {
        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .neq('role', 'admin')
          .order('created_at', { ascending: false })
          .limit(300);

        if (!error && Array.isArray(data)) {
          data.forEach((p: any) => {
            const phoneDigits = String(p.phone || '').replace(/\D/g, '').slice(-10);
            const row: AdminCustomerRow = {
              id: String(p.id),
              full_name: p.full_name || 'MadadMitra Customer',
              phone: p.phone || '',
              email: p.email || '',
              area: toTitleCase(p.area || p.city || 'Deoria', 'Deoria'),
              role: p.role || 'customer',
              is_blocked: Boolean(p.is_blocked),
              blocked_reason: p.blocked_reason || null,
              blocked_at: p.blocked_at || null,
              bookingsCount:
                bookingCountByPhoneOrId.get(String(p.id)) ||
                (phoneDigits ? bookingCountByPhoneOrId.get(phoneDigits) || 0 : 0),
              fromDb: true,
            };
            mergedRows.push(row);
            seenKeys.add(row.id);
            if (phoneDigits) seenKeys.add(phoneDigits);
          });
        }
      }

      // Include customers derived from bookings if not already in profiles list
      bookings.forEach((b) => {
        const digits = (b.customerPhone || '').replace(/\D/g, '').slice(-10);
        if ((b.customerId && seenKeys.has(b.customerId)) || (digits && seenKeys.has(digits))) {
          return;
        }
        if (!b.customerPhone && !b.customerName) return;
        const syntheticId = b.customerId || `cust_${digits || b.id}`;
        seenKeys.add(syntheticId);
        if (digits) seenKeys.add(digits);
        mergedRows.push({
          id: syntheticId,
          full_name: b.customerName || 'Deoria Resident',
          phone: b.customerPhone || '',
          email: '',
          area: toTitleCase(b.area || 'Deoria', 'Deoria'),
          role: 'customer',
          is_blocked: false,
          bookingsCount: digits ? bookingCountByPhoneOrId.get(digits) || 1 : 1,
          fromDb: false,
        });
      });

      setCustomers(mergedRows);
    } finally {
      setLoadingCustomers(false);
    }
  }, [bookings]);

  useEffect(() => {
    loadReworks();
    loadCustomers();
  }, [loadReworks, loadCustomers]);

  const handleSaveRework = async (record: ReworkRequestRecord) => {
    const nextStatus = reworkDraftStatus[record.id] || record.status;
    const nextNotes = reworkDraftNotes[record.id] ?? '';
    setSavingReworkId(record.id);
    try {
      const res = await updateReworkRequestStatus({
        id: record.id,
        status: nextStatus,
        adminNotes: nextNotes,
        adminId,
        adminEmail,
      });
      if (!res.success) {
        showToast(res.error || 'Failed to update re-work status.', 'error');
        return;
      }
      setReworks((prev) =>
        prev.map((r) =>
          r.id === record.id
            ? { ...r, status: nextStatus, admin_notes: nextNotes }
            : r
        )
      );
      showToast('Re-work case updated & logged.', 'success');
    } finally {
      setSavingReworkId(null);
    }
  };

  const handleCreateManualRework = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newReworkForm.bookingId.trim() || !newReworkForm.issueSummary.trim()) {
      showToast('Enter Booking ID and Issue Summary.', 'error');
      return;
    }
    const matchedBooking = bookings.find(
      (b) =>
        b.id.toLowerCase() === newReworkForm.bookingId.trim().toLowerCase() ||
        (b.bookingCode || '').toLowerCase() === newReworkForm.bookingId.trim().toLowerCase()
    );

    const res = await createReworkRequest({
      bookingId: matchedBooking?.id || newReworkForm.bookingId.trim(),
      bookingCode: matchedBooking?.bookingCode || newReworkForm.bookingId.trim(),
      customerId: matchedBooking?.customerId || null,
      customerName: matchedBooking?.customerName || newReworkForm.customerName.trim() || null,
      customerPhone: matchedBooking?.customerPhone || newReworkForm.customerPhone.trim() || null,
      helperId: matchedBooking?.assigned_helper_id || matchedBooking?.workerId || null,
      helperName: matchedBooking?.workerName || null,
      serviceName: matchedBooking
        ? SERVICE_LABELS[matchedBooking.service] || matchedBooking.service
        : newReworkForm.serviceName,
      area: matchedBooking?.area || newReworkForm.area,
      issueSummary: newReworkForm.issueSummary.trim(),
    });

    setReworks((prev) => [res.record, ...prev]);
    setReworkDraftStatus((prev) => ({ ...prev, [res.record.id]: res.record.status }));
    setReworkDraftNotes((prev) => ({ ...prev, [res.record.id]: '' }));
    setNewReworkForm({
      bookingId: '',
      customerName: '',
      customerPhone: '',
      area: 'Raghav Nagar',
      serviceName: 'House Maid & Cleaning',
      issueSummary: '',
    });
    setShowAddRework(false);
    showToast('48-Hour Re-work case created.', 'success');
  };

  const handleToggleCustomerBlock = async (cust: AdminCustomerRow) => {
    const nextBlocked = !cust.is_blocked;
    const reason = (blockReasonById[cust.id] || '').trim() || (nextBlocked ? 'Blocked by Admin Ops for policy abuse' : '');
    setTogglingBlockId(cust.id);
    try {
      if (isSupabaseConfigured && supabase && cust.fromDb) {
        const { error } = await supabase
          .from('profiles')
          .update({
            is_blocked: nextBlocked,
            blocked_reason: nextBlocked ? reason : null,
            blocked_at: nextBlocked ? new Date().toISOString() : null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', cust.id);

        if (error) {
          showToast(error.message || 'Could not update customer block status.', 'error');
          return;
        }

        await supabase.from('admin_audit_logs').insert([
          {
            admin_id: adminId || null,
            admin_email: adminEmail || null,
            action: nextBlocked ? 'customer_account_blocked' : 'customer_account_unblocked',
            previous_value: cust.is_blocked ? 'blocked' : 'active',
            new_value: nextBlocked ? 'blocked' : 'active',
            details: {
              customer_id: cust.id,
              customer_phone: cust.phone || null,
              customer_name: cust.full_name,
              reason: reason || null,
            },
          },
        ]);
      }

      setCustomers((prev) =>
        prev.map((c) =>
          c.id === cust.id
            ? {
                ...c,
                is_blocked: nextBlocked,
                blocked_reason: nextBlocked ? reason : null,
                blocked_at: nextBlocked ? new Date().toISOString() : null,
              }
            : c
        )
      );
      showToast(
        nextBlocked
          ? `Account blocked for ${cust.full_name} (${cust.phone || cust.id}).`
          : `Account unblocked for ${cust.full_name}.`,
        nextBlocked ? 'info' : 'success'
      );
    } finally {
      setTogglingBlockId(null);
    }
  };

  const filteredReworks = reworks.filter((r) =>
    reworkFilter === 'all' ? true : r.status === reworkFilter
  );

  const normalizedPhoneQ = customerPhoneQuery.replace(/\D/g, '');
  const filteredCustomers = customers.filter((c) => {
    if (!customerPhoneQuery.trim()) return true;
    const textQ = customerPhoneQuery.toLowerCase();
    const custDigits = c.phone.replace(/\D/g, '');
    return (
      (normalizedPhoneQ && custDigits.includes(normalizedPhoneQ)) ||
      c.full_name.toLowerCase().includes(textQ) ||
      c.email.toLowerCase().includes(textQ) ||
      c.phone.toLowerCase().includes(textQ)
    );
  });

  return (
    <div className="mt-6 space-y-6">
      {/* SECTION A: 48-HOUR RE-WORK & DISPUTES TRACKER */}
      <div className="card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rose-100 text-rose-700">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-extrabold text-slate-900">
                48-Hour Re-work Guarantee &amp; Disputes Tracker
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Track customer re-work claims, update status, and maintain resolution notes
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAddRework((p) => !p)}
              className="btn-primary py-2 px-3.5 text-xs font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              <span>Log Re-work Request</span>
            </button>
            <button
              type="button"
              onClick={loadReworks}
              disabled={loadingReworks}
              className="btn py-2 px-3 text-xs font-bold rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingReworks ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {showAddRework && (
          <form
            onSubmit={handleCreateManualRework}
            className="rounded-2xl border border-brand-200 bg-brand-50/40 p-4 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                placeholder="Booking ID / Code *"
                value={newReworkForm.bookingId}
                onChange={(e) => setNewReworkForm({ ...newReworkForm, bookingId: e.target.value })}
                className="input text-xs py-2 bg-white"
              />
              <input
                type="text"
                placeholder="Customer Name"
                value={newReworkForm.customerName}
                onChange={(e) => setNewReworkForm({ ...newReworkForm, customerName: e.target.value })}
                className="input text-xs py-2 bg-white"
              />
              <input
                type="tel"
                placeholder="Customer Phone"
                value={newReworkForm.customerPhone}
                onChange={(e) => setNewReworkForm({ ...newReworkForm, customerPhone: e.target.value })}
                className="input text-xs py-2 bg-white"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                placeholder="Deoria Area"
                value={newReworkForm.area}
                onChange={(e) => setNewReworkForm({ ...newReworkForm, area: e.target.value })}
                className="input text-xs py-2 bg-white"
              />
              <input
                type="text"
                required
                placeholder="Issue summary (e.g. bathroom tap still dripping) *"
                value={newReworkForm.issueSummary}
                onChange={(e) => setNewReworkForm({ ...newReworkForm, issueSummary: e.target.value })}
                className="input text-xs py-2 bg-white sm:col-span-2"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddRework(false)}
                className="btn-ghost text-xs py-1.5 px-3"
              >
                Cancel
              </button>
              <button type="submit" className="btn-primary text-xs py-1.5 px-4 font-bold">
                Save Re-work Case
              </button>
            </div>
          </form>
        )}

        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl w-fit text-xs">
          {(
            [
              ['all', `All (${reworks.length})`],
              ['open', 'Open'],
              ['in_progress', 'In Progress'],
              ['resolved', 'Resolved'],
              ['closed', 'Closed'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setReworkFilter(k)}
              className={`px-3 py-1 rounded-lg font-bold cursor-pointer ${
                reworkFilter === k ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {filteredReworks.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-xs text-slate-500">
            No 48-hour re-work requests or disputes in this status.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredReworks.map((rw) => (
              <div
                key={rw.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="badge bg-slate-900 text-white font-mono text-[11px] font-bold">
                      {rw.booking_code || rw.booking_id}
                    </span>
                    <span className="badge bg-amber-100 text-amber-900 font-bold text-[11px]">
                      {rw.service_name || 'Home Service'}
                    </span>
                    <span className="text-xs text-slate-500">
                      📍 {toTitleCase(rw.area || 'Deoria', 'Deoria')} • {formatShortDateTime(rw.created_at)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600">
                    <strong>Customer:</strong> {rw.customer_name || 'Resident'}{' '}
                    {rw.customer_phone && (
                      <a href={`tel:${rw.customer_phone}`} className="text-brand-700 font-bold hover:underline">
                        ({rw.customer_phone})
                      </a>
                    )}
                    {rw.helper_name ? ` • Helper: ${rw.helper_name}` : ''}
                  </div>
                </div>

                <p className="text-xs text-slate-800 bg-slate-50 rounded-xl p-2.5 border border-slate-100">
                  <strong>Issue:</strong> {rw.issue_summary}
                </p>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <select
                    value={reworkDraftStatus[rw.id] || rw.status}
                    onChange={(e) =>
                      setReworkDraftStatus((prev) => ({
                        ...prev,
                        [rw.id]: e.target.value as ReworkStatus,
                      }))
                    }
                    className="input text-xs py-2 sm:w-40 bg-white font-semibold"
                  >
                    <option value="open">Open</option>
                    <option value="in_progress">In Progress</option>
                    <option value="resolved">Resolved</option>
                    <option value="closed">Closed</option>
                  </select>
                  <input
                    type="text"
                    placeholder="Admin resolution notes (helper contacted, revisit slot...)"
                    value={reworkDraftNotes[rw.id] ?? ''}
                    onChange={(e) =>
                      setReworkDraftNotes((prev) => ({
                        ...prev,
                        [rw.id]: e.target.value,
                      }))
                    }
                    className="input text-xs py-2 flex-1"
                  />
                  <button
                    type="button"
                    disabled={savingReworkId === rw.id}
                    onClick={() => handleSaveRework(rw)}
                    className="btn bg-slate-900 hover:bg-slate-800 text-white py-2 px-3.5 text-xs font-bold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{savingReworkId === rw.id ? 'Saving...' : 'Save'}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* SECTION B: CUSTOMER LOOKUP BY PHONE & BLOCK TOGGLE */}
      <div className="card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sky-100 text-sky-800">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-extrabold text-slate-900">
                Customer Lookup by Phone &amp; Abuse Control
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Look up Deoria customer accounts by phone number and toggle block status for abusive accounts
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search phone (10 digits), name..."
                value={customerPhoneQuery}
                onChange={(e) => setCustomerPhoneQuery(e.target.value)}
                className="input pl-9 py-2 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={loadCustomers}
              disabled={loadingCustomers}
              className="btn py-2 px-3 text-xs font-bold rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingCustomers ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {filteredCustomers.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-xs text-slate-500">
            No customer accounts match "{customerPhoneQuery}".
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Area</th>
                  <th className="px-4 py-3 text-center">Bookings</th>
                  <th className="px-4 py-3">Account Status</th>
                  <th className="px-4 py-3 text-right">Moderation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredCustomers.slice(0, 50).map((c) => (
                  <tr key={c.id} className={c.is_blocked ? 'bg-rose-50/40' : 'hover:bg-slate-50/70'}>
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">{c.full_name}</div>
                      {c.email && <div className="text-[11px] text-slate-500">{c.email}</div>}
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-slate-800">
                      {c.phone ? (
                        <a href={`tel:${c.phone}`} className="inline-flex items-center gap-1 text-brand-700 hover:underline">
                          <Phone className="h-3 w-3" />
                          {c.phone}
                        </a>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{c.area}</td>
                    <td className="px-4 py-3 text-center font-bold text-slate-900">
                      {c.bookingsCount}
                    </td>
                    <td className="px-4 py-3">
                      {c.is_blocked ? (
                        <div>
                          <span className="badge bg-rose-100 text-rose-800 font-bold text-[10px]">
                            Blocked
                          </span>
                          {c.blocked_reason && (
                            <p className="text-[10px] text-rose-700 mt-0.5 max-w-[180px] truncate">
                              {c.blocked_reason}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="badge bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                          <CheckCircle2 className="h-3 w-3 mr-1 inline" />
                          Active
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {!c.is_blocked && c.fromDb && (
                          <input
                            type="text"
                            placeholder="Block reason..."
                            value={blockReasonById[c.id] || ''}
                            onChange={(e) =>
                              setBlockReasonById((prev) => ({
                                ...prev,
                                [c.id]: e.target.value,
                              }))
                            }
                            className="input py-1 px-2 text-[11px] w-32"
                          />
                        )}
                        <button
                          type="button"
                          disabled={togglingBlockId === c.id || !c.fromDb}
                          title={!c.fromDb ? 'Guest / local booking without profile UUID' : undefined}
                          onClick={() => handleToggleCustomerBlock(c)}
                          className={`btn py-1.5 px-3 text-[11px] font-bold rounded-lg inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 ${
                            c.is_blocked
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                              : 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                          }`}
                        >
                          {c.is_blocked ? (
                            <>
                              <Unlock className="h-3 w-3" />
                              <span>Unblock</span>
                            </>
                          ) : (
                            <>
                              <Ban className="h-3 w-3" />
                              <span>Block Account</span>
                            </>
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
