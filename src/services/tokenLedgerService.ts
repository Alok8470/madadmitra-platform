import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { saveUserUpiIdToSupabase } from './authService';

export const SIGNUP_FREE_LEADS = 5;
export const LEAD_TOKEN_COST_INR = 10;
export const HELPER_UPI_REGEX = /^[a-zA-Z0-9._-]+@[a-zA-Z0-9]+$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LOCAL_LEDGER_PREFIX = 'madadmitra_token_ledger_v1_';

export type TokenLedgerReason =
  | 'signup_bonus'
  | 'job_accept'
  | 'customer_cancel_refund'
  | 'verified_topup'
  | 'admin_adjustment';

export interface TokenLedgerEntry {
  id: string;
  helper_id: string;
  user_id?: string | null;
  delta: number;
  reason: TokenLedgerReason;
  booking_id?: string | null;
  created_at: string;
}

export interface TokenLedgerSummary {
  balance: number;
  usedThisMonth: number;
  totalLeadsAccepted: number;
  entries: TokenLedgerEntry[];
}

export function isValidHelperUpiId(upi: string): boolean {
  const clean = upi.trim();
  return HELPER_UPI_REGEX.test(clean);
}

/**
 * Helper UPI ID is only visible to customers after the helper accepts / is assigned to the booking.
 */
export function isUpiVisibleForBookingStatus(status?: string | null): boolean {
  if (!status) return false;
  return status === 'accepted' || status === 'assigned' || status === 'in_progress' || status === 'completed';
}

function readLocalLedger(helperKey: string): TokenLedgerEntry[] {
  if (!helperKey || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(`${LOCAL_LEDGER_PREFIX}${helperKey}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalLedger(helperKey: string, entries: TokenLedgerEntry[]): void {
  if (!helperKey || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(`${LOCAL_LEDGER_PREFIX}${helperKey}`, JSON.stringify(entries));
  } catch {
    // ignore storage quota failures
  }
}

function summarizeEntries(entries: TokenLedgerEntry[]): TokenLedgerSummary {
  const rawBalance = entries.reduce((sum, entry) => sum + (Number(entry.delta) || 0), 0);
  const now = new Date();
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();

  let acceptsThisMonth = 0;
  let refundsThisMonth = 0;
  let totalAccepts = 0;
  let totalRefunds = 0;

  for (const entry of entries) {
    if (entry.reason === 'job_accept') totalAccepts += 1;
    if (entry.reason === 'customer_cancel_refund') totalRefunds += 1;

    const dt = new Date(entry.created_at);
    if (!Number.isNaN(dt.getTime()) && dt.getMonth() === currentMonth && dt.getFullYear() === currentYear) {
      if (entry.reason === 'job_accept') acceptsThisMonth += 1;
      if (entry.reason === 'customer_cancel_refund') refundsThisMonth += 1;
    }
  }

  return {
    balance: Math.max(0, rawBalance),
    usedThisMonth: Math.max(0, acceptsThisMonth - refundsThisMonth),
    totalLeadsAccepted: Math.max(0, totalAccepts - totalRefunds),
    entries,
  };
}

/**
 * Ensures the helper receives their one-time +5 signup_bonus in token_ledger (idempotent).
 */
export async function ensureSignupTokenBonus(
  helperKey: string,
  authUserId?: string | null
): Promise<void> {
  if (!helperKey) return;

  const validAuthUuid = authUserId && UUID_REGEX.test(authUserId) ? authUserId : null;

  if (isSupabaseConfigured && supabase && validAuthUuid) {
    try {
      const { data: existing } = await supabase
        .from('token_ledger')
        .select('id')
        .eq('helper_id', helperKey)
        .eq('reason', 'signup_bonus')
        .limit(1);

      if (!existing || existing.length === 0) {
        await supabase.from('token_ledger').insert({
          helper_id: helperKey,
          user_id: validAuthUuid,
          delta: SIGNUP_FREE_LEADS,
          reason: 'signup_bonus',
        });
      }
    } catch (err) {
      console.warn('token_ledger signup_bonus sync fallback:', err);
    }
  }

  const local = readLocalLedger(helperKey);
  if (!local.some((e) => e.reason === 'signup_bonus')) {
    const updated: TokenLedgerEntry[] = [
      ...local,
      {
        id: `tl_signup_${helperKey}`,
        helper_id: helperKey,
        user_id: validAuthUuid,
        delta: SIGNUP_FREE_LEADS,
        reason: 'signup_bonus',
        booking_id: null,
        created_at: new Date().toISOString(),
      },
    ];
    writeLocalLedger(helperKey, updated);
  }
}

/**
 * Computes helper token balance via SUM(delta) from public.token_ledger (with local fallback).
 */
export async function getTokenLedgerSummary(
  helperKey: string,
  authUserId?: string | null
): Promise<TokenLedgerSummary> {
  if (!helperKey) {
    return { balance: 0, usedThisMonth: 0, totalLeadsAccepted: 0, entries: [] };
  }

  await ensureSignupTokenBonus(helperKey, authUserId);

  const validAuthUuid = authUserId && UUID_REGEX.test(authUserId) ? authUserId : null;

  if (isSupabaseConfigured && supabase && validAuthUuid) {
    try {
      const safeHelperKey = helperKey.replace(/[^a-zA-Z0-9_-]/g, '');
      const orFilter = safeHelperKey
        ? `helper_id.eq.${safeHelperKey},user_id.eq.${validAuthUuid}`
        : `user_id.eq.${validAuthUuid}`;
      const { data, error } = await supabase
        .from('token_ledger')
        .select('*')
        .or(orFilter)
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data) && data.length > 0) {
        const mapped: TokenLedgerEntry[] = data.map((row: Record<string, unknown>) => ({
          id: String(row.id),
          helper_id: String(row.helper_id),
          user_id: typeof row.user_id === 'string' ? row.user_id : null,
          delta: Number(row.delta) || 0,
          reason: row.reason as TokenLedgerReason,
          booking_id: typeof row.booking_id === 'string' ? row.booking_id : null,
          created_at: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
        }));
        writeLocalLedger(helperKey, mapped);
        return summarizeEntries(mapped);
      }
    } catch (err) {
      console.warn('token_ledger read fallback:', err);
    }
  }

  return summarizeEntries(readLocalLedger(helperKey));
}

/**
 * Deducts 1 token (-1, reason = 'job_accept') ONLY when a helper accepts a job.
 */
export async function deductTokenOnJobAccept(
  helperKey: string,
  bookingId: string,
  authUserId?: string | null
): Promise<TokenLedgerSummary> {
  if (!helperKey || !bookingId) {
    return getTokenLedgerSummary(helperKey, authUserId);
  }

  await ensureSignupTokenBonus(helperKey, authUserId);
  const validAuthUuid = authUserId && UUID_REGEX.test(authUserId) ? authUserId : null;

  const local = readLocalLedger(helperKey);
  if (!local.some((e) => e.reason === 'job_accept' && e.booking_id === bookingId)) {
    const next: TokenLedgerEntry[] = [
      {
        id: `tl_accept_${bookingId}_${Date.now()}`,
        helper_id: helperKey,
        user_id: validAuthUuid,
        delta: -1,
        reason: 'job_accept',
        booking_id: bookingId,
        created_at: new Date().toISOString(),
      },
      ...local,
    ];
    writeLocalLedger(helperKey, next);
  }

  if (isSupabaseConfigured && supabase && validAuthUuid) {
    try {
      await supabase.from('token_ledger').insert({
        helper_id: helperKey,
        user_id: validAuthUuid,
        delta: -1,
        reason: 'job_accept',
        booking_id: bookingId,
      });
    } catch (err) {
      console.warn('token_ledger job_accept insert fallback:', err);
    }
  }

  return getTokenLedgerSummary(helperKey, authUserId);
}

/**
 * Credits 1 token back (+1, reason = 'customer_cancel_refund') when customer cancels an accepted job.
 */
export async function refundTokenOnCustomerCancel(
  helperKey: string,
  bookingId: string,
  helperUserId?: string | null
): Promise<void> {
  if (!helperKey || !bookingId) return;

  const validHelperUuid = helperUserId && UUID_REGEX.test(helperUserId) ? helperUserId : null;

  const local = readLocalLedger(helperKey);
  if (!local.some((e) => e.reason === 'customer_cancel_refund' && e.booking_id === bookingId)) {
    const next: TokenLedgerEntry[] = [
      {
        id: `tl_refund_${bookingId}_${Date.now()}`,
        helper_id: helperKey,
        user_id: validHelperUuid,
        delta: 1,
        reason: 'customer_cancel_refund',
        booking_id: bookingId,
        created_at: new Date().toISOString(),
      },
      ...local,
    ];
    writeLocalLedger(helperKey, next);
  }

  if (isSupabaseConfigured && supabase) {
    try {
      await supabase.from('token_ledger').insert({
        helper_id: helperKey,
        user_id: validHelperUuid,
        delta: 1,
        reason: 'customer_cancel_refund',
        booking_id: bookingId,
      });
    } catch (err) {
      console.warn('token_ledger customer_cancel_refund insert fallback:', err);
    }
  }
}

/**
 * Saves and validates helper's personal UPI ID across public.helpers and public.profiles.
 */
export async function saveHelperUpiId(
  helperId: string,
  authUserId: string | undefined | null,
  upiId: string
): Promise<{ success: boolean; upi_id: string; error?: string }> {
  const clean = upiId.trim();
  if (clean && !isValidHelperUpiId(clean)) {
    return {
      success: false,
      upi_id: clean,
      error: 'Enter a valid UPI ID (e.g. name@okaxis or 9876543210@ybl).',
    };
  }

  if (authUserId) {
    const profileOk = await saveUserUpiIdToSupabase(authUserId, clean);
    if (!profileOk && isSupabaseConfigured && supabase) {
      return {
        success: false,
        upi_id: clean,
        error: 'Could not save UPI ID to your account profile.',
      };
    }
  }

  if (isSupabaseConfigured && supabase) {
    try {
      let updateErr: { message?: string } | null = null;
      if (helperId && UUID_REGEX.test(helperId)) {
        const { error } = await supabase
          .from('helpers')
          .update({ upi_id: clean || null, updated_at: new Date().toISOString() })
          .eq('id', helperId);
        updateErr = error;
      } else if (authUserId && UUID_REGEX.test(authUserId)) {
        const { error } = await supabase
          .from('helpers')
          .update({ upi_id: clean || null, updated_at: new Date().toISOString() })
          .eq('user_id', authUserId);
        updateErr = error;
      }
      if (updateErr) {
        return {
          success: false,
          upi_id: clean,
          error: updateErr.message || 'Could not sync UPI ID to partner record.',
        };
      }
    } catch (err) {
      return {
        success: false,
        upi_id: clean,
        error: err instanceof Error ? err.message : 'Network error while saving UPI ID.',
      };
    }
  }

  return { success: true, upi_id: clean };
}

/**
 * Read-only token_ledger summary for Admin inspection (does not mint signup bonuses).
 */
export async function getHelperTokenLedgerForAdmin(
  helperKey: string,
  helperUserId?: string | null
): Promise<TokenLedgerSummary> {
  if (!helperKey) {
    return { balance: 0, usedThisMonth: 0, totalLeadsAccepted: 0, entries: [] };
  }

  const validHelperUuid = helperUserId && UUID_REGEX.test(helperUserId) ? helperUserId : null;
  if (isSupabaseConfigured && supabase) {
    try {
      const baseQuery = supabase
        .from('token_ledger')
        .select('*')
        .order('created_at', { ascending: false });

      const safeHelperKey = helperKey.replace(/[^a-zA-Z0-9_-]/g, '');
      const { data, error } = validHelperUuid && safeHelperKey
        ? await baseQuery.or(`helper_id.eq.${safeHelperKey},user_id.eq.${validHelperUuid}`)
        : validHelperUuid
        ? await baseQuery.eq('user_id', validHelperUuid)
        : await baseQuery.eq('helper_id', helperKey);

      if (!error && Array.isArray(data) && data.length > 0) {
        const mapped: TokenLedgerEntry[] = data.map((row: Record<string, unknown>) => ({
          id: String(row.id),
          helper_id: String(row.helper_id),
          user_id: typeof row.user_id === 'string' ? row.user_id : null,
          delta: Number(row.delta) || 0,
          reason: row.reason as TokenLedgerReason,
          booking_id: typeof row.booking_id === 'string' ? row.booking_id : null,
          created_at: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
        }));
        writeLocalLedger(helperKey, mapped);
        return summarizeEntries(mapped);
      }
    } catch (err) {
      console.warn('getHelperTokenLedgerForAdmin fallback:', err);
    }
  }

  return summarizeEntries(readLocalLedger(helperKey));
}

/**
 * Admin-only audited manual credit adjustment (+ or - tokens) with mandatory reason.
 * Writes directly to public.token_ledger (reason='admin_adjustment') and public.admin_audit_logs.
 */
export async function adjustHelperTokensAsAdmin(params: {
  helperKey: string;
  helperUserId?: string | null;
  helperName?: string;
  delta: number;
  reasonNote: string;
  adminId?: string | null;
  adminEmail?: string | null;
}): Promise<{ success: boolean; summary?: TokenLedgerSummary; error?: string }> {
  const { helperKey, helperUserId, helperName, delta, reasonNote, adminId, adminEmail } = params;
  const trimmedReason = reasonNote.trim();
  const intDelta = Math.trunc(Number(delta));

  if (!helperKey) {
    return { success: false, error: 'Missing helper identifier.' };
  }
  if (!Number.isFinite(intDelta) || intDelta === 0) {
    return { success: false, error: 'Credit adjustment delta must be a non-zero integer.' };
  }
  if (!trimmedReason || trimmedReason.length < 3) {
    return { success: false, error: 'A mandatory reason (at least 3 characters) is required for any credit adjustment.' };
  }

  const validHelperUuid = helperUserId && UUID_REGEX.test(helperUserId) ? helperUserId : null;
  const bookingRef = `ADMIN_ADJ:${trimmedReason.slice(0, 120)}`;
  const previousSummary = await getTokenLedgerSummary(helperKey, helperUserId);

  if (isSupabaseConfigured && supabase) {
    const { error: ledgerErr } = await supabase.from('token_ledger').insert({
      helper_id: helperKey,
      user_id: validHelperUuid,
      delta: intDelta,
      reason: 'admin_adjustment',
      booking_id: bookingRef,
    });

    if (ledgerErr) {
      return {
        success: false,
        error: ledgerErr.message || 'Could not record manual credit adjustment in token_ledger.',
      };
    }

    const { error: auditErr } = await supabase.from('admin_audit_logs').insert([
      {
        admin_id: adminId || null,
        admin_email: adminEmail || null,
        action: 'manual_token_adjustment',
        previous_value: String(previousSummary.balance),
        new_value: String(previousSummary.balance + intDelta),
        details: {
          helper_id: helperKey,
          helper_name: helperName || null,
          delta: intDelta,
          reason: trimmedReason,
        },
      },
    ]);

    if (auditErr) {
      console.warn('admin_audit_logs token adjustment warning:', auditErr.message);
    }

    // Best-effort sync of cached lead_tokens_balance column on public.helpers
    if (UUID_REGEX.test(helperKey)) {
      await supabase
        .from('helpers')
        .update({
          lead_tokens_balance: Math.max(0, previousSummary.balance + intDelta),
          updated_at: new Date().toISOString(),
        })
        .eq('id', helperKey);
    }
  }

  const local = readLocalLedger(helperKey);
  const nextLocal: TokenLedgerEntry[] = [
    {
      id: `tl_admin_${Date.now()}`,
      helper_id: helperKey,
      user_id: validHelperUuid,
      delta: intDelta,
      reason: 'admin_adjustment',
      booking_id: bookingRef,
      created_at: new Date().toISOString(),
    },
    ...local,
  ];
  writeLocalLedger(helperKey, nextLocal);

  const updatedSummary = await getTokenLedgerSummary(helperKey, helperUserId);
  return { success: true, summary: updatedSummary };
}
