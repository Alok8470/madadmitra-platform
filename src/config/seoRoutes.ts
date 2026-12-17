import { SERVICE_LABELS, type ServiceId } from '../data/mockData';
import type { View } from '../context/AppContext';

export interface RouteSeoMeta {
  title: string;
  description: string;
  canonicalPath: string;
  robots: 'index, follow' | 'noindex, follow';
}

const DOMAIN = 'https://madadmitra.work';

export function getRouteSeoMeta(view: View, selectedCategory?: string | null): RouteSeoMeta {
  if (view === 'category') {
    const catKey = (selectedCategory || '').toLowerCase() as ServiceId;
    const catLabel = (catKey && SERVICE_LABELS[catKey]) || 'Home Services';
    const querySuffix = catKey ? `?service=${encodeURIComponent(catKey)}` : '';

    if (catKey === 'cleaner') {
      return {
        title: 'House Maid & Cleaning — From ₹119 | MadadMitra',
        description:
          'Book Aadhaar-verified house maids & cleaners starting in Deoria and expanding across cities from ₹119. Fixed rate cards, ₹29+ booking fee & 48-hour re-work support.',
        canonicalPath: `/category${querySuffix}`,
        robots: 'index, follow',
      };
    }

    return {
      title: `${catLabel} — Verified Local Helpers | MadadMitra`,
      description: `Explore fixed rate cards & book verified helpers for ${catLabel} on MadadMitra across active localities. Aadhaar-verified partners with 0% helper commission.`,
      canonicalPath: `/category${querySuffix}`,
      robots: 'index, follow',
    };
  }

  switch (view) {
    case 'partner-join':
      return {
        title: 'Join MadadMitra as a Helper — 0% Commission Partner',
        description:
          'Become an Aadhaar-verified MadadMitra partner in your city or locality. Keep 100% of your service earnings with 0% commission plus 5 free acceptance credits.',
        canonicalPath: '/partner-join',
        robots: 'index, follow',
      };
    case 'partner-pass':
      return {
        title: 'Partner Pass & Acceptance Credits — Helpers | MadadMitra',
        description:
          'Manage MadadMitra Partner Pass plans & job acceptance credits. Keep 100% of every household Cash or UPI payment with zero commission.',
        canonicalPath: '/partner-pass',
        robots: 'index, follow',
      };
    case 'privacy-policy':
      return {
        title: 'Privacy Policy — Data & Helper KYC Protection | MadadMitra',
        description:
          'Read the MadadMitra Privacy Policy covering masked Deoria landmarks, private Aadhaar KYC storage, data retention, and support contacts.',
        canonicalPath: '/privacy-policy',
        robots: 'index, follow',
      };
    case 'terms-of-service':
      return {
        title: 'Terms of Service — Split Payment & Partner Rules | MadadMitra',
        description:
          'Review MadadMitra Terms of Service for Deoria households and helpers: ₹29–₹199 booking fees, 0% labor commission, and OTP security rules.',
        canonicalPath: '/terms-of-service',
        robots: 'index, follow',
      };
    case 'refund-policy':
      return {
        title: 'Refund & 48-Hour Re-work Policy — Booking Fees | MadadMitra',
        description:
          'MadadMitra Refund & 48-Hour Re-work Policy for Deoria bookings: ₹29–₹199 booking fee rules, 5–7 day refund timelines, and credit refunds.',
        canonicalPath: '/refund-policy',
        robots: 'index, follow',
      };
    case 'bookings':
      return {
        title: 'My Bookings & 48-Hour Re-work Requests | MadadMitra',
        description:
          'Track your Deoria home helper bookings, Start/End OTP security codes, and 48-hour re-work requests on MadadMitra.',
        canonicalPath: '/bookings',
        robots: 'noindex, follow',
      };
    case 'wallet':
      return {
        title: 'Helper Credit Wallet & Ledger | MadadMitra Deoria',
        description:
          'View MadadMitra helper job acceptance credits, token ledger history, and Partner Pass status for Deoria service partners.',
        canonicalPath: '/wallet',
        robots: 'noindex, follow',
      };
    case 'profile':
      return {
        title: 'My Account Profile & Deoria Address | MadadMitra',
        description:
          'Manage your MadadMitra account profile, Deoria colony address, and Aadhaar KYC verification status.',
        canonicalPath: '/profile',
        robots: 'noindex, follow',
      };
    case 'worker':
      return {
        title: 'Helper Command Dashboard — Live Jobs & OTPs | MadadMitra',
        description:
          'Accept nearby Deoria household jobs, verify Start/End OTPs, and manage online availability on MadadMitra.',
        canonicalPath: '/worker',
        robots: 'noindex, follow',
      };
    case 'admin':
    case 'admin-login':
      return {
        title: 'MadadMitra Platform Operations Console | Deoria Admin',
        description:
          'Internal MadadMitra operations console for Deoria manual dispatch, helper KYC review, and platform controls.',
        canonicalPath: view === 'admin' ? '/admin' : '/admin-login',
        robots: 'noindex, follow',
      };
    case 'home':
    default:
      return {
        title: 'MadadMitra — Verified Maids & Home Helpers Across Your Neighbourhood',
        description:
          'Book Aadhaar-verified maids, cleaners, electricians, plumbers & home helpers (active in Deoria & expanding across cities). Services from ₹119; 0% helper commission.',
        canonicalPath: '/',
        robots: 'index, follow',
      };
  }
}

export function applyDocumentSeoMeta(meta: RouteSeoMeta): void {
  if (typeof document === 'undefined') return;
  document.title = meta.title;

  const setMetaTag = (selector: string, attrName: 'name' | 'property', attrVal: string, content: string) => {
    let el = document.querySelector<HTMLMetaElement>(selector);
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute(attrName, attrVal);
      document.head.appendChild(el);
    }
    el.setAttribute('content', content);
  };

  const fullUrl = meta.canonicalPath === '/' ? DOMAIN : `${DOMAIN}${meta.canonicalPath}`;
  setMetaTag('meta[name="description"]', 'name', 'description', meta.description);
  setMetaTag('meta[name="robots"]', 'name', 'robots', meta.robots);
  setMetaTag('meta[property="og:title"]', 'property', 'og:title', meta.title);
  setMetaTag('meta[property="og:description"]', 'property', 'og:description', meta.description);
  setMetaTag('meta[property="og:url"]', 'property', 'og:url', fullUrl);
  setMetaTag('meta[name="twitter:title"]', 'name', 'twitter:title', meta.title);
  setMetaTag('meta[name="twitter:description"]', 'name', 'twitter:description', meta.description);

  let canonicalEl = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!canonicalEl) {
    canonicalEl = document.createElement('link');
    canonicalEl.setAttribute('rel', 'canonical');
    document.head.appendChild(canonicalEl);
  }
  canonicalEl.setAttribute('href', fullUrl);
}
