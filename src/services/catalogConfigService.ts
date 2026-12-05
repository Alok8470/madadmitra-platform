import { SERVICES, type ServiceId } from '../data/mockData';

export type ServiceLaunchStatus = 'live' | 'coming_soon' | 'hidden';

export interface PlatformCatalogConfig {
  statuses: Record<string, ServiceLaunchStatus>;
  prices: Record<string, number>;
}

const STORAGE_CATALOG_CONFIG = 'madadmitra_platform_catalog_config_v1';

export const DEFAULT_SERVICE_STATUSES: Record<ServiceId, ServiceLaunchStatus> = {
  cleaner: 'live',
  cook: 'coming_soon',
  electrician: 'coming_soon',
  plumber: 'coming_soon',
  carpenter: 'coming_soon',
  painter: 'coming_soon',
  'all-rounder': 'coming_soon',
  'tag-team': 'coming_soon',
};

export function getDefaultServicePrices(): Record<string, number> {
  const defaults: Record<string, number> = {};
  SERVICES.forEach((s) => {
    defaults[s.id] = s.startingPrice;
  });
  return defaults;
}

export function getPlatformCatalogConfig(): PlatformCatalogConfig {
  const defaultStatuses: Record<string, ServiceLaunchStatus> = { ...DEFAULT_SERVICE_STATUSES };
  const defaultPrices = getDefaultServicePrices();

  if (typeof localStorage === 'undefined') {
    return { statuses: defaultStatuses, prices: defaultPrices };
  }

  try {
    const raw = localStorage.getItem(STORAGE_CATALOG_CONFIG);
    if (!raw) {
      return { statuses: defaultStatuses, prices: defaultPrices };
    }
    const parsed = JSON.parse(raw) as Partial<PlatformCatalogConfig>;
    return {
      statuses: {
        ...defaultStatuses,
        ...(parsed.statuses || {}),
      },
      prices: {
        ...defaultPrices,
        ...(parsed.prices || {}),
      },
    };
  } catch {
    return { statuses: defaultStatuses, prices: defaultPrices };
  }
}

export function savePlatformCatalogConfig(config: PlatformCatalogConfig): void {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_CATALOG_CONFIG, JSON.stringify(config));
    } catch {
      // ignore storage errors
    }
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('madadmitra:catalog_config_updated', { detail: config })
    );
  }
}
