import { Home, CalendarCheck, User, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useLanguage } from '../context/LanguageContext';

export default function BottomNav() {
  const { view, setView, bookings, currentUser, openAuthModal } = useApp();
  const { language } = useLanguage();
  const isHi = language === 'hi';

  const safeBookings = Array.isArray(bookings) ? bookings : [];
  const upcomingCount = safeBookings.filter(
    (b) => b.status === 'upcoming' || b.status === 'accepted' || b.status === 'in_progress'
  ).length;

  // Hide bottom nav on worker profile view and admin pages
  if (view === 'worker-profile' || view === 'admin' || view === 'admin-login') return null;

  const isAdmin =
    currentUser?.role === 'admin' ||
    currentUser?.email?.toLowerCase() === 'admin@madadmitra.com' ||
    currentUser?.email?.toLowerCase().startsWith('admin@');

  return (
    <nav className="sm:hidden fixed bottom-0 inset-x-0 z-50 bg-white/95 backdrop-blur-lg border-t border-slate-200/90 px-2 pt-1.5 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] shadow-[0_-4px_16px_rgba(0,0,0,0.06)] touch-manipulation select-none box-border">
      <div className="flex items-center justify-around text-[10px] font-bold w-full max-w-md mx-auto">
        {/* Home */}
        <button
          onClick={() => setView('home')}
          className={`flex-1 flex flex-col items-center justify-center py-1.5 px-1 min-h-[48px] rounded-xl transition-all active:scale-90 ${
            view === 'home' || view === 'category'
              ? 'text-brand-700 bg-brand-50/80 font-black'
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
              ? 'text-brand-700 bg-brand-50/80 font-black'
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
              ? 'text-brand-700 bg-brand-50/80 font-black'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <User className={`h-5 w-5 ${view === 'profile' || view === 'worker' || view === 'wallet' ? 'stroke-[2.5]' : ''}`} />
          <span className="mt-0.5 tracking-tight">{isHi ? 'प्रोफ़ाइल' : 'Profile'}</span>
        </button>

        {isAdmin && (
          <button
            onClick={() => setView('admin')}
            className={`flex-1 flex flex-col items-center justify-center py-1.5 px-1 min-h-[48px] rounded-xl transition-all active:scale-90 ${
              view === 'admin'
                ? 'text-purple-700 bg-purple-50/80 font-black'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <ShieldCheck className={`h-5 w-5 ${view === 'admin' ? 'stroke-[2.5]' : ''}`} />
            <span className="mt-0.5 tracking-tight">Admin</span>
          </button>
        )}
      </div>
    </nav>
  );
}
