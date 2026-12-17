import { Suspense, lazy, useEffect, useState, useCallback } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { LanguageProvider } from './context/LanguageContext';
import { getRouteSeoMeta, applyDocumentSeoMeta } from './config/seoRoutes';
import Header from './components/Header';
import Homepage from './components/Homepage';
import BottomNav from './components/BottomNav';
import ErrorBoundary from './components/ErrorBoundary';
import IntroSplash from './components/IntroSplash';
import type { UserProfile } from './types';

// Performance Optimization: Dynamic Route & Modal Code-Splitting for Sub-2.5s LCP
const AuthModal = lazy(() => import('./components/AuthModal'));
const WorkerDashboard = lazy(() => import('./components/WorkerDashboard'));
const BookingsView = lazy(() => import('./components/BookingsView'));
const CustomerDashboard = lazy(() => import('./components/CustomerDashboard'));
const WorkerProfilePage = lazy(() => import('./components/WorkerProfilePage'));
const AdminDashboard = lazy(() => import('./components/AdminDashboard'));
const AdminLoginPage = lazy(() => import('./components/AdminLoginPage'));
const PartnerJoinPage = lazy(() => import('./components/PartnerJoinPage'));
const PartnerPassPage = lazy(() => import('./components/PartnerPassPage'));
const CategoryPage = lazy(() => import('./components/CategoryPage'));
const WalletPage = lazy(() => import('./components/WalletPage'));
const ResetPasswordPage = lazy(() => import('./components/ResetPasswordPage'));
const ProfilePage = lazy(() => import('./components/ProfilePage'));
const LegalPages = lazy(() => import('./components/LegalPages'));
import { SupportContactCard } from './components/AadhaarVerifyExplainer';

function RouteSkeleton() {
  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 py-10 space-y-6 animate-pulse">
      <div className="h-44 rounded-3xl bg-[#E9E6DC]" />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="h-28 rounded-2xl bg-[#E9E6DC]" />
        <div className="h-28 rounded-2xl bg-[#E9E6DC]" />
        <div className="h-28 rounded-2xl bg-[#E9E6DC]" />
      </div>
      <div className="h-64 rounded-2xl bg-[#E9E6DC]" />
    </div>
  );
}

function Shell() {
  const {
    view,
    selectedWorker,
    selectedCategory,
    setView,
    authModalOpen,
    closeAuthModal,
    authModalRole,
    authModalWorkerMode,
    cities,
    setCurrentUser,
    globalToast,
    setGlobalToast,
  } = useApp();

  const [showIntro, setShowIntro] = useState(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    if (params.get('skipIntro') === '1') return false;
    try {
      if (window.sessionStorage.getItem('mm_intro_seen') === '1') return false;
    } catch {
      // ignore storage errors
    }
    // Only show splash on homepage landing; deep links open immediately for fast LCP
    return view === 'home';
  });

  const handleIntroComplete = useCallback(() => {
    try {
      window.sessionStorage.setItem('mm_intro_seen', '1');
    } catch {
      // ignore storage errors
    }
    setShowIntro(false);
  }, []);

  // Keep page <title>, meta description, canonical, and OG tags unique per route
  useEffect(() => {
    const meta = getRouteSeoMeta(view, selectedCategory);
    applyDocumentSeoMeta(meta);
  }, [view, selectedCategory]);

  const handleLoginSuccess = (profile: UserProfile) => {
    setCurrentUser(profile);
    if (profile.role === 'worker') {
      setView('worker');
    } else if (profile.role === 'admin') {
      setView('admin');
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F6F1] flex flex-col justify-between pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:pb-0 overflow-x-hidden w-full max-w-full">
      {showIntro && <IntroSplash onComplete={handleIntroComplete} />}
      {/* Floating Global Toast Alert */}
      {globalToast && (
        <div
          role="alert"
          className="fixed top-5 left-1/2 -translate-x-1/2 z-[9999] max-w-md w-[92%] sm:w-auto animate-fade-in transition-all"
        >
          <div
            className={`flex items-center gap-3 px-4 py-3.5 rounded-2xl shadow-2xl border text-sm font-medium ${
              globalToast.type === 'error'
                ? 'bg-red-600 text-white border-red-500 shadow-red-950/40'
                : globalToast.type === 'success'
                ? 'bg-emerald-600 text-white border-emerald-500 shadow-emerald-950/40'
                : 'bg-slate-900 text-white border-slate-800 shadow-slate-950/40'
            }`}
          >
            {globalToast.type === 'error' && <AlertCircle className="h-5 w-5 shrink-0 text-red-100" />}
            {globalToast.type === 'success' && <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-100" />}
            {(!globalToast.type || globalToast.type === 'info') && <Info className="h-5 w-5 shrink-0 text-amber-300" />}
            <span className="flex-1 leading-snug">{globalToast.message}</span>
            <button
              onClick={() => setGlobalToast(null)}
              className="ml-2 text-white/70 hover:text-white p-0.5 rounded-md hover:bg-white/10 transition-colors"
              aria-label="Dismiss"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      <div className="w-full max-w-full overflow-x-hidden">
        <Header />
        <main className="w-full max-w-full overflow-x-hidden">
          <ErrorBoundary resetKeys={[view]} onResetToHome={() => setView('home')}>
            {view === 'home' && <Homepage />}

            <Suspense fallback={<RouteSkeleton />}>
              {view === 'bookings' && <BookingsView />}
              {view === 'worker' && (
                <ErrorBoundary resetKeys={[view]} fallbackTitle="Something went wrong on this screen" onResetToHome={() => setView('home')}>
                  <WorkerDashboard />
                </ErrorBoundary>
              )}
              {view === 'customer' && <CustomerDashboard />}
              {view === 'admin' && <AdminDashboard />}
              {view === 'admin-login' && <AdminLoginPage />}
              {view === 'partner-join' && <PartnerJoinPage />}
              {view === 'partner-pass' && (
                <ErrorBoundary resetKeys={[view]} fallbackTitle="Something went wrong on this screen" onResetToHome={() => setView('home')}>
                  <PartnerPassPage />
                </ErrorBoundary>
              )}
              {view === 'category' && <CategoryPage />}
              {view === 'wallet' && (
                <ErrorBoundary resetKeys={[view]} fallbackTitle="Wallet encountered an error" onResetToHome={() => setView('home')}>
                  <WalletPage />
                </ErrorBoundary>
              )}
              {view === 'reset-password' && <ResetPasswordPage />}
              {view === 'profile' && <ProfilePage />}
              {(view === 'privacy-policy' || view === 'terms-of-service' || view === 'refund-policy') && (
                <LegalPages activePolicy={view} />
              )}

              {/* WORKER PROFILE ROUTE */}
              {view === 'worker-profile' && selectedWorker && (
                <WorkerProfilePage
                  worker={selectedWorker}
                  onBack={() => setView(selectedCategory ? 'category' : 'home')}
                />
              )}

              {/* FALLBACK IF SELECTED WORKER NULL */}
              {view === 'worker-profile' && !selectedWorker && (
                <div className="mx-auto max-w-6xl px-4 py-16 text-center">
                  <p className="text-slate-600 font-semibold">No worker selected.</p>
                  <button onClick={() => setView('home')} className="btn-primary mt-4">
                    Back to Home
                  </button>
                </div>
              )}
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>

      {view !== 'admin' && view !== 'admin-login' && (
        <footer className="border-t border-[#E5E2D8] bg-[#FAF9F5] mt-12 mb-6 sm:mb-0 w-full max-w-full overflow-hidden">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 space-y-5">
            {/* Visible Deoria Customer & Partner Support Block */}
            <SupportContactCard compact />

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[#E6E3DA] text-center sm:text-left">
              <div className="space-y-0.5">
                <p className="font-display text-sm font-bold text-brand-700">Madad<span className="text-accent-600">Mitra</span> • Deoria</p>
                <p className="text-[11px] text-slate-600">
                  Operated by Dugdheshwar Kushwaha / Sawn Bakers • Deoria (Maa Sharda Puri Nagar, Bhatwaliya, Deoria, UP - 274001)
                </p>
                <p className="text-xs text-slate-600">
                  Services starting from ₹119 • Booking fee from ₹29 (₹29–₹199 tiered; service charge paid directly to helper)
                </p>
              </div>

              <nav aria-label="Legal and policy links" className="flex flex-wrap items-center justify-center sm:justify-end gap-x-2 gap-y-1 text-xs font-semibold text-slate-700">
                <button
                  type="button"
                  onClick={() => {
                    setView('privacy-policy');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="min-h-[44px] inline-flex items-center px-2 py-2 hover:text-brand-700 underline decoration-slate-400 underline-offset-4 cursor-pointer"
                >
                  Privacy Policy
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setView('terms-of-service');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="min-h-[44px] inline-flex items-center px-2 py-2 hover:text-brand-700 underline decoration-slate-400 underline-offset-4 cursor-pointer"
                >
                  Terms of Service
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setView('refund-policy');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="min-h-[44px] inline-flex items-center px-2 py-2 hover:text-brand-700 underline decoration-slate-400 underline-offset-4 cursor-pointer"
                >
                  Refund &amp; Re-work Policy
                </button>
              </nav>
            </div>
          </div>
        </footer>
      )}

      {/* Mobile Sticky Bottom Bar */}
      <BottomNav />

      {/* Global Auth Modal rendered lazily only when opened */}
      {authModalOpen && (
        <Suspense fallback={null}>
          <AuthModal
            isOpen={authModalOpen}
            onClose={closeAuthModal}
            onLoginSuccess={handleLoginSuccess}
            defaultRole={authModalRole}
            defaultWorkerMode={authModalWorkerMode}
            cities={cities}
          />
        </Suspense>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary fallbackTitle="Something went wrong on this screen">
      <LanguageProvider>
        <AppProvider>
          <Shell />
        </AppProvider>
      </LanguageProvider>
    </ErrorBoundary>
  );
}