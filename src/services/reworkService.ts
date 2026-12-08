import { supabase, isSupabaseConfigured } from '../lib/supabase';
import type { Booking } from '../types';

export type ReworkStatus = 'open' | 'in_progress' | 'resolved' | 'closed';

export const REWORK_WINDOW_MS = 48 * 60 * 60 * 1000;

export interface ReworkRequestRecord {
  id: string;
  booking_id: string;
  booking_code?: string | null;
  customer_id?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  helper_id?: string | null;
  helper_name?: string | null;
  service_name?: string | null;
  area?: string | null;
  issue_summary: string;
  status: ReworkStatus;
  admin_notes?: string | null;
  deadline_at?: string | null;
  resolved_at?: string | null;
  created_at: string;
  updated_at?: string;
}

const LOCAL_REWORK_KEY = 'madadmitra_rework_requests_v1';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readLocalReworkRequests(): ReworkRequestRecord[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_REWORK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalReworkRequests(records: ReworkRequestRecord[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_REWORK_KEY, JSON.stringify(records));
  } catch {
    // ignore storage errors
  }
}

export function getBookingCompletionAnchorIso(b: Pick<Booking, 'completedAt' | 'updatedAt' | 'createdAt' | 'date'>): string | null {
  if (b.completedAt) return b.completedAt;
  if (b.updatedAt) return b.updatedAt;
  if (b.createdAt) return b.createdAt;
  if (b.date && /^\d{4}-\d{2}-\d{2}$/.test(b.date)) {
    return `${b.date}T12:00:00`;
  }
  return null;
}

export function isBookingEligibleFor48HourRework(
  b: Pick<Booking, 'status' | 'completedAt' | 'updatedAt' | 'createdAt' | 'date'>,
  nowMs = Date.now()
): { eligible: boolean; remainingMs: number; deadlineIso: string | null } {
  if (b.status !== 'completed') {
    return { eligible: false, remainingMs: 0, deadlineIso: null };
  }
  const anchorIso = getBookingCompletionAnchorIso(b);
  if (!anchorIso) {
    return { eligible: false, remainingMs: 0, deadlineIso: null };
  }
  const anchorMs = new Date(anchorIso).getTime();
  if (Number.isNaN(anchorMs)) {
    return { eligible: false, remainingMs: 0, deadlineIso: null };
  }
  const deadlineMs = anchorMs + REWORK_WINDOW_MS;
  const remainingMs = deadlineMs - nowMs;
  return {
    eligible: remainingMs > 0,
    remainingMs: Math.max(0, remainingMs),
    deadlineIso: new Date(deadlineMs).toISOString(),
  };
}

export function formatReworkCountdown(
  deadlineIso?: string | null,
  createdAt?: string | null,
  nowMs = Date.now()
): { expired: boolean; label: string; remainingMs: number } {
  let targetMs = deadlineIso ? new Date(deadlineIso).getTime() : NaN;
  if (Number.isNaN(targetMs) && createdAt) {
    const createdMs = new Date(createdAt).getTime();
    if (!Number.isNaN(createdMs)) {
      targetMs = createdMs + REWORK_WINDOW_MS;
    }
  }
  if (Number.isNaN(targetMs)) {
    return { expired: false, label: '48h SLA active', remainingMs: REWORK_WINDOW_MS };
  }

  const remainingMs = targetMs - nowMs;
  if (remainingMs <= 0) {
    return { expired: true, label: '48h SLA Expired', remainingMs: 0 };
  }

  const totalSecs = Math.floor(remainingMs / 1000);
  const hrs = Math.floor(totalSecs / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;
  return {
    expired: false,
    label: `${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s left`,
    remainingMs,
  };
}

export async function createReworkRequest(params: {
  bookingId: string;
  bookingCode?: string | null;
  customerId?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  helperId?: string | null;
  helperName?: string | null;
  serviceName?: string | null;
  area?: string | null;
  issueSummary: string;
  deadlineAt?: string | null;
}): Promise<{ success: boolean; record?: ReworkRequestRecord; error?: string }> {
  const nowIso = new Date().toISOString();
  const defaultDeadline = params.deadlineAt || new Date(Date.now() + REWORK_WINDOW_MS).toISOString();
  const validCustomerUuid =
    params.customerId && UUID_REGEX.test(params.customerId) ? params.customerId : null;

  const localRecord: ReworkRequestRecord = {
    id: `rw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    booking_id: params.bookingId,
    booking_code: params.bookingCode || null,
    customer_id: validCustomerUuid,
    customer_name: params.customerName || null,
    customer_phone: params.customerPhone || null,
    helper_id: params.helperId || null,
    helper_name: params.helperName || null,
    service_name: params.serviceName || null,
    area: params.area || null,
    issue_summary: params.issueSummary.trim() || '48-Hour Re-work Support Requested',
    status: 'open',
    admin_notes: null,
    deadline_at: defaultDeadline,
    created_at: nowIso,
    updated_at: nowIso,
  };

  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from('rework_requests')
        .insert({
          booking_id: localRecord.booking_id,
          booking_code: localRecord.booking_code,
          customer_id: validCustomerUuid,
          customer_name: localRecord.customer_name,
          customer_phone: localRecord.customer_phone,
          helper_id: localRecord.helper_id,
          helper_name: localRecord.helper_name,
          service_name: localRecord.service_name,
          area: localRecord.area,
          issue_summary: localRecord.issue_summary,
          status: 'open',
          deadline_at: defaultDeadline,
        })
        .select('*')
        .single();

      if (error || !data) {
        return {
          success: false,
          error: error?.message || 'Failed to submit rework request.',
        };
      }

      const mapped = data as ReworkRequestRecord;
      const current = readLocalReworkRequests();
      writeLocalReworkRequests([mapped, ...current.filter((r) => r.id !== mapped.id)]);
      return { success: true, record: mapped };
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Network error submitting rework request.',
      };
    }
  }

  const current = readLocalReworkRequests();
  writeLocalReworkRequests([localRecord, ...current]);
  return { success: true, record: localRecord };
}

export async function fetchCustomerReworkRequests(
  customerId?: string | null
): Promise<ReworkRequestRecord[]> {
  const localRecords = readLocalReworkRequests().filter((r) =>
    customerId ? !r.customer_id || r.customer_id === customerId : true
  );
  if (!isSupabaseConfigured || !supabase || !customerId || !UUID_REGEX.test(customerId)) {
    return localRecords;
  }

  try {
    const { data, error } = await supabase
      .from('rework_requests')
      .select('*')
      .eq('customer_id', customerId)
      .order('created_at', { ascending: false });

    if (!error && Array.isArray(data)) {
      const dbRecords = data as ReworkRequestRecord[];
      const seenIds = new Set(dbRecords.map((r) => r.id));
      return [
        ...dbRecords,
        ...localRecords.filter((r) => !seenIds.has(r.id) && r.id.startsWith('rw_')),
      ];
    }
  } catch (err) {
    console.warn('fetchCustomerReworkRequests fallback:', err);
  }
  return localRecords;
}

export async function fetchReworkRequestsForAdmin(): Promise<ReworkRequestRecord[]> {
  const localRecords = readLocalReworkRequests();
  if (!isSupabaseConfigured || !supabase) {
    return localRecords;
  }

  try {
    const { data, error } = await supabase
      .from('rework_requests')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);

    if (!error && Array.isArray(data)) {
      const dbRecords = data as ReworkRequestRecord[];
      const seenIds = new Set(dbRecords.map((r) => r.id));
      return [
        ...dbRecords,
        ...localRecords.filter((r) => !seenIds.has(r.id) && r.id.startsWith('rw_')),
      ];
    }
  } catch (err) {
    console.warn('fetchReworkRequestsForAdmin fallback:', err);
  }

  return localRecords;
}

export async function updateReworkRequestStatus(params: {
  id: string;
  status: ReworkStatus;
  adminNotes?: string | null;
  adminId?: string | null;
  adminEmail?: string | null;
}): Promise<{ success: boolean; error?: string }> {
  const nowIso = new Date().toISOString();
  const isResolved = params.status === 'resolved' || params.status === 'closed';

  if (isSupabaseConfigured && supabase && UUID_REGEX.test(params.id)) {
    const { error } = await supabase
      .from('rework_requests')
      .update({
        status: params.status,
        admin_notes: params.adminNotes ?? null,
        resolved_at: isResolved ? nowIso : null,
        updated_at: nowIso,
      })
      .eq('id', params.id);

    if (error) {
      return { success: false, error: error.message };
    }

    await supabase.from('admin_audit_logs').insert([
      {
        admin_id: params.adminId || null,
        admin_email: params.adminEmail || null,
        action: 'rework_request_updated',
        new_value: params.status,
        details: {
          rework_id: params.id,
          admin_notes: params.adminNotes || null,
        },
      },
    ]);
  }

  const updatedLocal = readLocalReworkRequests().map((r) =>
    r.id === params.id
      ? {
          ...r,
          status: params.status,
          admin_notes: params.adminNotes ?? r.admin_notes,
          resolved_at: isResolved ? nowIso : null,
          updated_at: nowIso,
        }
      : r
  );
  writeLocalReworkRequests(updatedLocal);

  return { success: true };
}
