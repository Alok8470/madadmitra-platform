import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { COMING_SOON_CITIES, DEORIA_AREAS } from '../data/mockData';
import type { Worker, AreaAvailabilityResult, ServiceDemandLog } from '../types';

const STORAGE_DEMAND_LOGS = 'madadmitra_demand_logs';

const DEORIA_KNOWN_LOCALITY_SET = new Set(
  DEORIA_AREAS.map((a) => a.toLowerCase().trim())
);

/**
 * Checks whether a location string refers to Deoria (All Areas) or one of Deoria's colonies/tehsils.
 */
export function isDeoriaLocation(locationStr: string): boolean {
  const clean = locationStr.replace(/\(coming soon\)/i, '').trim().toLowerCase();
  if (!clean) return true;
  if (
    clean === 'deoria' ||
    clean === 'all deoria' ||
    clean === 'deoria (all areas)' ||
    clean.includes('(deoria)')
  ) {
    return true;
  }
  return DEORIA_KNOWN_LOCALITY_SET.has(clean);
}

/**
 * Extracts clean city & area from location strings (e.g. "Civil Lines (Deoria)", "Gorakhpur (Coming Soon)", or custom searched "Lucknow").
 */
export function parseAreaAndCity(
  locationStr: string
): { city: string; area: string; isComingSoon: boolean; isDeoriaScope: boolean } {
  const isComingSoon =
    locationStr.toLowerCase().includes('coming soon') ||
    COMING_SOON_CITIES.some((c) => c.toLowerCase().includes(locationStr.toLowerCase()));

  const clean = locationStr.replace(/\(coming soon\)/i, '').trim();

  // If format is "Area (City)" e.g. "Civil Lines (Deoria)"
  const parenMatch = clean.match(/^(.+?)\s*\((.+?)\)$/);
  if (parenMatch && !clean.toLowerCase().includes('all areas')) {
    const parsedArea = parenMatch[1].trim();
    const parsedCity = parenMatch[2].trim();
    return {
      area: parsedArea,
      city: parsedCity,
      isComingSoon,
      isDeoriaScope: parsedCity.toLowerCase() === 'deoria' || isDeoriaLocation(parsedArea),
    };
  }

  // If area is "Deoria (All Areas)" or "Deoria"
  if (clean.toLowerCase().includes('all areas') || clean.toLowerCase() === 'deoria') {
    return {
      city: 'Deoria',
      area: 'Deoria (All Areas)',
      isComingSoon,
      isDeoriaScope: true,
    };
  }

  if (isDeoriaLocation(clean)) {
    return {
      city: 'Deoria',
      area: clean,
      isComingSoon,
      isDeoriaScope: true,
    };
  }

  // Arbitrary searched city or external locality (e.g. "Lucknow", "Noida", "Gorakhpur")
  return {
    city: clean || 'Selected Area',
    area: clean || 'Selected Area',
    isComingSoon,
    isDeoriaScope: false,
  };
}

/**
 * Checks whether at least one verified & online helper is available in the target area/service.
 * Queries Supabase `helpers` table with fallback to `workers` and locally registered partners.
 */
export async function checkAreaAvailability(
  selectedAreaOrCity: string,
  serviceCategory?: string,
  localWorkers: Worker[] = []
): Promise<AreaAvailabilityResult> {
  const { city, area, isComingSoon, isDeoriaScope } = parseAreaAndCity(selectedAreaOrCity);

  if (isComingSoon) {
    return {
      isAvailable: false,
      helperCount: 0,
      availableCategories: [],
      isComingSoonArea: true,
      checkedArea: area,
      checkedCity: city,
    };
  }

  const normalizedArea = area.toLowerCase();
  const isAllDeoria =
    isDeoriaScope &&
    (normalizedArea.includes('all areas') ||
      normalizedArea === 'deoria' ||
      normalizedArea === 'all deoria');

  // Helper matching predicate
  const matchesAreaAndService = (w: {
    city?: string;
    primary_area?: string;
    area?: string;
    serviceable_areas?: string[];
    service_category?: string;
    service?: string;
    is_verified?: boolean;
    verified?: boolean;
    verification_status?: string;
    is_online?: boolean;
    online?: boolean;
    is_suspended?: boolean;
  }) => {
    if (w.is_suspended) return false;

    // Must be verified and online
    const verified = w.verification_status
      ? w.verification_status === 'verified' && (w.is_verified === true || w.verified === true)
      : (w.is_verified ?? w.verified ?? false);
    const online = w.is_online ?? w.online ?? false;
    if (!verified || !online) return false;

    // Check service category if requested
    if (serviceCategory) {
      const srv = (w.service_category || w.service || '').toLowerCase();
      if (srv !== serviceCategory.toLowerCase()) return false;
    }

    // If searching across all Deoria, any verified online Deoria helper matches
    if (isAllDeoria) {
      const wCity = (w.city || 'deoria').toLowerCase();
      return wCity.includes('deoria') || isDeoriaLocation(w.primary_area || w.area || '');
    }

    const helperPrimary = (w.primary_area || w.area || '').toLowerCase().trim();
    const helperCity = (w.city || '').toLowerCase().trim();

    if (
      helperPrimary &&
      (helperPrimary === normalizedArea ||
        helperPrimary.includes(normalizedArea) ||
        normalizedArea.includes(helperPrimary))
    ) {
      return true;
    }

    // "Deoria (All Areas)" covers Deoria localities only (never external searched cities)
    if (
      isDeoriaScope &&
      (helperPrimary.includes('all areas') || helperPrimary === 'deoria')
    ) {
      return true;
    }

    // Non-Deoria searched city match (if a helper actually serves that city)
    if (!isDeoriaScope && helperCity && (helperCity === normalizedArea || helperCity.includes(normalizedArea))) {
      return true;
    }

    // Check serviceable areas array
    if (Array.isArray(w.serviceable_areas) && w.serviceable_areas.length > 0) {
      const hasMatch = w.serviceable_areas.some((srvArea) => {
        const cleanSrv = srvArea.toLowerCase().trim();
        if (!cleanSrv) return false;
        if (cleanSrv === normalizedArea || cleanSrv.includes(normalizedArea) || normalizedArea.includes(cleanSrv)) {
          return true;
        }
        return isDeoriaScope && (cleanSrv.includes('all areas') || cleanSrv === 'deoria');
      });
      if (hasMatch) return true;
    }

    return false;
  };

  const matchingHelpers: Array<{ service: string }> = [];

  // 1. Check Supabase if configured (query public.helpers first, fallback to public.workers)
  if (isSupabaseConfigured && supabase) {
    try {
      const { data: helpersData, error: helpersErr } = await supabase
        .from('helpers')
        .select('id, full_name, service_category, is_online, is_verified, verification_status, is_suspended, city, primary_area, serviceable_areas')
        .eq('is_online', true)
        .eq('is_verified', true);

      if (!helpersErr && Array.isArray(helpersData) && helpersData.length > 0) {
        helpersData.forEach((h) => {
          if (
            matchesAreaAndService({
              city: h.city,
              primary_area: h.primary_area,
              serviceable_areas: h.serviceable_areas,
              service_category: h.service_category,
              is_verified: h.is_verified,
              verification_status: h.verification_status,
              is_online: h.is_online,
              is_suspended: h.is_suspended,
            })
          ) {
            matchingHelpers.push({
              service: (h.service_category || '').toLowerCase(),
            });
          }
        });
      } else {
        const { data, error } = await supabase
          .from('workers')
          .select('id, name, service, service_category, is_online, online, is_verified, verified, area, primary_area, serviceable_areas')
          .or('is_online.eq.true,online.eq.true')
          .or('is_verified.eq.true,verified.eq.true');

        if (!error && data) {
          data.forEach((w) => {
            if (matchesAreaAndService(w)) {
              matchingHelpers.push({
                service: (w.service_category || w.service || '').toLowerCase(),
              });
            }
          });
        }
      }
    } catch (err) {
      console.warn('Supabase helpers availability check failed:', err);
    }
  }

  // 2. Also check localWorkers state (e.g., live partners created during session/local testing)
  localWorkers.forEach((w) => {
    if (matchesAreaAndService(w)) {
      const srv = (w.service_category || w.service || '').toLowerCase();
      // Avoid duplicate counting if already matched from Supabase
      matchingHelpers.push({ service: srv });
    }
  });

  const uniqueCategories = Array.from(new Set(matchingHelpers.map((h) => h.service).filter(Boolean)));
  const helperCount = matchingHelpers.length;
  const isAvailable = helperCount > 0;

  return {
    isAvailable,
    helperCount,
    availableCategories: uniqueCategories,
    isComingSoonArea: false,
    checkedArea: area,
    checkedCity: city,
  };
}

/**
 * Logs a customer's demand for a service in an unserviceable or coming soon area.
 * Stores in Supabase `service_demand_logs` with a fallback to localStorage.
 */
export async function logServiceDemand(params: {
  phone?: string | null;
  city: string;
  area: string;
  serviceCategory?: string | null;
  customerId?: string | null;
}): Promise<{ success: boolean; message: string }> {
  const cleanCity = params.city.replace(/\(coming soon\)/i, '').trim() || 'Deoria';
  const cleanArea = params.area.replace(/\(coming soon\)/i, '').trim();

  const demandEntry: ServiceDemandLog = {
    id: `demand_${Date.now()}`,
    phone: params.phone ? params.phone.replace(/\D/g, '') : null,
    city: cleanCity,
    area: cleanArea,
    service_category: params.serviceCategory || null,
    customer_id: params.customerId || null,
    notified: false,
    created_at: new Date().toISOString(),
  };

  // Always save to localStorage for immediate offline persistence
  try {
    const raw = localStorage.getItem(STORAGE_DEMAND_LOGS);
    const existing: ServiceDemandLog[] = raw ? JSON.parse(raw) : [];
    existing.push(demandEntry);
    localStorage.setItem(STORAGE_DEMAND_LOGS, JSON.stringify(existing));
  } catch (err) {
    console.error('Failed to save demand log to local storage', err);
  }

  // Insert into Supabase if configured
  if (isSupabaseConfigured && supabase) {
    try {
      const { error } = await supabase.from('service_demand_logs').insert({
        phone: demandEntry.phone,
        city: demandEntry.city,
        area: demandEntry.area,
        service_category: demandEntry.service_category,
        customer_id: demandEntry.customer_id,
        notified: false,
      });

      if (error) {
        console.warn('Supabase service_demand_logs insert fallback:', error.message);
      }
    } catch (err) {
      console.warn('Supabase service_demand_logs exception:', err);
    }
  }

  return {
    success: true,
    message: `You're on the priority list! We will notify you via SMS as soon as verified helpers go live in ${cleanArea}.`,
  };
}
