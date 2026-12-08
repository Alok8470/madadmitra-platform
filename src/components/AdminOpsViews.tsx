import { useState, useEffect, useCallback, useMemo } from 'react';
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
  Eye,
  EyeOff,
  Trash2,
  FlaskConical,
  Download,
  MessageCircle,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { SERVICE_LABELS, type ServiceId } from '../data/mockData';
import {
  toTitleCase,
  maskPhoneNumber,
  maskEmailAddress,
  resolveIsTestFlag,
} from '../utils/formatters';
import {
  fetchReworkRequestsForAdmin,
  createReworkRequest,
  updateReworkRequestStatus,
  formatReworkCountdown,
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

type NormalizedAccountRole = 'customer' | 'helper' | 'admin';

interface AdminAccountRow {
  id: string;
  full_name: string;
  phone: string;
  email: string;
  area: string;
  rawRole: string;
  roleGroup: NormalizedAccountRole;
  is_test: boolean;
  is_blocked: boolean;
  block_reason?: string | null;
  blocked_at?: string | null;
  bookingsCount: number;
  completedJobsCount: number;
  lastBookingDate: string | null;
  fromDb: boolean;
}

async function writeOpsAuditLog(params: {
  adminId?: string | null;
  adminEmail?: string | null;
  action: string;
  previousValue?: string | null;
  newValue?: string | null;
  details?: Record<string, unknown>;
}) {
  if (!isSupabaseConfigured || !supabase) return;
  try {
    const { error } = await supabase.from('admin_audit_logs').insert([
      {
        admin_id: params.adminId || null,
        admin_email: params.adminEmail || null,
        action: params.action,
        previous_value: params.previousValue ?? null,
        new_value: params.newValue ?? null,
        details: params.details || {},
      },
    ]);
    if (error) {
      console.warn(`admin_audit_logs (${params.action}) warning:`, error.message);
    }
  } catch (err) {
    console.warn(`admin_audit_logs (${params.action}) fallback:`, err);
  }
}

function formatShortDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function normalizeRoleGroup(rawRole?: string | null): NormalizedAccountRole {
  const lower = String(rawRole || 'customer').toLowerCase();
  if (lower === 'admin') return 'admin';
  if (lower === 'worker' || lower === 'helper') return 'helper';
  return 'customer';
}

function MaskedContactCell({
  recordId,
  scope,
  phone,
  email,
  revealed,
  onToggleReveal,
}: {
  recordId: string;
  scope: string;
  phone?: string | null;
  email?: string | null;
  revealed: boolean;
  onToggleReveal: (recordId: string, scope: string, fields: string[]) => void;
}) {
  const hasPhone = Boolean(phone && phone.trim());
  const hasEmail = Boolean(email && email.trim());

  if (!hasPhone && !hasEmail) {
    return <span className="text-slate-400">—</span>;
  }

  const fields = [hasPhone ? 'phone' : null, hasEmail ? 'email' : null].filter(Boolean) as string[];

  return (
    <div className="space-y-1">
      {hasPhone && (
        <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold text-slate-800">
          {revealed ? (
            <a href={`tel:${phone}`} className="inline-flex items-center gap-1 text-brand-700 hover:underline">
              <Phone className="h-3 w-3 shrink-0" />
              <span>{phone}</span>
            </a>
          ) : (
            <span className="text-slate-600">{maskPhoneNumber(phone)}</span>
          )}
        </div>
      )}
      {hasEmail && (
        <div className="text-[11px] text-slate-500">
          {revealed ? email : maskEmailAddress(email)}
        </div>
      )}
      <button
        type="button"
        onClick={() => onToggleReveal(recordId, scope, fields)}
        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 cursor-pointer"
      >
        {revealed ? <EyeOff className="h-2.5 w-2.5" /> : <Eye className="h-2.5 w-2.5" />}
        <span>{revealed ? 'Hide' : 'Reveal'}</span>
      </button>
    </div>
  );
}

// ============================================================================
// 1. WAITLIST DEMAND VIEW (Grouped by Service Category & Deoria Area)
// ============================================================================
export type RawWaitlistLead = ServiceDemandLog & { lead_type?: string };

export interface DeduplicatedWaitlistLead extends RawWaitlistLead {
  dedupeKey: string;
  duplicateIds: string[];
  duplicateCount: number;
  inferredType: string;
  cleanArea: string;
  categoryLabel: string;
  digits10: string;
}

// eslint-disable-next-line react-refresh/only-export-components
export function deduplicateWaitlistLeads(rawLeads: RawWaitlistLead[]): DeduplicatedWaitlistLead[] {
  const byKey = new Map<string, DeduplicatedWaitlistLead>();
  const sorted = [...rawLeads].sort((a, b) =>
    String(b.created_at || '').localeCompare(String(a.created_at || ''))
  );

  sorted.forEach((l, idx) => {
    const inferredType = l.lead_type || (l.service_category ? 'notify_me' : 'request_now');
    const cleanArea = toTitleCase(l.area || 'Deoria', 'Deoria');
    const categoryKey = (l.service_category || 'request_now').trim().toLowerCase();
    const categoryLabel = l.service_category
      ? SERVICE_LABELS[l.service_category as ServiceId] || toTitleCase(l.service_category)
      : 'Other / Request Now';
    const rawDigits = String(l.phone || '').replace(/\D/g, '');
    const digits10 = rawDigits.length >= 10 ? rawDigits.slice(-10) : '';
    const phoneKey = digits10 || (l.phone ? l.phone.trim().toLowerCase() : `no_phone_${l.id || idx}`);
    const dedupeKey = `${phoneKey}__${categoryKey}`;

    const existing = byKey.get(dedupeKey);
    if (!existing) {
      byKey.set(dedupeKey, {
        ...l,
        dedupeKey,
        duplicateIds: l.id ? [l.id] : [],
        duplicateCount: 1,
        inferredType,
        cleanArea,
        categoryLabel,
        digits10,
        notified: Boolean(l.notified),
        is_test: Boolean(l.is_test),
      });
    } else {
      if (l.id && !existing.duplicateIds.includes(l.id)) {
        existing.duplicateIds.push(l.id);
      }
      existing.duplicateCount += 1;
      if (l.notified) {
        existing.notified = true;
        existing.notified_at = existing.notified_at || l.notified_at || null;
      }
      // Keep as production if any submission in the group is non-test
      existing.is_test = existing.is_test && Boolean(l.is_test);
      if (cleanArea && !existing.cleanArea.includes(cleanArea)) {
        existing.cleanArea = `${existing.cleanArea}, ${cleanArea}`;
      }
    }
  });

  return Array.from(byKey.values());
}

export function AdminWaitlistDemandView({
  adminId,
  adminEmail,
  showToast,
  onNewCountChange,
}: {
  adminId?: string | null;
  adminEmail?: string | null;
  showToast: (msg: string, type?: 'info' | 'error' | 'success') => void;
  onNewCountChange?: (newWaitlistCount: number) => void;
}) {
  const [leads, setLeads] = useState<RawWaitlistLead[]>([]);
  const [loading, setLoading] = useState(false);
  const [leadFilter, setLeadFilter] = useState<'all' | 'notify_me' | 'request_now'>('all');
  const [excludeTestInSummary, setExcludeTestInSummary] = useState(true);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [markingNotifiedKey, setMarkingNotifiedKey] = useState<string | null>(null);

  const loadDemandLeads = useCallback(async () => {
    setLoading(true);
    try {
      let localLeads: RawWaitlistLead[] = [];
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
          const dbLeads = (data as RawWaitlistLead[]).map((r) => ({
            ...r,
            is_test: Boolean(r.is_test),
            notified: Boolean(r.notified),
          }));
          const seenKeys = new Set(
            dbLeads.map(
              (l) => `${l.phone || ''}_${l.area || ''}_${l.service_category || ''}_${l.created_at?.slice(0, 16) || ''}`
            )
          );
          const merged = [
            ...dbLeads,
            ...localLeads
              .filter(
                (l) =>
                  !seenKeys.has(
                    `${l.phone || ''}_${l.area || ''}_${l.service_category || ''}_${l.created_at?.slice(0, 16) || ''}`
                  )
              )
              .map((l) => ({ ...l, is_test: Boolean(l.is_test), notified: Boolean(l.notified) })),
          ];
          setLeads(merged);
          return;
        } else if (error) {
          console.warn('service_demand_logs admin read warning:', error.message);
        }
      }

      setLeads(
        localLeads.map((l) => ({
          ...l,
          is_test: Boolean(l.is_test),
          notified: Boolean(l.notified),
        }))
      );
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

  const deduplicatedLeads = useMemo(() => deduplicateWaitlistLeads(leads), [leads]);

  useEffect(() => {
    const newCount = deduplicatedLeads.filter((l) => !l.notified && !l.is_test).length;
    onNewCountChange?.(newCount);
  }, [deduplicatedLeads, onNewCountChange]);

  const handleToggleLeadIsTest = async (lead: DeduplicatedWaitlistLead) => {
    const nextIsTest = !lead.is_test;
    const idSet = new Set(lead.duplicateIds);
    setLeads((prev) =>
      prev.map((l) =>
        (l.id && idSet.has(l.id)) ||
        (`${String(l.phone || '').replace(/\D/g, '').slice(-10)}__${(l.service_category || 'request_now').toLowerCase()}` ===
          lead.dedupeKey)
          ? { ...l, is_test: nextIsTest }
          : l
      )
    );

    const dbIds = lead.duplicateIds.filter((id) => /^[0-9a-f-]{36}$/i.test(id));
    if (isSupabaseConfigured && supabase && dbIds.length > 0) {
      await supabase.from('service_demand_logs').update({ is_test: nextIsTest }).in('id', dbIds);
      await writeOpsAuditLog({
        adminId,
        adminEmail,
        action: 'waitlist_is_test_toggled',
        previousValue: String(Boolean(lead.is_test)),
        newValue: String(nextIsTest),
        details: { lead_ids: dbIds, area: lead.cleanArea, service_category: lead.service_category || null },
      });
    }
    showToast(nextIsTest ? 'Waitlist lead marked as Test.' : 'Waitlist lead marked as Production.', 'info');
  };

  const handleMarkAsNotified = async (lead: DeduplicatedWaitlistLead) => {
    if (lead.notified) return;
    setMarkingNotifiedKey(lead.dedupeKey);
    const nowIso = new Date().toISOString();
    const idSet = new Set(lead.duplicateIds);

    try {
      const dbIds = lead.duplicateIds.filter((id) => /^[0-9a-f-]{36}$/i.test(id));
      if (isSupabaseConfigured && supabase && dbIds.length > 0) {
        const { error } = await supabase
          .from('service_demand_logs')
          .update({
            notified: true,
            notified_at: nowIso,
            notified_by: adminId || null,
          })
          .in('id', dbIds);

        if (error) {
          // Graceful fallback if optional notified_at/notified_by columns are not yet migrated
          const fallbackRes = await supabase
            .from('service_demand_logs')
            .update({ notified: true })
            .in('id', dbIds);
          if (fallbackRes.error) {
            showToast(fallbackRes.error.message || 'Failed to update notified status.', 'error');
            return;
          }
        }
      }

      setLeads((prev) => {
        const next = prev.map((l) => {
          const sameGroup =
            (l.id && idSet.has(l.id)) ||
            `${String(l.phone || '').replace(/\D/g, '').slice(-10)}__${(
              l.service_category || 'request_now'
            ).toLowerCase()}` === lead.dedupeKey;
          return sameGroup ? { ...l, notified: true, notified_at: nowIso } : l;
        });
        try {
          const raw = localStorage.getItem(STORAGE_DEMAND_LOGS);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              const updatedLocal = parsed.map((l: RawWaitlistLead) => {
                const sameGroup =
                  (l.id && idSet.has(l.id)) ||
                  `${String(l.phone || '').replace(/\D/g, '').slice(-10)}__${(
                    l.service_category || 'request_now'
                  ).toLowerCase()}` === lead.dedupeKey;
                return sameGroup ? { ...l, notified: true, notified_at: nowIso } : l;
              });
              localStorage.setItem(STORAGE_DEMAND_LOGS, JSON.stringify(updatedLocal));
            }
          }
        } catch {
          // ignore storage errors
        }
        return next;
      });

      await writeOpsAuditLog({
        adminId,
        adminEmail,
        action: 'waitlist_marked_notified',
        previousValue: 'pending',
        newValue: 'notified',
        details: {
          lead_ids: dbIds,
          category: lead.categoryLabel,
          area: lead.cleanArea,
          duplicate_count: lead.duplicateCount,
        },
      });
      showToast(`Marked ${lead.categoryLabel} (${lead.cleanArea}) lead as Notified.`, 'success');
    } finally {
      setMarkingNotifiedKey(null);
    }
  };

  const handleRevealLeadPii = async (recordId: string, scope: string, fields: string[]) => {
    const next = !revealedIds[recordId];
    setRevealedIds((prev) => ({ ...prev, [recordId]: next }));
    if (next) {
      await writeOpsAuditLog({
        adminId,
        adminEmail,
        action: 'pii_revealed',
        newValue: scope,
        details: { scope, record_id: recordId, fields },
      });
    }
  };

  const filteredLeads = deduplicatedLeads.filter((l) => {
    if (leadFilter === 'notify_me') return l.inferredType === 'notify_me';
    if (leadFilter === 'request_now') return l.inferredType === 'request_now';
    return true;
  });

  const handleExportWaitlistCsv = () => {
    const headers = [
      'Phone',
      'Lead Type',
      'Category',
      'Deoria Area',
      'Status',
      'Duplicate Submissions',
      'is_test',
      'Submitted At',
      'Notified At',
    ];
    const escapeCsv = (val: unknown) => {
      const raw = String(val ?? '');
      const s = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
      return `"${s.replace(/"/g, '""')}"`;
    };
    const rows = filteredLeads.map((l) => [
      l.digits10 ? `+91 ${l.digits10}` : l.phone || '',
      l.inferredType === 'notify_me' ? 'Notify Me' : 'Request Now',
      l.categoryLabel,
      l.cleanArea,
      l.notified ? 'Notified' : 'New',
      l.duplicateCount,
      l.is_test ? 'true' : 'false',
      l.created_at || '',
      l.notified_at || '',
    ]);
    const csv = [headers.map(escapeCsv).join(','), ...rows.map((r) => r.map(escapeCsv).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `madadmitra_waitlist_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${filteredLeads.length} deduplicated waitlist leads to CSV.`, 'success');
  };

  const testLeadCount = filteredLeads.filter((l) => l.is_test).length;
  const leadsForSummary = excludeTestInSummary
    ? filteredLeads.filter((l) => !l.is_test)
    : filteredLeads;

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

  leadsForSummary.forEach((l) => {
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
      <div className="card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-800">
            <Bell className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-display text-base font-extrabold text-slate-900">
              Waitlist Demand Explorer (&ldquo;Notify Me&rdquo; &amp; &ldquo;Request Now&rdquo;)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Deduplicated by phone + category ({leads.length} raw → {deduplicatedLeads.length} unique) to prioritize Deoria launches
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={excludeTestInSummary}
              onChange={(e) => setExcludeTestInSummary(e.target.checked)}
              className="rounded text-brand-600 focus:ring-brand-500 h-3.5 w-3.5"
            />
            <span>Exclude Test Leads in Clusters ({testLeadCount})</span>
          </label>

          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs">
            {(
              [
                ['all', `All (${deduplicatedLeads.length})`],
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
            onClick={handleExportWaitlistCsv}
            disabled={filteredLeads.length === 0}
            className="btn py-2 px-3 text-xs font-bold rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>CSV Export</span>
          </button>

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
            No {excludeTestInSummary ? 'non-test ' : ''}waitlist requests logged yet. When Deoria residents click &ldquo;Notify Me&rdquo; or &ldquo;Request Now&rdquo;, demand clusters will rank here automatically.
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
                  <th className="px-4 py-3 text-center">Unique Leads</th>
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

      {/* Deduplicated Individual Waitlist Submissions (NEVER hides test rows; masked PII with Reveal) */}
      {filteredLeads.length > 0 && (
        <div className="card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-display text-sm font-extrabold text-slate-900">
              Deduplicated Waitlist Leads ({filteredLeads.length} unique)
            </h4>
            <span className="text-[11px] font-semibold text-slate-500">
              Pending notification: <strong className="text-amber-700">{filteredLeads.filter((l) => !l.notified && !l.is_test).length}</strong>
            </span>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Contact (Masked)</th>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5">Category</th>
                  <th className="px-4 py-2.5">Deoria Area</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">is_test</th>
                  <th className="px-4 py-2.5">Submitted At</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredLeads.slice(0, 100).map((lead) => {
                  const rowKey = lead.dedupeKey;
                  const waHref = lead.digits10
                    ? `https://wa.me/91${lead.digits10}?text=${encodeURIComponent(
                        `Namaste from MadadMitra Deoria! You requested ${lead.categoryLabel} updates in ${lead.cleanArea}. Verified helpers are now onboarding on madadmitra.work — reply if you'd like us to arrange a slot.`
                      )}`
                    : null;

                  return (
                    <tr
                      key={rowKey}
                      className={lead.is_test ? 'bg-violet-50/40' : 'hover:bg-slate-50/60'}
                    >
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-1.5">
                          <MaskedContactCell
                            recordId={rowKey}
                            scope="waitlist_lead"
                            phone={lead.digits10 ? `+91 ${lead.digits10}` : lead.phone || null}
                            revealed={Boolean(revealedIds[rowKey])}
                            onToggleReveal={handleRevealLeadPii}
                          />
                          {lead.duplicateCount > 1 && (
                            <span
                              title={`Merged ${lead.duplicateCount} submissions for this phone + category`}
                              className="badge bg-slate-100 text-slate-600 text-[10px] font-bold"
                            >
                              {lead.duplicateCount}x
                            </span>
                          )}
                        </div>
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
                      <td className="px-4 py-2.5">
                        {lead.notified ? (
                          <span className="badge bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                            Notified ✓
                          </span>
                        ) : (
                          <span className="badge bg-amber-100 text-amber-900 text-[10px] font-bold">
                            New
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <button
                          type="button"
                          onClick={() => handleToggleLeadIsTest(lead)}
                          className={`badge text-[10px] font-bold cursor-pointer ${
                            lead.is_test
                              ? 'bg-violet-600 text-white'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {lead.is_test ? 'TEST' : 'Mark Test'}
                        </button>
                      </td>
                      <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">
                        {formatShortDateTime(lead.created_at)}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                          {waHref ? (
                            <a
                              href={waHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800"
                            >
                              <MessageCircle className="h-3 w-3" />
                              WhatsApp
                            </a>
                          ) : (
                            <span className="text-[10px] text-slate-400 px-1.5">No phone</span>
                          )}
                          <button
                            type="button"
                            disabled={lead.notified || markingNotifiedKey === rowKey}
                            onClick={() => handleMarkAsNotified(lead)}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                              lead.notified
                                ? 'border border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                                : 'border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 cursor-pointer'
                            }`}
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            <span>
                              {markingNotifiedKey === rowKey
                                ? 'Saving...'
                                : lead.notified
                                ? 'Notified'
                                : 'Mark as Notified'}
                            </span>
                          </button>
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
    </div>
  );
}

// ============================================================================
// 2. PROMO & PAYMENTS RECONCILIATION VIEW
// ============================================================================
export function AdminPromoPaymentsView({
  bookings,
  adminId,
  adminEmail,
}: {
  bookings: Booking[];
  adminId?: string | null;
  adminEmail?: string | null;
}) {
  const [redemptions, setRedemptions] = useState<AdminPromoRedemptionRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [payFilter, setPayFilter] = useState<'all' | 'booking_fee_paid' | 'promo_waived' | 'pending' | 'refunded'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});

  const handleToggleReveal = async (recordId: string, scope: string, fields: string[]) => {
    const next = !revealedIds[recordId];
    setRevealedIds((prev) => ({ ...prev, [recordId]: next }));
    if (next) {
      await writeOpsAuditLog({
        adminId,
        adminEmail,
        action: 'pii_revealed',
        newValue: scope,
        details: { scope, record_id: recordId, fields },
      });
    }
  };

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
          const typedRows = data as Array<Record<string, unknown>>;
          const userIds = Array.from(new Set(typedRows.map((r) => String(r.user_id || '')).filter(Boolean)));
          const profileMap = new Map<string, { full_name?: string; phone?: string }>();
          if (userIds.length > 0) {
            const { data: profilesData } = await supabase
              .from('profiles')
              .select('id, full_name, phone')
              .in('id', userIds);
            if (Array.isArray(profilesData)) {
              (profilesData as Array<{ id: string; full_name?: string; phone?: string }>).forEach((p) => {
                profileMap.set(p.id, { full_name: p.full_name, phone: p.phone });
              });
            }
          }

          setRedemptions(
            typedRows.map((row) => {
              const uid = String(row.user_id || '');
              const bookingId = row.booking_id ? String(row.booking_id) : null;
              const p = profileMap.get(uid);
              const matchedBooking = bookings.find(
                (b) => b.id === bookingId || b.customerId === uid
              );
              return {
                id: String(row.id),
                user_id: uid,
                promo_code: String(row.promo_code || 'MADADDO'),
                booking_id: bookingId,
                created_at: String(row.created_at || ''),
                userName: p?.full_name || matchedBooking?.customerName || 'Customer',
                userPhone: p?.phone || matchedBooking?.customerPhone || '',
              };
            })
          );
          return;
        }
      }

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
                Strict one-per-account <strong className="text-slate-700">MADADDO</strong> usage history (phones masked by default)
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
                  <th className="px-4 py-3">Phone (Masked)</th>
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
                      <div className="font-mono text-[10px] text-slate-400">{r.user_id}</div>
                    </td>
                    <td className="px-4 py-3">
                      <MaskedContactCell
                        recordId={`promo_${r.id}`}
                        scope="promo_redemption"
                        phone={r.userPhone}
                        revealed={Boolean(revealedIds[`promo_${r.id}`])}
                        onToggleReveal={handleToggleReveal}
                      />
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
                  <th className="px-4 py-3">Customer (Masked)</th>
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
                    <tr
                      key={b.id}
                      className={b.is_test ? 'bg-violet-50/40' : 'hover:bg-slate-50/70'}
                    >
                      <td className="px-4 py-3 font-mono font-bold text-slate-800">
                        <div className="flex items-center gap-1.5">
                          <span>{b.bookingCode || b.id}</span>
                          {b.is_test && (
                            <span className="badge bg-violet-600 text-white text-[9px] font-black">
                              TEST
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-sans font-medium text-slate-500">
                          {SERVICE_LABELS[b.service] || b.service} • {toTitleCase(b.area, 'Deoria')}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{b.customerName || 'Resident'}</div>
                        <MaskedContactCell
                          recordId={`pay_${b.id}`}
                          scope="payment_reconciliation"
                          phone={b.customerPhone}
                          revealed={Boolean(revealedIds[`pay_${b.id}`])}
                          onToggleReveal={handleToggleReveal}
                        />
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
// 3. 48-HOUR RE-WORK / DISPUTES & ACCOUNTS DIRECTORY (ROLE FILTER, PII MASKING, BLOCKING)
// ============================================================================
export function AdminDisputesAndCustomersView({
  bookings,
  adminId,
  adminEmail,
  showToast,
  mode = 'both',
  onOpenReworkCountChange,
}: {
  bookings: Booking[];
  adminId?: string | null;
  adminEmail?: string | null;
  showToast: (msg: string, type?: 'info' | 'error' | 'success') => void;
  mode?: 'rework' | 'customers' | 'both';
  onOpenReworkCountChange?: (openCount: number) => void;
}) {
  // Re-work / Disputes State
  const [reworks, setReworks] = useState<ReworkRequestRecord[]>([]);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [loadingReworks, setLoadingReworks] = useState(false);

  useEffect(() => {
    if (mode === 'customers') return;
    const timer = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [mode]);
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

  // Accounts / Customer Lookup, Role Filter, PII Reveal & Block State
  const [customerPhoneQuery, setCustomerPhoneQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | NormalizedAccountRole>('customer');
  const [testAccountFilter, setTestAccountFilter] = useState<'all' | 'real_only' | 'test_only'>('all');
  const [accounts, setAccounts] = useState<AdminAccountRow[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [togglingBlockId, setTogglingBlockId] = useState<string | null>(null);
  const [blockReasonById, setBlockReasonById] = useState<Record<string, string>>({});
  const [deletingAccountId, setDeletingAccountId] = useState<string | null>(null);
  const [revealedPiiIds, setRevealedPiiIds] = useState<Record<string, boolean>>({});

  const handleToggleRevealPii = async (recordId: string, scope: string, fields: string[]) => {
    const next = !revealedPiiIds[recordId];
    setRevealedPiiIds((prev) => ({ ...prev, [recordId]: next }));
    if (next) {
      await writeOpsAuditLog({
        adminId,
        adminEmail,
        action: 'pii_revealed',
        newValue: scope,
        details: {
          scope,
          record_id: recordId,
          fields,
        },
      });
    }
  };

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
      const openCount = list.filter((r) => r.status === 'open' || r.status === 'in_progress').length;
      onOpenReworkCountChange?.(openCount);
    } finally {
      setLoadingReworks(false);
    }
  }, [onOpenReworkCountChange]);

  const loadAccounts = useCallback(async () => {
    setLoadingAccounts(true);
    try {
      // Precompute total bookings, completed jobs, and last booking date per customerId & phone
      const statsMap = new Map<
        string,
        { total: number; completed: number; lastDateIso: string | null }
      >();

      const bumpBookingStat = (key: string, b: Booking) => {
        if (!key) return;
        const curr = statsMap.get(key) || { total: 0, completed: 0, lastDateIso: null };
        curr.total += 1;
        if (b.status === 'completed') curr.completed += 1;
        const dtIso = b.createdAt || b.date || null;
        if (dtIso && (!curr.lastDateIso || dtIso > curr.lastDateIso)) {
          curr.lastDateIso = dtIso;
        }
        statsMap.set(key, curr);
      };

      bookings.forEach((b) => {
        if (b.customerId) bumpBookingStat(b.customerId, b);
        const digits = (b.customerPhone || '').replace(/\D/g, '').slice(-10);
        if (digits) bumpBookingStat(digits, b);
      });

      const mergedRows: AdminAccountRow[] = [];
      const seenKeys = new Set<string>();

      if (isSupabaseConfigured && supabase) {
        // Fetch ALL roles (Customer, Helper/Worker, Admin) — never hide test accounts
        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(400);

        if (!error && Array.isArray(data)) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          data.forEach((p: Record<string, any>) => {
            const phoneDigits = String(p.phone || '').replace(/\D/g, '').slice(-10);
            const idStat = statsMap.get(String(p.id));
            const phoneStat = phoneDigits ? statsMap.get(phoneDigits) : undefined;
            const totalBookings = Math.max(idStat?.total || 0, phoneStat?.total || 0);
            const completedJobs = Math.max(idStat?.completed || 0, phoneStat?.completed || 0);
            const lastDate =
              idStat?.lastDateIso && phoneStat?.lastDateIso
                ? idStat.lastDateIso > phoneStat.lastDateIso
                  ? idStat.lastDateIso
                  : phoneStat.lastDateIso
                : idStat?.lastDateIso || phoneStat?.lastDateIso || null;

            const row: AdminAccountRow = {
              id: String(p.id),
              full_name: p.full_name || 'MadadMitra User',
              phone: p.phone || '',
              email: p.email || '',
              area: toTitleCase(p.area || p.city || 'Deoria', 'Deoria'),
              rawRole: p.role || 'customer',
              roleGroup: normalizeRoleGroup(p.role),
              is_test: resolveIsTestFlag(p.is_test, { name: p.full_name, email: p.email }),
              is_blocked: Boolean(p.is_blocked),
              block_reason: p.block_reason || p.blocked_reason || null,
              blocked_at: p.blocked_at || null,
              bookingsCount: totalBookings,
              completedJobsCount: completedJobs,
              lastBookingDate: lastDate,
              fromDb: true,
            };
            mergedRows.push(row);
            seenKeys.add(row.id);
            if (phoneDigits) seenKeys.add(phoneDigits);
          });
        }
      }

      // Include customers derived from bookings if not already present in public.profiles
      bookings.forEach((b) => {
        const digits = (b.customerPhone || '').replace(/\D/g, '').slice(-10);
        if ((b.customerId && seenKeys.has(b.customerId)) || (digits && seenKeys.has(digits))) {
          return;
        }
        if (!b.customerPhone && !b.customerName) return;
        const syntheticId = b.customerId || `cust_${digits || b.id}`;
        seenKeys.add(syntheticId);
        if (digits) seenKeys.add(digits);
        const stat = (digits ? statsMap.get(digits) : undefined) || statsMap.get(syntheticId);
        mergedRows.push({
          id: syntheticId,
          full_name: b.customerName || 'Deoria Resident',
          phone: b.customerPhone || '',
          email: '',
          area: toTitleCase(b.area || 'Deoria', 'Deoria'),
          rawRole: 'customer',
          roleGroup: 'customer',
          is_test: resolveIsTestFlag(b.is_test, { name: b.customerName }),
          is_blocked: false,
          bookingsCount: stat?.total || 1,
          completedJobsCount: stat?.completed || (b.status === 'completed' ? 1 : 0),
          lastBookingDate: stat?.lastDateIso || b.createdAt || b.date || null,
          fromDb: false,
        });
      });

      setAccounts(mergedRows);
    } finally {
      setLoadingAccounts(false);
    }
  }, [bookings]);

  useEffect(() => {
    if (mode !== 'customers') {
      loadReworks();
    }
    if (mode !== 'rework') {
      loadAccounts();
    }
  }, [mode, loadReworks, loadAccounts]);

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

    if (!res.success || !res.record) {
      showToast(res.error || 'Could not create 48-Hour Re-work case.', 'error');
      return;
    }

    const createdRecord = res.record;
    setReworks((prev) => [createdRecord, ...prev]);
    setReworkDraftStatus((prev) => ({ ...prev, [createdRecord.id]: createdRecord.status }));
    setReworkDraftNotes((prev) => ({ ...prev, [createdRecord.id]: '' }));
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

  const handleToggleAccountIsTest = async (acc: AdminAccountRow) => {
    const nextIsTest = !acc.is_test;
    setAccounts((prev) =>
      prev.map((a) => (a.id === acc.id ? { ...a, is_test: nextIsTest } : a))
    );

    if (isSupabaseConfigured && supabase && acc.fromDb) {
      const { error } = await supabase
        .from('profiles')
        .update({ is_test: nextIsTest, updated_at: new Date().toISOString() })
        .eq('id', acc.id);
      if (error) {
        showToast(error.message || 'Could not update is_test flag.', 'error');
        return;
      }
      await writeOpsAuditLog({
        adminId,
        adminEmail,
        action: 'profile_is_test_toggled',
        previousValue: String(acc.is_test),
        newValue: String(nextIsTest),
        details: { profile_id: acc.id, full_name: acc.full_name, role: acc.rawRole },
      });
    }
    showToast(
      nextIsTest ? `${acc.full_name} tagged as Test account.` : `${acc.full_name} marked as Production account.`,
      'info'
    );
  };

  const handleToggleCustomerBlock = async (cust: AdminAccountRow) => {
    const nextBlocked = !cust.is_blocked;
    const rawReason = (blockReasonById[cust.id] || '').trim();

    if (nextBlocked && rawReason.length < 3) {
      showToast('Mandatory Block reason (at least 3 characters) is required before blocking.', 'error');
      return;
    }

    const reason = nextBlocked ? rawReason : '';
    const nowIso = new Date().toISOString();
    setTogglingBlockId(cust.id);

    try {
      if (isSupabaseConfigured && supabase && cust.fromDb) {
        const { error } = await supabase
          .from('profiles')
          .update({
            is_blocked: nextBlocked,
            block_reason: nextBlocked ? reason : null,
            blocked_reason: nextBlocked ? reason : null,
            blocked_at: nextBlocked ? nowIso : null,
            updated_at: nowIso,
          })
          .eq('id', cust.id);

        if (error) {
          showToast(error.message || 'Could not update customer block status.', 'error');
          return;
        }

        await writeOpsAuditLog({
          adminId,
          adminEmail,
          action: nextBlocked ? 'customer_account_blocked' : 'customer_account_unblocked',
          previousValue: cust.is_blocked ? 'blocked' : 'active',
          newValue: nextBlocked ? 'blocked' : 'active',
          details: {
            customer_id: cust.id,
            customer_name: cust.full_name,
            role: cust.rawRole,
            block_reason: nextBlocked ? reason : null,
            blocked_at: nextBlocked ? nowIso : null,
          },
        });
      }

      setAccounts((prev) =>
        prev.map((c) =>
          c.id === cust.id
            ? {
                ...c,
                is_blocked: nextBlocked,
                block_reason: nextBlocked ? reason : null,
                blocked_at: nextBlocked ? nowIso : null,
              }
            : c
        )
      );
      if (!nextBlocked) {
        setBlockReasonById((prev) => ({ ...prev, [cust.id]: '' }));
      }
      showToast(
        nextBlocked
          ? `Account blocked for ${cust.full_name} (${reason}) & logged.`
          : `Account unblocked for ${cust.full_name} & logged.`,
        nextBlocked ? 'info' : 'success'
      );
    } finally {
      setTogglingBlockId(null);
    }
  };

  const handleDeleteTestAccount = async (cust: AdminAccountRow) => {
    if (!cust.is_test) {
      showToast('Only accounts tagged is_test can be deleted from the Accounts Directory.', 'error');
      return;
    }
    if (!window.confirm(`Permanently delete test account "${cust.full_name}"? This is logged to admin_audit_logs.`)) {
      return;
    }

    setDeletingAccountId(cust.id);
    try {
      if (isSupabaseConfigured && supabase && cust.fromDb) {
        const { error } = await supabase.from('profiles').delete().eq('id', cust.id);
        if (error) {
          showToast(error.message || 'Could not delete test profile row.', 'error');
          return;
        }

        await writeOpsAuditLog({
          adminId,
          adminEmail,
          action: 'test_profile_deleted',
          previousValue: cust.rawRole,
          newValue: 'deleted',
          details: {
            deleted_profile_id: cust.id,
            full_name: cust.full_name,
            is_test: cust.is_test,
          },
        });
      }
      setAccounts((prev) => prev.filter((a) => a.id !== cust.id));
      showToast(`Deleted test account ${cust.full_name} & logged to admin_audit_logs.`, 'success');
    } finally {
      setDeletingAccountId(null);
    }
  };

  const filteredReworks = reworks.filter((r) =>
    reworkFilter === 'all' ? true : r.status === reworkFilter
  );

  const normalizedPhoneQ = customerPhoneQuery.replace(/\D/g, '');
  const filteredAccounts = accounts.filter((c) => {
    if (roleFilter !== 'all' && c.roleGroup !== roleFilter) return false;
    if (testAccountFilter === 'real_only' && c.is_test) return false;
    if (testAccountFilter === 'test_only' && !c.is_test) return false;
    if (!customerPhoneQuery.trim()) return true;
    const textQ = customerPhoneQuery.toLowerCase();
    const custDigits = c.phone.replace(/\D/g, '');
    return (
      (normalizedPhoneQ && custDigits.includes(normalizedPhoneQ)) ||
      c.full_name.toLowerCase().includes(textQ) ||
      c.email.toLowerCase().includes(textQ) ||
      c.phone.toLowerCase().includes(textQ) ||
      c.id.toLowerCase().includes(textQ)
    );
  });

  useEffect(() => {
    const openCount = reworks.filter((r) => r.status === 'open' || r.status === 'in_progress').length;
    onOpenReworkCountChange?.(openCount);
  }, [reworks, onOpenReworkCountChange]);

  return (
    <div className="mt-6 space-y-6">
      {/* SECTION A: 48-HOUR RE-WORK & DISPUTES TRACKER */}
      {(mode === 'both' || mode === 'rework') && (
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
            {filteredReworks.map((rw) => {
              const countdown = formatReworkCountdown(rw.deadline_at, rw.created_at, nowTick);
              const isDone = rw.status === 'resolved' || rw.status === 'closed';
              return (
              <div
                key={rw.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="badge bg-slate-900 text-white font-mono text-[11px] font-bold">
                      {rw.booking_code || rw.booking_id}
                    </span>
                    <span
                      className="text-[10px] font-mono text-slate-500 bg-slate-100 px-2 py-0.5 rounded"
                      title="Linked booking_id"
                    >
                      booking_id: {rw.booking_id}
                    </span>
                    <span className="badge bg-amber-100 text-amber-900 font-bold text-[11px]">
                      {rw.service_name || 'Home Service'}
                    </span>
                    <span
                      className={`badge font-mono text-[11px] font-extrabold ${
                        isDone
                          ? 'bg-emerald-100 text-emerald-800'
                          : countdown.expired
                          ? 'bg-rose-600 text-white'
                          : countdown.remainingMs < 6 * 3600_000
                          ? 'bg-rose-100 text-rose-800 animate-pulse'
                          : 'bg-amber-500/15 text-amber-900 border border-amber-300'
                      }`}
                    >
                      {isDone ? `✓ ${rw.status.toUpperCase()}` : countdown.label}
                    </span>
                    <span className="text-xs text-slate-500">
                      📍 {toTitleCase(rw.area || 'Deoria', 'Deoria')} • {formatShortDateTime(rw.created_at)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 flex items-center gap-2">
                    <span>
                      <strong>Customer:</strong> {rw.customer_name || 'Resident'}
                    </span>
                    {rw.customer_phone && (
                      <MaskedContactCell
                        recordId={`rw_${rw.id}`}
                        scope="rework_case"
                        phone={rw.customer_phone}
                        revealed={Boolean(revealedPiiIds[`rw_${rw.id}`])}
                        onToggleReveal={handleToggleRevealPii}
                      />
                    )}
                    {rw.helper_name ? <span>• Helper: {rw.helper_name}</span> : null}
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
              );
            })}
          </div>
        )}
      </div>
      )}

      {/* SECTION B: ACCOUNTS / CUSTOMER LOOKUP, ROLE FILTER, PII MASKING & DB BLOCKING */}
      {(mode === 'both' || mode === 'customers') && (
      <div className="card p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sky-100 text-sky-800">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-extrabold text-slate-900">
                Accounts Directory, Customer Lookup &amp; Abuse Blocking
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                All accounts (including <code className="font-mono">is_test</code> accounts) stay visible for audit/deletion • Phone &amp; email masked until <strong className="text-slate-700">Reveal</strong> is clicked
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-60">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search phone, name, email..."
                value={customerPhoneQuery}
                onChange={(e) => setCustomerPhoneQuery(e.target.value)}
                className="input pl-9 py-2 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={loadAccounts}
              disabled={loadingAccounts}
              className="btn py-2 px-3 text-xs font-bold rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingAccounts ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Role Filter + is_test Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl text-xs">
            {(
              [
                ['all', `All Roles (${accounts.length})`],
                ['customer', `Customer (${accounts.filter((a) => a.roleGroup === 'customer').length})`],
                ['helper', `Helper (${accounts.filter((a) => a.roleGroup === 'helper').length})`],
                ['admin', `Admin (${accounts.filter((a) => a.roleGroup === 'admin').length})`],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setRoleFilter(k)}
                className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                  roleFilter === k ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl text-xs">
            {(
              [
                ['all', 'All Accounts'],
                ['real_only', 'Production Only'],
                ['test_only', `Test Accounts (${accounts.filter((a) => a.is_test).length})`],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTestAccountFilter(k)}
                className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                  testAccountFilter === k ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredAccounts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-xs text-slate-500">
            No accounts match this filter.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Account &amp; Role</th>
                  <th className="px-4 py-3">Phone &amp; Email (Masked)</th>
                  <th className="px-4 py-3">Area</th>
                  <th className="px-4 py-3">Last Booking &amp; Completed</th>
                  <th className="px-4 py-3">Status &amp; Test Flag</th>
                  <th className="px-4 py-3 text-right">Block / Moderation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredAccounts.slice(0, 100).map((c) => {
                  const reasonVal = blockReasonById[c.id] || '';
                  const isBlockDisabled = !c.is_blocked && reasonVal.trim().length < 3;
                  return (
                    <tr
                      key={c.id}
                      className={
                        c.is_blocked
                          ? 'bg-rose-50/40'
                          : c.is_test
                          ? 'bg-violet-50/35'
                          : 'hover:bg-slate-50/70'
                      }
                    >
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-slate-900">{c.full_name}</span>
                          <span
                            className={`badge text-[9px] font-black uppercase ${
                              c.roleGroup === 'admin'
                                ? 'bg-slate-900 text-white'
                                : c.roleGroup === 'helper'
                                ? 'bg-brand-100 text-brand-800'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {c.roleGroup === 'helper' ? 'Helper' : c.roleGroup === 'admin' ? 'Admin' : 'Customer'}
                          </span>
                        </div>
                        <div className="font-mono text-[10px] text-slate-400 mt-0.5 truncate max-w-[160px]">
                          {c.id}
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <MaskedContactCell
                          recordId={`acct_${c.id}`}
                          scope={`account_${c.roleGroup}`}
                          phone={c.phone}
                          email={c.email}
                          revealed={Boolean(revealedPiiIds[`acct_${c.id}`])}
                          onToggleReveal={handleToggleRevealPii}
                        />
                      </td>

                      <td className="px-4 py-3 text-slate-600">{c.area}</td>

                      <td className="px-4 py-3 text-[11px]">
                        <div className="text-slate-700">
                          Last Booking: <strong className="text-slate-900">{formatShortDate(c.lastBookingDate)}</strong>
                        </div>
                        <div className="text-slate-600">
                          Completed Jobs: <strong className="text-emerald-700">{c.completedJobsCount}</strong>
                          <span className="text-slate-400"> ({c.bookingsCount} total)</span>
                        </div>
                      </td>

                      <td className="px-4 py-3 space-y-1.5">
                        <div>
                          {c.is_blocked ? (
                            <div>
                              <span className="badge bg-rose-100 text-rose-800 font-bold text-[10px]">
                                Blocked
                              </span>
                              {c.block_reason && (
                                <p className="text-[10px] text-rose-700 mt-0.5 max-w-[180px] truncate">
                                  {c.block_reason}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="badge bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                              <CheckCircle2 className="h-3 w-3 mr-1 inline" />
                              Active
                            </span>
                          )}
                        </div>
                        <div>
                          <button
                            type="button"
                            onClick={() => handleToggleAccountIsTest(c)}
                            className={`badge text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                              c.is_test
                                ? 'bg-violet-600 text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                            title="Toggle is_test flag (test rows remain visible here, excluded from production metrics)"
                          >
                            <FlaskConical className="h-2.5 w-2.5" />
                            <span>{c.is_test ? 'is_test: TRUE' : 'Mark Test'}</span>
                          </button>
                        </div>
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="flex flex-col items-end gap-1.5">
                          {c.roleGroup !== 'admin' && (
                            <div className="flex items-center justify-end gap-1.5">
                              {!c.is_blocked && c.fromDb && (
                                <input
                                  type="text"
                                  placeholder="Block reason (required) *"
                                  value={reasonVal}
                                  onChange={(e) =>
                                    setBlockReasonById((prev) => ({
                                      ...prev,
                                      [c.id]: e.target.value,
                                    }))
                                  }
                                  className="input py-1 px-2 text-[11px] w-40"
                                />
                              )}
                              <button
                                type="button"
                                disabled={togglingBlockId === c.id || !c.fromDb || isBlockDisabled}
                                title={
                                  !c.fromDb
                                    ? 'Guest / local booking without profile UUID'
                                    : isBlockDisabled
                                    ? 'Enter a mandatory Block reason (min 3 chars) first'
                                    : undefined
                                }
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
                          )}

                          {c.is_test && c.fromDb && c.roleGroup !== 'admin' && (
                            <button
                              type="button"
                              disabled={deletingAccountId === c.id}
                              onClick={() => handleDeleteTestAccount(c)}
                              className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 hover:underline cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>{deletingAccountId === c.id ? 'Deleting...' : 'Delete Test Account'}</span>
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
    </div>
  );
}
