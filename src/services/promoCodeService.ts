import { supabase, isSupabaseConfigured } from '../lib/supabase';

export type PromoDiscountType = 'full_waiver' | 'flat' | 'percentage';

export interface PromoCodeRecord {
  id: string;
  code: string;
  discount_type: PromoDiscountType;
  discount_value: number;
  max_total_uses: number | null;
  per_account_limit: number;
  starts_at: string;
  expires_at: string | null;
  is_active: boolean;
  created_at: string;
  updated_at?: string;
}

const LOCAL_PROMO_CODES_KEY = 'madadmitra_promo_codes_v1';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const DEFAULT_SEED_PROMO_CODES: PromoCodeRecord[] = [
  {
    id: 'promo_madaddo_default',
    code: 'MADADDO',
    discount_type: 'full_waiver',
    discount_value: 100,
    max_total_uses: 500,
    per_account_limit: 1,
    starts_at: '2026-10-01T00:00:00.000Z',
    expires_at: null,
    is_active: true,
    created_at: '2026-10-01T00:00:00.000Z',
  },
];

function readLocalPromoCodes(): PromoCodeRecord[] {
  if (typeof localStorage === 'undefined') return [...DEFAULT_SEED_PROMO_CODES];
  try {
    const raw = localStorage.getItem(LOCAL_PROMO_CODES_KEY);
    if (!raw) return [...DEFAULT_SEED_PROMO_CODES];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : [...DEFAULT_SEED_PROMO_CODES];
  } catch {
    return [...DEFAULT_SEED_PROMO_CODES];
  }
}

function writeLocalPromoCodes(list: PromoCodeRecord[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_PROMO_CODES_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

function mapPromoCodeRow(row: Record<string, unknown>): PromoCodeRecord {
  return {
    id: String(row.id),
    code: String(row.code || '').trim().toUpperCase(),
    discount_type: (row.discount_type as PromoDiscountType) || 'full_waiver',
    discount_value: Number(row.discount_value ?? 100),
    max_total_uses:
      row.max_total_uses !== null && row.max_total_uses !== undefined
        ? Number(row.max_total_uses)
        : null,
    per_account_limit: Math.max(1, Number(row.per_account_limit ?? 1)),
    starts_at: String(row.starts_at || row.created_at || new Date().toISOString()),
    expires_at: row.expires_at ? String(row.expires_at) : null,
    is_active: row.is_active !== false,
    created_at: String(row.created_at || new Date().toISOString()),
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
  };
}

export async function fetchPromoCodesForAdmin(): Promise<PromoCodeRecord[]> {
  if (isSupabaseConfigured && supabase) {
    try {
      const { data, error } = await supabase
        .from('promo_codes')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data) && data.length > 0) {
        const mapped = data.map(mapPromoCodeRow);
        writeLocalPromoCodes(mapped);
        return mapped;
      }
    } catch (err) {
      console.warn('fetchPromoCodesForAdmin fallback:', err);
    }
  }
  return readLocalPromoCodes();
}

export async function savePromoCodeAsAdmin(params: {
  id?: string;
  code: string;
  discount_type: PromoDiscountType;
  discount_value: number;
  max_total_uses: number | null;
  per_account_limit: number;
  starts_at: string;
  expires_at: string | null;
  is_active: boolean;
  adminId?: string | null;
  adminEmail?: string | null;
}): Promise<{ success: boolean; record?: PromoCodeRecord; error?: string }> {
  const cleanCode = params.code.trim().toUpperCase();
  if (!/^[A-Z0-9_-]{3,24}$/.test(cleanCode)) {
    return {
      success: false,
      error: 'Promo code must be 3–24 uppercase letters/numbers (no spaces).',
    };
  }

  const nowIso = new Date().toISOString();
  const payload = {
    code: cleanCode,
    discount_type: params.discount_type,
    discount_value: Math.max(0, Number(params.discount_value) || 0),
    max_total_uses:
      params.max_total_uses !== null &&
      params.max_total_uses !== undefined &&
      Number.isFinite(Number(params.max_total_uses)) &&
      Number(params.max_total_uses) >= 0
        ? Math.trunc(Number(params.max_total_uses))
        : null,
    per_account_limit: Math.max(1, Math.trunc(Number(params.per_account_limit) || 1)),
    starts_at: params.starts_at || nowIso,
    expires_at: params.expires_at || null,
    is_active: Boolean(params.is_active),
    updated_at: nowIso,
  };

  if (isSupabaseConfigured && supabase) {
    const isExistingUuid = params.id && UUID_REGEX.test(params.id);
    const { data, error } = isExistingUuid
      ? await supabase
          .from('promo_codes')
          .update(payload)
          .eq('id', params.id)
          .select('*')
          .single()
      : await supabase
          .from('promo_codes')
          .upsert(payload, { onConflict: 'code' })
          .select('*')
          .single();

    if (error || !data) {
      return {
        success: false,
        error: error?.message || 'Could not save promo code in public.promo_codes.',
      };
    }

    const mapped = mapPromoCodeRow(data);
    await supabase.from('admin_audit_logs').insert([
      {
        admin_id: params.adminId || null,
        admin_email: params.adminEmail || null,
        action: isExistingUuid ? 'promo_code_updated' : 'promo_code_created',
        new_value: mapped.code,
        details: {
          promo_code_id: mapped.id,
          discount_type: mapped.discount_type,
          discount_value: mapped.discount_value,
          is_active: mapped.is_active,
        },
      },
    ]);

    const current = readLocalPromoCodes();
    writeLocalPromoCodes([mapped, ...current.filter((p) => p.id !== mapped.id && p.code !== mapped.code)]);
    return { success: true, record: mapped };
  }

  const localRecord: PromoCodeRecord = {
    id: params.id || `promo_${Date.now()}`,
    ...payload,
    created_at: nowIso,
  };
  const current = readLocalPromoCodes();
  writeLocalPromoCodes([
    localRecord,
    ...current.filter((p) => p.id !== localRecord.id && p.code !== localRecord.code),
  ]);
  return { success: true, record: localRecord };
}

export async function togglePromoCodeActiveAsAdmin(params: {
  promo: PromoCodeRecord;
  adminId?: string | null;
  adminEmail?: string | null;
}): Promise<{ success: boolean; record?: PromoCodeRecord; error?: string }> {
  const nextActive = !params.promo.is_active;
  const nowIso = new Date().toISOString();

  if (isSupabaseConfigured && supabase) {
    if (!UUID_REGEX.test(params.promo.id)) {
      return {
        success: false,
        error: 'Promo code must be saved in database before toggling active status.',
      };
    }
    const { data, error } = await supabase
      .from('promo_codes')
      .update({ is_active: nextActive, updated_at: nowIso })
      .eq('id', params.promo.id)
      .select('*')
      .single();

    if (error || !data) {
      return {
        success: false,
        error: error?.message || 'Failed to update promo code status.',
      };
    }

    await supabase.from('admin_audit_logs').insert([
      {
        admin_id: params.adminId || null,
        admin_email: params.adminEmail || null,
        action: 'promo_code_toggled',
        previous_value: String(params.promo.is_active),
        new_value: String(nextActive),
        details: { promo_code_id: params.promo.id, code: params.promo.code },
      },
    ]);

    const mapped = mapPromoCodeRow(data);
    const updatedList = readLocalPromoCodes().map((p) => (p.id === mapped.id ? mapped : p));
    writeLocalPromoCodes(updatedList);
    return { success: true, record: mapped };
  }

  const updatedRecord: PromoCodeRecord = {
    ...params.promo,
    is_active: nextActive,
    updated_at: nowIso,
  };
  writeLocalPromoCodes(readLocalPromoCodes().map((p) => (p.id === params.promo.id ? updatedRecord : p)));
  return { success: true, record: updatedRecord };
}
