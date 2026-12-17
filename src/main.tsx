import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import ErrorBoundary from './components/ErrorBoundary.tsx';
import { installGlobalErrorHandlers } from './utils/telemetry.ts';
import './index.css';

installGlobalErrorHandlers();

// Register PWA service worker in production; unregister stale workers in local dev so edits load immediately
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    if (import.meta.env.PROD) {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => {
          console.debug('MadadMitra PWA ServiceWorker active:', reg.scope);
        })
        .catch((err) => {
          console.debug('ServiceWorker registration fallback:', err);
        });
    } else {
      navigator.serviceWorker.getRegistrations().then((regs) => {
        regs.forEach((reg) => reg.unregister());
      });
      if ('caches' in window) {
        caches.keys().then((keys) => {
          keys
            .filter((k) => k.startsWith('madadmitra-pwa-'))
            .forEach((k) => caches.delete(k));
        });
      }
    }
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary fallbackTitle="Something went wrong on this screen">
      <App />
    </ErrorBoundary>
  </StrictMode>
);
