import { useEffect, useRef, useState } from 'react';
import { Home, CalendarCheck, User, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLanguage } from '../context/LanguageContext';

export default function BottomNav() {
  const { view, setView, bookings, currentUser, openAuthModal } = useApp();
  const { language } = useLanguage();
  const isHi = language === 'hi';

  const [visible, setVisible] = useState(true);
  const lastScrollY = useRef(0);
  const ticking = useRef(false);

  // Always show bottom nav when switching views
  useEffect(() => {
    setVisible(true);
    lastScrollY.current = typeof window !== 'undefined' ? Math.max(0, window.scrollY) : 0;
  }, [view]);

  // Smooth scroll-direction auto-hide with jitter deadzone & modal safety
  useEffect(() => {
    if (typeof window === 'undefined') return;

    lastScrollY.current = Math.max(0, window.scrollY);

    const handleScroll = () => {
      if (ticking.current) return;
      ticking.current = true;

      window.requestAnimationFrame(() => {
        const currentY = Math.max(0, window.scrollY);
        const doc = document.documentElement;
        const maxScroll = Math.max(0, doc.scrollHeight - window.innerHeight);

        // Keep visible if modals/drawers are open, page barely scrolls, or near the top
        const hasOpenModal =
          document.body.style.overflow === 'hidden' ||
          Boolean(document.querySelector('[role="dialog"], [aria-modal="true"]'));

        if (hasOpenModal || maxScroll <= 80 || currentY <= 48) {
          setVisible(true);
          lastScrollY.current = currentY;
          ticking.current = false;
          return;
        }

        const delta = currentY - lastScrollY.current;
        const DEADZONE = 10;

        if (Math.abs(delta) >= DEADZONE) {
          if (delta > 0 && currentY > 64) {
            setVisible(false);
          } else if (delta < 0) {
            setVisible(true);
          }
          lastScrollY.current = currentY;
        }

        ticking.current = false;
      });
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const safeBookings = Array.isArray(bookings) ? bookings : [];
  const upcomingCount = safeBookings.filter(
    (b) => b.status === 'upcoming' || b.status === 'accepted' || b.status === 'in_progress'
  ).length;

  // Hide bottom nav on worker profile view and admin pages
  if (view === 'worker-profile' || view === 'admin' || view === 'admin-login') return null;

  const isAdmin = currentUser?.role === 'admin';

  return (
    <nav
      aria-label="Mobile navigation"
      className={`md:hidden fixed bottom-0 inset-x-0 z-50 bg-[#FAF9F5]/95 backdrop-blur-lg border-t border-[#E5E2D8] px-2 pt-1.5 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] shadow-[0_-4px_16px_rgba(0,0,0,0.06)] touch-manipulation select-none box-border transition-[transform,opacity] duration-500 ease-in-out will-change-transform ${
        visible ? 'translate-y-0 opacity-100' : 'translate-y-full opacity-0 pointer-events-none'
      }`}
    >
      <div className="flex items-center justify-around text-[10px] font-bold w-full max-w-md mx-auto">
        {/* Home */}
        <button
          onClick={() => setView('home')}
          className={`flex-1 flex flex-col items-center justify-center py-1.5 px-1 min-h-[48px] rounded-xl transition-all active:scale-90 ${
            view === 'home' || view === 'category'
              ? 'text-teal-700 bg-teal-50/90 font-black'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <Home className={`h-5 w-5 ${view === 'home' || view === 'category' ? 'stroke-[2.5]' : ''}`} />
          <span className="mt-0.5 tracking-tight">{isHi ? 'होम' : 'Home'}</span>
        </button>

        {/* My Bookings */}
        <button
          onClick={() => setView('bookings')}
          className={`flex-1 flex flex-col items-center justify-center py-1.5 px-1 min-h-[48px] rounded-xl transition-all active:scale-90 relative ${
            view === 'bookings'
              ? 'text-teal-700 bg-teal-50/90 font-black'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <div className="relative inline-flex items-center justify-center">
            <CalendarCheck className={`h-5 w-5 ${view === 'bookings' ? 'stroke-[2.5]' : ''}`} />
            {upcomingCount > 0 && (
              <span className="absolute -top-1 -right-1.5 flex h-3.5 min-w-[14px] px-1 items-center justify-center rounded-full bg-brand-600 text-[8px] font-black text-white shadow-xs animate-pulse">
                {upcomingCount}
              </span>
            )}
          </div>
          <span className="mt-0.5 tracking-tight">{isHi ? 'मेरी बुकिंग' : 'My Bookings'}</span>
        </button>

        {/* Unified My Profile */}
        <button
          onClick={() => {
            if (currentUser) {
              setView('profile');
            } else {
              openAuthModal('customer', 'login');
            }
          }}
          className={`flex-1 flex flex-col items-center justify-center py-1.5 px-1 min-h-[48px] rounded-xl transition-all active:scale-90 ${
            view === 'profile' || view === 'worker' || view === 'wallet'
              ? 'text-teal-700 bg-teal-50/90 font-black'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <User className={`h-5 w-5 ${view === 'profile' || view === 'worker' || view === 'wallet' ? 'stroke-[2.5]' : ''}`} />
          <span className="mt-0.5 tracking-tight">{isHi ? 'प्रोफ़ाइल' : 'Profile'}</span>
        </button>

        {isAdmin && (
          <button
            onClick={() => setView('admin')}
            className="flex-1 flex flex-col items-center justify-center py-1.5 px-1 min-h-[48px] rounded-xl transition-all active:scale-90 text-slate-500 hover:text-slate-800"
          >
            <ShieldCheck className="h-5 w-5" />
            <span className="mt-0.5 tracking-tight">Admin</span>
          </button>
        )}
      </div>
    </nav>
  );
}
