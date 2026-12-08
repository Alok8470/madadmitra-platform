import { DEORIA_LOCALITIES } from '../data/mockData';
import { DEORIA_AREA_COORDINATES, calculateDistanceKm } from './dispatchService';

export interface GeolocationPositionCoords {
  lat: number;
  lng: number;
  accuracy?: number;
}

export interface DetectedLocationResult {
  success: boolean;
  area: string;
  city: string;
  rawLocality: string;
  isKnownPreset: boolean;
  lat: number;
  lng: number;
  message: string;
  toastType: 'success' | 'info' | 'error';
}

/**
 * Requests high-accuracy browser geolocation coordinates with a 10s timeout
 */
export function getBrowserCoordinates(
  options: PositionOptions = { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
): Promise<GeolocationPositionCoords> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !navigator?.geolocation) {
      return reject(
        new Error('Geolocation is not supported by your browser — please select your area manually or type in search.')
      );
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        });
      },
      (err) => {
        let message = 'Unable to detect location — please select your area manually or type in search.';
        if (err.code === err.PERMISSION_DENIED) {
          message = 'Location permission denied — please select your area manually or type in search.';
        } else if (err.code === err.TIMEOUT) {
          message = 'Location request timed out — please select your area manually or type in search.';
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          message = 'Location information is currently unavailable — please select your area manually or type in search.';
        }
        const error = new Error(message) as Error & { code?: number };
        error.code = err.code;
        reject(error);
      },
      options
    );
  });
}

export interface OsmReverseResponse {
  display_name?: string;
  address?: Record<string, string | undefined>;
}

/**
 * Free Reverse Geocoding via OpenStreetMap Nominatim API with 7-second abort timeout
 */
export async function reverseGeocodeOSM(
  lat: number,
  lng: number,
  timeoutMs: number = 7000
): Promise<OsmReverseResponse | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&addressdetails=1`;
    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    clearTimeout(timer);

    if (!response.ok) {
      console.warn('Nominatim reverse geocode responded with status:', response.status);
      return null;
    }

    const data = await response.json();
    return data;
  } catch (err) {
    clearTimeout(timer);
    console.warn('Nominatim reverse geocoding fetch error/timeout:', err);
    return null;
  }
}

/**
 * Extracts the most relevant locality/suburb/neighbourhood/city name from Nominatim reverse response
 */
export function extractLocalityName(osmData: OsmReverseResponse | null | undefined): string {
  if (!osmData) return '';
  const addr = osmData.address || {};
  return (
    addr.suburb ||
    addr.neighbourhood ||
    addr.residential ||
    addr.quarter ||
    addr.village ||
    addr.town ||
    addr.city_district ||
    addr.hamlet ||
    addr.city ||
    addr.county ||
    ''
  );
}

/**
 * Smart matching against MadadMitra's known Deoria areas
 * Checks:
 * 1. Prominent Deoria localities (Bhatwaliya, Raghav Nagar, Civil Lines, Subhash Chowk / Kasia Road, etc.)
 * 2. General presets in DEORIA_LOCALITIES
 * 3. Proximity to known Deoria coordinates (within 3.5km)
 * 4. Custom detected locality name if not in presets
 * 5. Fallback to "Deoria (All Areas)"
 */
export function matchToDeoriaArea(
  rawLocality: string,
  osmData?: OsmReverseResponse | null,
  coords?: { lat: number; lng: number }
): { area: string; isPreset: boolean } {
  const addr = osmData?.address || {};

  // Build a searchable corpus from all address components
  const searchableText = [
    rawLocality,
    addr.suburb,
    addr.neighbourhood,
    addr.residential,
    addr.quarter,
    addr.village,
    addr.town,
    addr.road,
    addr.city_district,
    addr.county,
    addr.state_district,
    osmData?.display_name,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  // 1. Direct keyword checking for prominent Deoria hubs
  if (searchableText.includes('bhatwaliya') || searchableText.includes('bhatwalia')) {
    return { area: 'Bhatwaliya', isPreset: true };
  }
  if (searchableText.includes('raghav nagar')) {
    return { area: 'Raghav Nagar', isPreset: true };
  }
  if (searchableText.includes('civil lines')) {
    return { area: 'Civil Lines (Deoria)', isPreset: true };
  }
  if (
    searchableText.includes('subhash chowk') ||
    searchableText.includes('kasia road') ||
    searchableText.includes('kasia')
  ) {
    return { area: 'Subhash Chowk / Kasia Road', isPreset: true };
  }
  if (
    searchableText.includes('malviya road') ||
    searchableText.includes('malviya') ||
    searchableText.includes('cc road')
  ) {
    return { area: 'Malviya Road / CC Road', isPreset: true };
  }
  if (searchableText.includes('garulpar') || searchableText.includes('garul par')) {
    return { area: 'Garulpar', isPreset: true };
  }
  if (searchableText.includes('uma nagar')) {
    return { area: 'Uma Nagar', isPreset: true };
  }
  if (searchableText.includes('saket nagar')) {
    return { area: 'Saket Nagar', isPreset: true };
  }
  if (searchableText.includes('salempur')) {
    return { area: 'Salempur', isPreset: true };
  }
  if (searchableText.includes('bhatpar')) {
    return { area: 'Bhatpar Rani', isPreset: true };
  }
  if (searchableText.includes('rudrapur')) {
    return { area: 'Rudrapur', isPreset: true };
  }
  if (searchableText.includes('barhaj')) {
    return { area: 'Barhaj', isPreset: true };
  }
  if (searchableText.includes('gauri bazar') || searchableText.includes('gauribazar')) {
    return { area: 'Gauri Bazar', isPreset: true };
  }
  if (searchableText.includes('rampur karkhana')) {
    return { area: 'Rampur Karkhana', isPreset: true };
  }
  if (searchableText.includes('lar')) {
    return { area: 'Lar', isPreset: true };
  }
  if (searchableText.includes('baitalpur')) {
    return { area: 'Baitalpur', isPreset: true };
  }
  if (searchableText.includes('tarkulwa')) {
    return { area: 'Tarkulwa', isPreset: true };
  }
  if (searchableText.includes('bhaluani')) {
    return { area: 'Bhaluani', isPreset: true };
  }

  // 2. Generic substring check against DEORIA_LOCALITIES
  for (const preset of DEORIA_LOCALITIES) {
    const clean = preset.toLowerCase().replace(/\(.*\)/, '').trim();
    const parts = clean.split('/').map((p) => p.trim());
    if (parts.some((p) => p.length >= 3 && searchableText.includes(p))) {
      return { area: preset, isPreset: true };
    }
  }

  // 3. Proximity check if GPS coords are provided (within 3.5 km of known Deoria coordinates)
  if (coords && coords.lat && coords.lng) {
    let closestKey: string | null = null;
    let minDistance = 3.5; // Within 3.5 km threshold

    for (const [key, c] of Object.entries(DEORIA_AREA_COORDINATES)) {
      if (key === 'deoria') continue;
      const d = calculateDistanceKm(coords.lat, coords.lng, c.lat, c.lng);
      if (d < minDistance) {
        minDistance = d;
        closestKey = key;
      }
    }

    if (closestKey) {
      const match = DEORIA_LOCALITIES.find((p) => p.toLowerCase().includes(closestKey!));
      if (match) {
        return { area: match, isPreset: true };
      }
    }
  }

  // 4. Locality detected from OSM, but not in preset list
  const cleanRaw = rawLocality.trim();
  if (
    cleanRaw &&
    cleanRaw.toLowerCase() !== 'india' &&
    cleanRaw.toLowerCase() !== 'uttar pradesh' &&
    cleanRaw.toLowerCase() !== 'up'
  ) {
    return { area: cleanRaw, isPreset: false };
  }

  // 5. Fallback to "Deoria (All Areas)"
  return { area: 'Deoria (All Areas)', isPreset: true };
}

/**
 * Detects location via browser GPS and reverse geocodes with OpenStreetMap Nominatim
 */
export async function detectAndResolveArea(
  language: string = 'en'
): Promise<DetectedLocationResult> {
  const isHi = language === 'hi';

  // 1. Get browser coordinates
  const coords = await getBrowserCoordinates({
    enableHighAccuracy: true,
    timeout: 10000,
    maximumAge: 0,
  });

  // 2. Reverse geocode via Nominatim
  const osmData = await reverseGeocodeOSM(coords.lat, coords.lng);

  // 3. Extract locality name
  const rawLocality = extractLocalityName(osmData);

  // 4. Match to known Deoria area or keep detected locality
  const { area, isPreset } = matchToDeoriaArea(rawLocality, osmData, coords);

  if (!osmData && !isPreset) {
    return {
      success: false,
      area: 'Deoria (All Areas)',
      city: 'Deoria',
      rawLocality: '',
      isKnownPreset: false,
      lat: coords.lat,
      lng: coords.lng,
      message: isHi
        ? 'स्थान नाम नहीं मिल सका — कृपया अपना क्षेत्र मैन्युअल रूप से चुनें।'
        : 'Could not look up street name — please select your area manually.',
      toastType: 'info',
    };
  }

  const message = isHi
    ? `स्थान पहचाना गया: ${area}`
    : `Detected: ${area}`;

  return {
    success: true,
    area,
    city: 'Deoria',
    rawLocality,
    isKnownPreset: isPreset,
    lat: coords.lat,
    lng: coords.lng,
    message,
    toastType: 'success',
  };
}
