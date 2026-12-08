import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { getLocalDateString } from '../utils/formatters';
import type { Booking, BookingStatus, ServiceId } from '../types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SERVICE_NAME_TO_ID: Record<string, ServiceId> = {
  cook: 'cook',
  'home cook': 'cook',
  'home cook (chef)': 'cook',
  cleaner: 'cleaner',
  'house maid': 'cleaner',
  'house maid & cleaning': 'cleaner',
  electrician: 'electrician',
  'electrician & repair': 'electrician',
  plumber: 'plumber',
  'plumber & sanitary': 'plumber',
  carpenter: 'carpenter',
  'carpenter & woodwork': 'carpenter',
  painter: 'painter',
  'painter & wall touchup': 'painter',
};

export function resolveServiceIdFromName(raw?: string | null): ServiceId {
  if (!raw) return 'cleaner';
  const normalized = raw.trim().toLowerCase();
  if (SERVICE_NAME_TO_ID[normalized]) return SERVICE_NAME_TO_ID[normalized];
  if (normalized.includes('maid') || normalized.includes('clean')) return 'cleaner';
  if (normalized.includes('cook') || normalized.includes('chef')) return 'cook';
  if (normalized.includes('electr')) return 'electrician';
  if (normalized.includes('plumb')) return 'plumber';
  if (normalized.includes('carpent')) return 'carpenter';
  if (normalized.includes('paint')) return 'painter';
  return 'cleaner';
}

export function isUpcomingBookingStatus(status?: BookingStatus | string | null): boolean {
  return (
    status === 'upcoming' ||
    status === 'accepted' ||
    status === 'in_progress' ||
    status === 'broadcasted' ||
    status === 'pending' ||
    status === 'en_route' ||
    status === 'searching_helper' ||
    status === 'assigned' ||
    status === 'manual_needed'
  );
}

export interface InsertBookingParams {
  customerId: string;
  serviceName: string;
  serviceId?: ServiceId;
  area: string;
  landmark: string;
  amount: number;
  platformFee: number;
  city?: string;
}

export interface InsertBookingResult {
  success: boolean;
  booking?: Booking;
  error?: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapDbBookingRowToBooking(row: Record<string, any>): Booking {
  const serviceId = resolveServiceIdFromName(row.service_name || row.service);
  const amount = Number(row.amount ?? 0);
  const platformFee = Number(row.platform_fee ?? 0);
  const totalAmount = Number(row.total_amount ?? amount + platformFee);
  const status = (row.status as BookingStatus) || 'pending';
  const city = row.city || 'Deoria';
  const area = row.area || 'Deoria';
  const landmark = row.landmark || '';

  let formattedDate = row.booking_date || '';
  if (!formattedDate && row.created_at) {
    const dt = new Date(row.created_at);
    formattedDate = Number.isNaN(dt.getTime()) ? getLocalDateString() : getLocalDateString(dt);
  }

  return {
    id: String(row.id),
    bookingCode: row.booking_code || `MM-${String(row.id).replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase()}`,
    customerId: row.customer_id || undefined,
    customerName: row.customer_name || undefined,
    customerPhone: row.customer_phone || undefined,
    workerId: row.assigned_helper_id || row.worker_id || '',
    workerName:
      row.worker_name ||
      (status === 'pending' || status === 'searching_helper'
        ? 'Assigning Verified Helper...'
        : 'Verified Helper'),
    workerPhone: row.worker_phone || '',
    workerUpiId: row.worker_upi_id || undefined,
    service: serviceId,
    date: formattedDate || getLocalDateString(),
    time: row.booking_time || 'Scheduled Visit',
    status,
    paymentStatus: row.payment_status || (platformFee === 0 ? 'promo_waived' : 'booking_fee_paid'),
    payment_ref: row.payment_ref || null,
    fee: platformFee,
    platform_fee: platformFee,
    amount,
    totalAmount,
    city,
    area,
    landmark,
    address: row.address || [landmark, area, city].filter(Boolean).join(', '),
    notes: row.notes || row.service_name || undefined,
    assigned_helper_id: row.assigned_helper_id || null,
    preferred_helper_id: row.preferred_helper_id || null,
    current_offer_helper_id: row.current_offer_helper_id || null,
    offer_expires_at: row.offer_expires_at || null,
    attempt_count: row.attempt_count ?? 1,
    rejected_helper_ids: Array.isArray(row.rejected_helper_ids) ? row.rejected_helper_ids : [],
    createdAt: row.created_at || new Date().toISOString(),
    acceptedAt:
      row.accepted_at ||
      row.assigned_at ||
      (status === 'accepted' || status === 'assigned' || status === 'in_progress' || status === 'completed'
        ? row.updated_at || undefined
        : undefined),
    updatedAt: row.updated_at || undefined,
    is_test: Boolean(row.is_test),
  };
}

/**
 * Inserts a new booking into public.bookings using strictly valid schema columns:
 * customer_id, status: 'pending', city: 'Deoria', area, landmark, service_name, amount, platform_fee.
 */
export async function insertBookingToSupabase(
  params: InsertBookingParams
): Promise<InsertBookingResult> {
  if (!params.customerId) {
    return { success: false, error: 'Please sign in before placing a booking.' };
  }

  if (isSupabaseConfigured && supabase) {
    let effectiveCustomerId = params.customerId;
    try {
      const { data: authData } = await supabase.auth.getUser();
      if (authData?.user?.id) {
        effectiveCustomerId = authData.user.id;
      }
    } catch {
      // keep params.customerId
    }

    if (!UUID_REGEX.test(effectiveCustomerId)) {
      return {
        success: false,
        error: 'Your login session is invalid or expired. Please sign out and sign in again.',
      };
    }

    const payload = {
      customer_id: effectiveCustomerId,
      status: 'pending',
      city: params.city || 'Deoria',
      area: params.area.trim(),
      landmark: params.landmark.trim(),
      service_name: params.serviceName.trim(),
      amount: Math.max(0, Math.round(params.amount)),
      platform_fee: Math.max(0, Math.round(params.platformFee)),
    };

    try {
      const { data, error } = await supabase
        .from('bookings')
        .insert([payload])
        .select('*')
        .single();

      if (error || !data) {
        console.error('Supabase public.bookings insert error:', error);
        return {
          success: false,
          error: error?.message || 'Could not create booking in database. Please try again.',
        };
      }

      return {
        success: true,
        booking: mapDbBookingRowToBooking(data),
      };
    } catch (err: unknown) {
      console.error('Exception inserting booking:', err);
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Network error while saving your booking. Please try again.',
      };
    }
  }

  // Fallback only when Supabase env vars are not configured (local mock mode)
  const localId = `b_${Date.now()}`;
  return {
    success: true,
    booking: mapDbBookingRowToBooking({
      id: localId,
      customer_id: params.customerId,
      status: 'pending',
      city: params.city || 'Deoria',
      area: params.area.trim(),
      landmark: params.landmark.trim(),
      service_name: params.serviceName.trim(),
      amount: Math.max(0, Math.round(params.amount)),
      platform_fee: Math.max(0, Math.round(params.platformFee)),
      created_at: new Date().toISOString(),
    }),
  };
}

/**
 * Fetches bookings belonging to the signed-in customer from public.bookings.
 */
export async function fetchCustomerBookingsFromSupabase(userId?: string | null): Promise<Booking[]> {
  if (!isSupabaseConfigured || !supabase || !userId || !UUID_REGEX.test(userId)) {
    return [];
  }

  try {
    const { data, error } = await supabase
      .from('bookings')
      .select('*')
      .eq('customer_id', userId)
      .order('created_at', { ascending: false });

    if (error || !Array.isArray(data)) {
      if (error) console.warn('Could not fetch bookings from Supabase:', error.message);
      return [];
    }

    return data.map(mapDbBookingRowToBooking);
  } catch (err) {
    console.warn('Exception fetching customer bookings:', err);
    return [];
  }
}
