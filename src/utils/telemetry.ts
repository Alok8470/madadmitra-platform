/**
 * Lightweight client-side error telemetry with PII scrubbing and optional webhook reporting.
 */

export interface ClientErrorRecord {
  timestamp: string;
  source: 'error_boundary' | 'window_error' | 'unhandled_rejection' | 'manual';
  message: string;
  stack?: string;
  route: string;
}

const TELEMETRY_STORAGE_KEY = 'madadmitra_recent_errors';
const MAX_STORED_ERRORS = 10;

let listenersInstalled = false;

function scrubSensitiveData(raw: string): string {
  return raw
    .replace(/\b[6-9]\d{9}\b/g, '[PHONE]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[EMAIL]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [TOKEN]');
}

export function getRecentClientErrors(): ClientErrorRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(TELEMETRY_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ClientErrorRecord[]) : [];
  } catch {
    return [];
  }
}

export function reportClientError(
  error: unknown,
  source: ClientErrorRecord['source'] = 'manual',
  extraContext?: string
): void {
  const errObj = error instanceof Error ? error : new Error(typeof error === 'string' ? error : 'Unknown runtime error');
  const route = typeof window !== 'undefined' ? window.location.pathname : '/';
  const record: ClientErrorRecord = {
    timestamp: new Date().toISOString(),
    source,
    message: scrubSensitiveData(`${errObj.message}${extraContext ? ` (${extraContext})` : ''}`).slice(0, 500),
    stack: errObj.stack ? scrubSensitiveData(errObj.stack).slice(0, 1200) : undefined,
    route,
  };

  if (typeof window !== 'undefined') {
    try {
      const existing = getRecentClientErrors();
      const updated = [record, ...existing].slice(0, MAX_STORED_ERRORS);
      window.sessionStorage.setItem(TELEMETRY_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore storage quota or private mode issues
    }
  }

  const webhookUrl = import.meta.env?.VITE_ERROR_WEBHOOK_URL?.trim();
  if (webhookUrl && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    try {
      const blob = new Blob([JSON.stringify(record)], { type: 'application/json' });
      navigator.sendBeacon(webhookUrl, blob);
    } catch {
      // Never throw from telemetry
    }
  }
}

export function installGlobalErrorHandlers(): void {
  if (typeof window === 'undefined' || listenersInstalled) return;
  listenersInstalled = true;

  window.addEventListener('error', (event) => {
    reportClientError(event.error || event.message, 'window_error', event.filename ? `${event.filename}:${event.lineno}` : undefined);
  });

  window.addEventListener('unhandledrejection', (event) => {
    reportClientError(event.reason, 'unhandled_rejection');
  });
}
