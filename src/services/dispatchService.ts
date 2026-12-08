import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { getPlatformFee } from './pricingService';
import { getLocalDateString, toTitleCase } from '../utils/formatters';
import { ensureValidUuid } from './helperService';
import type { Worker } from '../types';

// Approximate coordinates for Deoria main localities and tehsils
export const DEORIA_AREA_COORDINATES: Record<string, { lat: number; lng: number }> = {
  'raghav nagar': { lat: 26.5024, lng: 83.7785 },
  'bhatwaliya': { lat: 26.505, lng: 83.774 },
  'civil lines': { lat: 26.5055, lng: 83.782 },
  'subhash chowk': { lat: 26.501, lng: 83.776 },
  'kasia road': { lat: 26.5015, lng: 83.777 },
  'malviya road': { lat: 26.5038, lng: 83.7798 },
  'cc road': { lat: 26.5035, lng: 83.779 },
  'garulpar': { lat: 26.508, lng: 83.775 },
  'uma nagar': { lat: 26.498, lng: 83.784 },
  'station road': { lat: 26.5005, lng: 83.781 },
  'saket nagar': { lat: 26.504, lng: 83.787 },
  'deoria khas': { lat: 26.494, lng: 83.769 },
  'ramnath deoria': { lat: 26.491, lng: 83.788 },
  'new colony': { lat: 26.507, lng: 83.78 },
  'salempur': { lat: 26.3005, lng: 83.9288 },
  'bhatpar rani': { lat: 26.2167, lng: 84.0333 },
  'rudrapur': { lat: 26.442, lng: 83.618 },
  'barhaj': { lat: 26.275, lng: 83.754 },
  'gauri bazar': { lat: 26.578, lng: 83.682 },
  'rampur karkhana': { lat: 26.566, lng: 83.82 },
  'lar': { lat: 26.205, lng: 83.97 },
  'baitalpur': { lat: 26.545, lng: 83.73 },
  'tarkulwa': { lat: 26.602, lng: 83.88 },
  'bhaluani': { lat: 26.35, lng: 83.79 },
  'deoria': { lat: 26.5024, lng: 83.7785 },
};

export interface LocalityDistanceResult {
  distanceKm: number | null;
  displayLabel: string;
  isSameLocality: boolean;
}

/**
 * Finds approximate coordinates for a named Deoria locality without live GPS
 */
export function findLocalityCoordinates(areaName?: string): { lat: number; lng: number } | null {
  if (!areaName) return null;
  const lower = areaName
    .toLowerCase()
    .replace(/\(coming soon\)/i, '')
    .replace(/\(.*\)/, '')
    .trim();
  for (const [key, coords] of Object.entries(DEORIA_AREA_COORDINATES)) {
    if (key === 'deoria') continue;
    if (lower === key || lower.includes(key) || key.includes(lower)) {
      return coords;
    }
  }
  return null;
}

/**
 * Calculates zero-API locality-to-locality distance between customer's area and helper's primary area
 */
export function getLocalityDistanceInfo(
  customerAreaRaw?: string,
  helperAreaRaw?: string
): LocalityDistanceResult {
  const helperArea = (helperAreaRaw || '').trim();
  const cleanHelper = helperArea.toLowerCase().replace(/\(.*\)/, '').trim();

  // If helper area is missing
  if (!cleanHelper) {
    return {
      distanceKm: null,
      displayLabel: '📍 Deoria Hub',
      isSameLocality: false,
    };
  }

  const customerArea = (customerAreaRaw || '').trim();
  const cleanCustomer = customerArea.toLowerCase().replace(/\(.*\)/, '').trim();

  // If customer area is "Deoria (All Areas)" or empty
  const isAllAreas =
    !cleanCustomer ||
    cleanCustomer.includes('all areas') ||
    cleanCustomer.includes('all deoria') ||
    cleanCustomer === 'deoria';

  const formatFallbackLabel = (area: string, clean: string) =>
    clean === 'deoria' ? '📍 Deoria' : `📍 ${toTitleCase(area, area)}, Deoria`;

  if (isAllAreas) {
    return {
      distanceKm: null,
      displayLabel: formatFallbackLabel(helperArea, cleanHelper),
      isSameLocality: false,
    };
  }

  // If both are in the same Deoria locality (case-insensitive or substring match)
  const isSame =
    cleanCustomer === cleanHelper ||
    cleanCustomer.includes(cleanHelper) ||
    cleanHelper.includes(cleanCustomer);

  if (isSame) {
    return {
      distanceKm: 0.5,
      displayLabel: '📍 ~0.5 km away • Same Locality',
      isSameLocality: true,
    };
  }

  // Look up coordinates
  const customerCoords = findLocalityCoordinates(cleanCustomer);
  const helperCoords = findLocalityCoordinates(cleanHelper);

  if (!customerCoords || !helperCoords) {
    return {
      distanceKm: null,
      displayLabel: formatFallbackLabel(helperArea, cleanHelper),
      isSameLocality: false,
    };
  }

  const rawDist = calculateDistanceKm(
    customerCoords.lat,
    customerCoords.lng,
    helperCoords.lat,
    helperCoords.lng
  );

  if (rawDist <= 0.6) {
    return {
      distanceKm: 0.5,
      displayLabel: '📍 ~0.5 km away • Same Locality',
      isSameLocality: true,
    };
  }

  const rounded = Math.round(rawDist * 10) / 10;
  return {
    distanceKm: rounded,
    displayLabel: `📍 ~${rounded.toFixed(1)} km away`,
    isSameLocality: false,
  };
}

/**
 * Resolves GPS coordinates for a locality name, falling back to central Deoria
 */
export function getCoordinatesForArea(areaName?: string): { lat: number; lng: number } {
  if (!areaName) return DEORIA_AREA_COORDINATES['deoria'];
  const lower = areaName.toLowerCase().replace(/\(coming soon\)/i, '').trim();
  for (const [key, coords] of Object.entries(DEORIA_AREA_COORDINATES)) {
    if (lower.includes(key) || key.includes(lower)) {
      return coords;
    }
  }
  return DEORIA_AREA_COORDINATES['deoria'];
}

/**
 * Haversine formula to compute great-circle distance in kilometers between two GPS points
 */
export function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Earth's radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
}

export interface FindHelperParams {
  serviceCategory: string;
  customerArea: string;
  customerLat?: number;
  customerLng?: number;
  rejectedHelperIds?: string[];
  localWorkers?: Worker[];
  preferredHelperId?: string;
}

export interface HelperMatchWithScore {
  worker: Worker;
  tier: 0 | 1 | 2 | 3;
  matchType: 'primary_area' | 'serviceable_area' | 'general_area';
  distanceKm: number;
}

/**
 * Finds the best available helper matching:
 * - is_verified === true
 * - is_online === true
 * - requested service_category
 * - id NOT in rejected_helper_ids
 *
 * Prioritizes:
 * 1. primary_area match
 * 2. serviceable_areas match
 * 3. closest GPS distance (if coordinates are available)
 */
export async function findBestAvailableHelper(
  params: FindHelperParams
): Promise<HelperMatchWithScore | null> {
  const {
    serviceCategory,
    customerArea,
    customerLat,
    customerLng,
    rejectedHelperIds = [],
    localWorkers = [],
  } = params;

  const cleanCustomerArea = customerArea.toLowerCase().replace(/\(coming soon\)/i, '').trim();
  const customerCoords =
    customerLat !== undefined && customerLng !== undefined
      ? { lat: customerLat, lng: customerLng }
      : getCoordinatesForArea(cleanCustomerArea);

  const candidatePool: Worker[] = [];
  const seenIds = new Set<string>();

  // 1. Fetch from Supabase helpers table (or workers table fallback)
  if (isSupabaseConfigured && supabase) {
    try {
      // 1a. Primary: public.helpers table
      const { data: helpersData, error: helpersErr } = await supabase
        .from('helpers')
        .select('*')
        .eq('is_online', true)
        .eq('is_verified', true);

      if (!helpersErr && Array.isArray(helpersData) && helpersData.length > 0) {
        helpersData.forEach((row) => {
          if (row.is_suspended) return;
          if (row.verification_status && row.verification_status !== 'verified') return;
          const srv = (row.service_category || row.service || '').toLowerCase();
          if (srv === serviceCategory.toLowerCase() && !rejectedHelperIds.includes(row.id)) {
            const latNum = row.lat !== null && row.lat !== undefined ? Number(row.lat) : NaN;
            const lngNum = row.lng !== null && row.lng !== undefined ? Number(row.lng) : NaN;
            const mappedWorker: Worker = {
              id: row.id,
              user_id: row.user_id || undefined,
              name: row.full_name || row.name || 'Service Partner',
              phone: row.phone || '',
              service: row.service_category || 'cook',
              service_category: row.service_category || 'cook',
              rating: Number(row.rating) || 5.0,
              jobs: Number(row.jobs_count) || 0,
              area: row.primary_area || row.area || 'Deoria',
              primary_area: row.primary_area || row.area || 'Deoria',
              serviceable_areas: Array.isArray(row.serviceable_areas) ? row.serviceable_areas : [row.primary_area || 'Deoria'],
              city: row.city || 'Deoria',
              online: true,
              is_online: true,
              verified: true,
              is_verified: true,
              verification_status: 'verified',
              pricePerVisit: Number(row.price_per_visit) || 200,
              avatarColor: row.avatar_color || 'bg-brand-600',
              lat: Number.isFinite(latNum) ? latNum : undefined,
              lng: Number.isFinite(lngNum) ? lngNum : undefined,
            };
            candidatePool.push(mappedWorker);
            seenIds.add(mappedWorker.id);
          }
        });
      } else {
        // 1b. Fallback: public.workers table
        const { data, error } = await supabase
          .from('workers')
          .select('*')
          .or('is_online.eq.true,online.eq.true')
          .or('is_verified.eq.true,verified.eq.true');

        if (!error && Array.isArray(data)) {
          data.forEach((row) => {
            const srv = (row.service_category || row.service || '').toLowerCase();
            if (srv === serviceCategory.toLowerCase() && !rejectedHelperIds.includes(row.id)) {
              const latNum = row.lat !== null && row.lat !== undefined ? Number(row.lat) : NaN;
              const lngNum = row.lng !== null && row.lng !== undefined ? Number(row.lng) : NaN;
              const mappedWorker: Worker = {
                id: row.id,
                name: row.name,
                phone: row.phone,
                service: row.service_category || row.service,
                service_category: row.service_category || row.service,
                rating: Number(row.rating) || 5.0,
                jobs: Number(row.jobs_count) || 0,
                area: row.primary_area || row.area,
                primary_area: row.primary_area || row.area,
                serviceable_areas: row.serviceable_areas || [row.area],
                city: row.city || 'Deoria',
                online: row.is_online ?? row.online ?? true,
                is_online: row.is_online ?? row.online ?? true,
                verified: row.is_verified ?? row.verified ?? true,
                is_verified: row.is_verified ?? row.verified ?? true,
                pricePerVisit: row.price_per_visit || 200,
                avatarColor: row.avatar_color || 'bg-brand-600',
                lat: Number.isFinite(latNum) ? latNum : undefined,
                lng: Number.isFinite(lngNum) ? lngNum : undefined,
              };
              candidatePool.push(mappedWorker);
              seenIds.add(mappedWorker.id);
            }
          });
        }
      }
    } catch (err) {
      console.warn('Supabase fetch helpers for dispatch error:', err);
    }
  }

  // 2. Also incorporate local workers from AppContext (e.g., live partners created during session)
  localWorkers.forEach((w) => {
    if (seenIds.has(w.id) || w.is_suspended) return;
    const isVerified = w.verification_status
      ? w.verification_status === 'verified' && (w.is_verified === true || w.verified === true)
      : (w.is_verified ?? w.verified ?? false);
    const online = w.is_online ?? w.online ?? false;
    const srv = (w.service_category || w.service || '').toLowerCase();

    if (
      isVerified &&
      online &&
      srv === serviceCategory.toLowerCase() &&
      !rejectedHelperIds.includes(w.id)
    ) {
      candidatePool.push(w);
      seenIds.add(w.id);
    }
  });

  if (candidatePool.length === 0) {
    return null;
  }

  // 3. Rank and score each helper
  const scoredCandidates: HelperMatchWithScore[] = [];

  for (const worker of candidatePool) {
    const helperPrimary = (worker.primary_area || worker.area || '').toLowerCase();
    const helperServiceable = Array.isArray(worker.serviceable_areas)
      ? worker.serviceable_areas.map((a) => a.toLowerCase())
      : [];

    let tier: 0 | 1 | 2 | 3 = 3;
    let matchType: 'primary_area' | 'serviceable_area' | 'general_area' = 'general_area';

    // Tier 0: Preferred Helper Match (Takes highest precedence for Attempt #1)
    const isPreferred = Boolean(params.preferredHelperId && worker.id === params.preferredHelperId);

    // Tier 1: Primary Area Match (guard non-empty area strings to avoid includes("") matching everything)
    const isPrimaryMatch =
      Boolean(
        cleanCustomerArea &&
          helperPrimary &&
          (helperPrimary.includes(cleanCustomerArea) || cleanCustomerArea.includes(helperPrimary))
      ) ||
      cleanCustomerArea === 'deoria (all areas)' ||
      cleanCustomerArea === 'deoria';

    // Tier 2: Serviceable Areas Match
    const isServiceableMatch =
      !isPrimaryMatch &&
      Boolean(cleanCustomerArea) &&
      helperServiceable.some(
        (area) =>
          Boolean(area) &&
          (area.includes(cleanCustomerArea) || cleanCustomerArea.includes(area))
      );

    if (isPreferred) {
      tier = 0;
      matchType = 'primary_area';
    } else if (isPrimaryMatch) {
      tier = 1;
      matchType = 'primary_area';
    } else if (isServiceableMatch) {
      tier = 2;
      matchType = 'serviceable_area';
    } else {
      tier = 3;
      matchType = 'general_area';
    }

    // Resolve helper coordinates
    const helperCoords =
      worker.lat !== undefined && worker.lng !== undefined
        ? { lat: worker.lat, lng: worker.lng }
        : getCoordinatesForArea(worker.primary_area || worker.area);

    const distanceKm = calculateDistanceKm(
      customerCoords.lat,
      customerCoords.lng,
      helperCoords.lat,
      helperCoords.lng
    );

    scoredCandidates.push({
      worker,
      tier,
      matchType,
      distanceKm,
    });
  }

  // 4. Sort by priority tier ASC (1 first, then 2, then 3), then by distance ASC, then rating DESC
  scoredCandidates.sort((a, b) => {
    if (a.tier !== b.tier) {
      return a.tier - b.tier;
    }
    if (a.distanceKm !== b.distanceKm) {
      return a.distanceKm - b.distanceKm;
    }
    return (b.worker.rating || 5.0) - (a.worker.rating || 5.0);
  });

  return scoredCandidates[0] || null;
}

export interface InitiateDispatchParams {
  bookingId?: string;
  serviceCategory: string;
  customerArea: string;
  city?: string;
  landmark?: string;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  address?: string;
  amount?: number;
  platformFee?: number;
  totalAmount?: number;
  paymentStatus?: string;
  isEmergency?: boolean;
  isMonthlyPackage?: boolean;
  bookingDate?: string;
  bookingTime?: string;
  startJobOtp?: string;
  endJobOtp?: string;
  customerLat?: number;
  customerLng?: number;
  rejectedHelperIds?: string[];
  localWorkers?: Worker[];
  preferredHelperId?: string;
}

export interface DispatchInitiationResult {
  bookingId: string;
  status: 'searching_helper' | 'manual_needed';
  current_offer_helper_id: string | null;
  assigned_helper?: Worker | null;
  offer_expires_at: string | null;
  attempt_count: number;
  rejected_helper_ids: string[];
  distanceKm?: number;
  matchType?: 'primary_area' | 'serviceable_area' | 'general_area';
  preferred_helper_id?: string | null;
}

/**
 * Initiates auto-dispatch for a new customer booking:
 * 1. Checks 3-attempt limit: if rejectedHelperIds.length >= 3, sets status to 'manual_needed'
 * 2. Finds the nearest verified & online helper (priority: primary_area -> serviceable_areas -> closest GPS)
 * 3. Sets current_offer_helper_id to nearest helper's ID
 * 4. Sets offer_expires_at to now() + 2 minutes
 * 5. Updates Supabase and broadcasts via Realtime channels and custom events
 */
export async function initiateAutoDispatch(
  params: InitiateDispatchParams
): Promise<DispatchInitiationResult> {
  const bookingId = ensureValidUuid(params.bookingId);
  const rejectedHelperIds = params.rejectedHelperIds || [];

  // Check 3-attempt fallback cascade limit
  if (rejectedHelperIds.length >= 3) {
    if (isSupabaseConfigured && supabase) {
      try {
        await supabase
          .from('bookings')
          .update({
            status: 'manual_needed',
            current_offer_helper_id: null,
            offer_expires_at: null,
            attempt_count: 3,
            rejected_helper_ids: rejectedHelperIds,
            assigned_helper_id: null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', bookingId)
          .neq('status', 'assigned');

        // Broadcast to customer and admin and clean up channel after send
        const channel = supabase.channel(`booking_updates:${bookingId}`);
        channel.subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            await channel.send({
              type: 'broadcast',
              event: 'booking_status_changed',
              payload: { bookingId, status: 'manual_needed', attempt_count: 3 },
            });
            setTimeout(() => supabase?.removeChannel(channel), 500);
          }
        });
      } catch (err) {
        console.warn('Supabase manual_needed status update fallback:', err);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('madadmitra:booking_status_updated', {
          detail: { bookingId, status: 'manual_needed', attempt_count: 3 },
        })
      );
    }

    return {
      bookingId,
      status: 'manual_needed',
      current_offer_helper_id: null,
      assigned_helper: null,
      offer_expires_at: null,
      attempt_count: 3,
      rejected_helper_ids: rejectedHelperIds,
    };
  }

  // Find the best available helper
  const bestMatch = await findBestAvailableHelper({
    serviceCategory: params.serviceCategory,
    customerArea: params.customerArea,
    customerLat: params.customerLat,
    customerLng: params.customerLng,
    rejectedHelperIds,
    localWorkers: params.localWorkers || [],
    preferredHelperId: params.preferredHelperId,
  });

  // Offer expiration set to now() + 2 minutes
  const offerExpiresAt = new Date(Date.now() + 2 * 60 * 1000).toISOString();
  const attemptCount = rejectedHelperIds.length + 1;

  if (bestMatch) {
    const candidate = bestMatch.worker;
    const serviceAmount = params.amount ?? (params.totalAmount ? Math.max(0, params.totalAmount - (params.platformFee ?? getPlatformFee(params.totalAmount, params.isEmergency, params.isMonthlyPackage))) : (candidate.pricePerVisit || 200));
    const platformFee = params.platformFee ?? getPlatformFee(serviceAmount, params.isEmergency, params.isMonthlyPackage);
    const totalPayable = params.totalAmount ?? (serviceAmount + platformFee);

    // Persist in Supabase bookings table if configured
    if (isSupabaseConfigured && supabase) {
      try {
        const nowIso = new Date().toISOString();
        const isExisting = Boolean(params.bookingId);
        const dispatchPayload: Record<string, unknown> = {
          id: bookingId,
          customer_id: params.customerId || null,
          service: params.serviceCategory,
          city: params.city || 'Deoria',
          area: params.customerArea,
          landmark: params.landmark || '',
          address: params.address || `Residential address in ${params.customerArea}`,
          customer_name: params.customerName || 'Valued Customer',
          customer_phone: params.customerPhone || '',
          worker_id: candidate.id,
          worker_name: candidate.name,
          preferred_helper_id: params.preferredHelperId || null,
          status: 'searching_helper',
          current_offer_helper_id: candidate.id,
          offer_expires_at: offerExpiresAt,
          attempt_count: attemptCount,
          rejected_helper_ids: rejectedHelperIds,
          assigned_helper_id: null,
          amount: serviceAmount,
          platform_fee: platformFee,
          total_amount: totalPayable,
          payment_status: params.paymentStatus || 'booking_fee_paid',
          booking_date: params.bookingDate || getLocalDateString(),
          booking_time: params.bookingTime || 'Immediate Express Dispatch',
          updated_at: nowIso,
        };
        if (!isExisting) {
          dispatchPayload.created_at = nowIso;
        }
        const { error: upsertErr } = isExisting
          ? await supabase
              .from('bookings')
              .update(dispatchPayload)
              .eq('id', bookingId)
              .in('status', ['pending', 'searching_helper', 'manual_needed'])
          : await supabase.from('bookings').upsert(dispatchPayload);
        if (upsertErr) {
          console.warn('Supabase booking dispatch persist note:', upsertErr.message);
        }
      } catch (err) {
        console.warn('Supabase booking dispatch upsert fallback:', err);
      }

      // Broadcast targeted offer to helper via Realtime channel and tear down temporary channel
      try {
        const channel = supabase.channel(`helper_dispatch:${candidate.id}`);
        channel.subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            await channel.send({
              type: 'broadcast',
              event: 'job_offer_received',
              payload: {
                bookingId,
                helperId: candidate.id,
                serviceCategory: params.serviceCategory,
                customerArea: params.customerArea,
                offerExpiresAt,
                totalAmount: params.totalAmount || candidate.pricePerVisit || 200,
                attemptCount,
              },
            });
            setTimeout(() => supabase?.removeChannel(channel), 500);
          }
        });
      } catch (broadcastErr) {
        console.warn('Realtime channel broadcast fallback:', broadcastErr);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('madadmitra:mock_job_offer', {
          detail: {
            bookingId,
            helperId: candidate.id,
            serviceCategory: params.serviceCategory,
            customerArea: params.customerArea,
            offerExpiresAt,
            totalAmount: params.totalAmount || candidate.pricePerVisit || 200,
            attemptCount,
          },
        })
      );
      window.dispatchEvent(
        new CustomEvent('madadmitra:booking_status_updated', {
          detail: {
            bookingId,
            status: 'searching_helper',
            attempt_count: attemptCount,
            current_offer_helper_id: candidate.id,
            offer_expires_at: offerExpiresAt,
            candidate,
          },
        })
      );
    }

    return {
      bookingId,
      status: 'searching_helper',
      current_offer_helper_id: candidate.id,
      assigned_helper: candidate,
      offer_expires_at: offerExpiresAt,
      attempt_count: attemptCount,
      rejected_helper_ids: rejectedHelperIds,
      distanceKm: bestMatch.distanceKm,
      matchType: bestMatch.matchType,
      preferred_helper_id: params.preferredHelperId || null,
    };
  }

  // If no helper available, set status to manual_needed
  const fallbackServiceAmount = params.amount ?? 200;
  const fallbackPlatformFee = params.platformFee ?? getPlatformFee(fallbackServiceAmount, params.isEmergency, params.isMonthlyPackage);
  const fallbackTotal = params.totalAmount ?? (fallbackServiceAmount + fallbackPlatformFee);

  if (isSupabaseConfigured && supabase) {
    try {
      await supabase.from('bookings').upsert({
        id: bookingId,
        customer_id: params.customerId || null,
        service: params.serviceCategory,
        city: params.city || 'Deoria',
        area: params.customerArea,
        landmark: params.landmark || '',
        address: params.address || `Residential address in ${params.customerArea}`,
        customer_name: params.customerName || 'Valued Customer',
        customer_phone: params.customerPhone || '',
        preferred_helper_id: params.preferredHelperId || null,
        amount: fallbackServiceAmount,
        platform_fee: fallbackPlatformFee,
        total_amount: fallbackTotal,
        payment_status: params.paymentStatus || 'booking_fee_paid',
        booking_date: params.bookingDate || getLocalDateString(),
        booking_time: params.bookingTime || 'Immediate Express Dispatch',
        status: 'manual_needed',
        current_offer_helper_id: null,
        offer_expires_at: null,
        attempt_count: attemptCount,
        rejected_helper_ids: rejectedHelperIds,
        assigned_helper_id: null,
        updated_at: new Date().toISOString(),
      });
    } catch (err) {
      console.warn('Supabase manual_needed status update:', err);
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('madadmitra:booking_status_updated', {
        detail: { bookingId, status: 'manual_needed', attempt_count: attemptCount },
      })
    );
  }

  return {
    bookingId,
    status: 'manual_needed',
    current_offer_helper_id: null,
    assigned_helper: null,
    offer_expires_at: null,
    attempt_count: attemptCount,
    rejected_helper_ids: rejectedHelperIds,
  };
}

/**
 * Accept / Decline / Timeout Handling:
 * On Decline or 2-Minute Timer Expiry:
 * 1. Adds helper to rejected_helper_ids and increments attempt_count
 * 2. If attempt_count < 3 AND another eligible helper exists in that area:
 *    automatically assigns current_offer_helper_id to the next nearest helper with fresh 2-minute offer_expires_at
 * 3. If attempt_count >= 3 OR no more eligible helpers remain:
 *    updates booking status to 'manual_needed' and clears current_offer_helper_id
 */
export async function handleHelperDeclineOrTimeout(
  bookingId: string,
  helperId: string,
  options?: {
    serviceCategory?: string;
    customerArea?: string;
    existingRejectedIds?: string[];
    localWorkers?: Worker[];
    currentAttemptCount?: number;
  }
): Promise<DispatchInitiationResult> {
  let serviceCategory = options?.serviceCategory || 'cook';
  let customerArea = options?.customerArea || 'Deoria';
  let rejectedIds = options?.existingRejectedIds || [];
  let bookingMeta: {
    customerId?: string;
    customerName?: string;
    customerPhone?: string;
    address?: string;
    landmark?: string;
    city?: string;
    amount?: number;
    platformFee?: number;
    totalAmount?: number;
    paymentStatus?: string;
    bookingDate?: string;
    bookingTime?: string;
    preferredHelperId?: string;
  } = {};

  // If Supabase is connected, retrieve real booking info if available
  if (isSupabaseConfigured && supabase) {
    try {
      const { data: b } = await supabase
        .from('bookings')
        .select('service, area, city, landmark, address, customer_id, customer_name, customer_phone, amount, platform_fee, total_amount, payment_status, booking_date, booking_time, preferred_helper_id, rejected_helper_ids, attempt_count')
        .eq('id', bookingId)
        .maybeSingle();

      if (b) {
        if (b.service) serviceCategory = b.service;
        if (b.area) customerArea = b.area;
        if (Array.isArray(b.rejected_helper_ids)) {
          rejectedIds = b.rejected_helper_ids;
        }
        bookingMeta = {
          customerId: b.customer_id || undefined,
          customerName: b.customer_name || undefined,
          customerPhone: b.customer_phone || undefined,
          address: b.address || undefined,
          landmark: b.landmark || undefined,
          city: b.city || undefined,
          amount: b.amount !== null && b.amount !== undefined ? Number(b.amount) : undefined,
          platformFee: b.platform_fee !== null && b.platform_fee !== undefined ? Number(b.platform_fee) : undefined,
          totalAmount: b.total_amount ? Number(b.total_amount) : undefined,
          paymentStatus: b.payment_status || undefined,
          bookingDate: b.booking_date || undefined,
          bookingTime: b.booking_time || undefined,
          preferredHelperId: b.preferred_helper_id || undefined,
        };
      }
    } catch (err) {
      console.warn('Fetch booking on decline fallback:', err);
    }
  }

  const updatedRejected = Array.from(new Set([...rejectedIds, helperId]));

  // If attempts reach 3 or more:
  if (updatedRejected.length >= 3) {
    if (isSupabaseConfigured && supabase) {
      try {
        await supabase
          .from('bookings')
          .update({
            status: 'manual_needed',
            current_offer_helper_id: null,
            offer_expires_at: null,
            attempt_count: 3,
            rejected_helper_ids: updatedRejected,
            updated_at: new Date().toISOString(),
          })
          .eq('id', bookingId);
      } catch (err) {
        console.warn('Supabase mark manual_needed error:', err);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('madadmitra:booking_status_updated', {
          detail: { bookingId, status: 'manual_needed', attempt_count: 3 },
        })
      );
    }

    return {
      bookingId,
      status: 'manual_needed',
      current_offer_helper_id: null,
      assigned_helper: null,
      offer_expires_at: null,
      attempt_count: 3,
      rejected_helper_ids: updatedRejected,
    };
  }

  // If attempt_count < 3 and eligible helper exists:
  return initiateAutoDispatch({
    bookingId,
    serviceCategory,
    customerArea,
    ...bookingMeta,
    rejectedHelperIds: updatedRejected,
    localWorkers: options?.localWorkers,
  });
}

/**
 * Backward compatibility alias for handleHelperDeclineOrTimeout
 */
export const cascadeOfferToNextHelper = (
  bookingId: string,
  serviceCategory: string,
  customerArea: string,
  rejectedHelperId: string,
  existingRejectedIds: string[] = [],
  localWorkers: Worker[] = []
) =>
  handleHelperDeclineOrTimeout(bookingId, rejectedHelperId, {
    serviceCategory,
    customerArea,
    existingRejectedIds,
    localWorkers,
  });

/**
 * On Accept:
 * Update booking status to 'assigned', set assigned_helper_id to this helper,
 * clear offer_expires_at, and broadcast immediately so the customer sees the assigned helper.
 */
export async function handleHelperAccept(
  bookingId: string,
  helper: Worker | { id: string; name: string; phone?: string; upi_id?: string }
): Promise<{ success: boolean; message: string }> {
  const helperPhone = 'phone' in helper ? helper.phone || '' : '';
  const helperUpiId = 'upi_id' in helper ? helper.upi_id : undefined;
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (isSupabaseConfigured && supabase) {
    try {
      let accepted = false;
      if (uuidRegex.test(bookingId) && uuidRegex.test(helper.id)) {
        const { data: rpcData, error: rpcErr } = await supabase.rpc('accept_booking_offer', {
          p_booking_id: bookingId,
          p_helper_id: helper.id,
        });

        if (!rpcErr && rpcData) {
          const resultObj = rpcData as { success?: boolean; error?: string };
          if (resultObj.success === false) {
            return {
              success: false,
              message: resultObj.error || 'Booking is no longer available or insufficient lead tokens.',
            };
          }
          accepted = true;
        } else if (rpcErr && rpcErr.code !== '42883' && !rpcErr.message?.includes('accept_booking_offer')) {
          return {
            success: false,
            message: rpcErr.message || 'Failed to accept booking.',
          };
        }
      }

      if (!accepted) {
        const { data: updatedRows, error: updateErr } = await supabase
          .from('bookings')
          .update({
            status: 'assigned',
            assigned_helper_id: helper.id,
            worker_id: helper.id,
            worker_name: helper.name,
            worker_phone: helperPhone,
            current_offer_helper_id: null,
            offer_expires_at: null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', bookingId)
          .in('status', ['pending', 'searching_helper', 'manual_needed'])
          .select('id');

        if (updateErr) {
          return {
            success: false,
            message: updateErr.message || 'Could not accept booking on server.',
          };
        }
        if (Array.isArray(updatedRows) && updatedRows.length === 0) {
          return {
            success: false,
            message: 'This job was already assigned or cancelled.',
          };
        }
      }

      const channel = supabase.channel(`booking_updates:${bookingId}`);
      channel.subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.send({
            type: 'broadcast',
            event: 'booking_assigned',
            payload: {
              bookingId,
              helperId: helper.id,
              helperName: helper.name,
              helperPhone: helperPhone,
              helperUpiId,
              status: 'assigned',
            },
          });
          setTimeout(() => supabase?.removeChannel(channel), 500);
        }
      });
    } catch (err) {
      console.warn('Supabase acceptHelperOffer error:', err);
      return {
        success: false,
        message: err instanceof Error ? err.message : 'Network error accepting job.',
      };
    }
  }

  if (typeof window !== 'undefined') {
    const helperWithDetails = { ...helper, phone: helperPhone, upi_id: helperUpiId };
    window.dispatchEvent(
      new CustomEvent('madadmitra:booking_assigned', {
        detail: { bookingId, helper: helperWithDetails },
      })
    );
    window.dispatchEvent(
      new CustomEvent('madadmitra:booking_status_updated', {
        detail: { bookingId, status: 'assigned', helper: helperWithDetails },
      })
    );
  }

  return {
    success: true,
    message: 'Booking successfully accepted and assigned!',
  };
}

export const acceptHelperOffer = (bookingId: string, helperId: string, helperName: string) =>
  handleHelperAccept(bookingId, { id: helperId, name: helperName });

/**
 * Subscribes to real-time changes on bookings where current_offer_helper_id === helperId
 * and status === 'searching_helper'.
 */
export function subscribeToHelperOffers(
  helperId: string,
  onOffer: (offer: Record<string, unknown>) => void
): () => void {
  let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;

  if (isSupabaseConfigured && supabase) {
    channel = supabase
      .channel(`helper_offers_${helperId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'bookings',
          filter: `current_offer_helper_id=eq.${helperId}`,
        },
        (payload) => {
          const newBooking = payload.new as Record<string, unknown>;
          if (newBooking && newBooking.status === 'searching_helper') {
            onOffer(newBooking);
          }
        }
      )
      .on('broadcast', { event: 'job_offer_received' }, (payload) => {
        if (payload.payload?.helperId === helperId) {
          onOffer(payload.payload);
        }
      })
      .subscribe();
  }

  const handleMockOffer = (e: Event) => {
    const customEvent = e as CustomEvent;
    if (customEvent.detail && customEvent.detail.helperId === helperId) {
      onOffer(customEvent.detail);
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('madadmitra:mock_job_offer', handleMockOffer);
  }

  return () => {
    if (channel && supabase) {
      supabase.removeChannel(channel);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('madadmitra:mock_job_offer', handleMockOffer);
    }
  };
}

/**
 * Speech synthesis helper for low-literacy workers in Hindi
 */
export function speakHindiJobAlert(areaName: string, serviceTitleHi: string, fee: number) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

  try {
    window.speechSynthesis.cancel();
    const text = `${areaName} से ${serviceTitleHi} का काम आया है। ग्राहक ${fee} रुपये देगा। काम स्वीकार करने के लिए हरा बटन दबाएं।`;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'hi-IN';
    utterance.rate = 0.92;
    window.speechSynthesis.speak(utterance);
  } catch (e) {
    console.debug('Speech synthesis error:', e);
  }
}
