import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import ErrorBoundary from './components/ErrorBoundary.tsx';
import './index.css';

// Register PWA service worker for low-bandwidth Tier-2/3 performance
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        console.debug('MadadMitra PWA ServiceWorker active:', reg.scope);
      })
      .catch((err) => {
        console.debug('ServiceWorker registration fallback:', err);
      });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary fallbackTitle="Something went wrong on this screen">
      <App />
    </ErrorBoundary>
  </StrictMode>
);
