import { useState, useEffect } from 'react';
import {
  CalendarCheck,
  MapPin,
  Clock,
  Star,
  BadgeCheck,
  CheckCircle2,
  XCircle,
  ArrowRight,
  Phone,
  ShieldCheck,
  FileText,
  RotateCcw,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SERVICE_LABELS } from '../data/mockData';
import { getPlatformFee } from '../services/pricingService';
import { isUpiVisibleForBookingStatus } from '../services/tokenLedgerService';
import { isUpcomingBookingStatus } from '../services/bookingService';
import {
  createReworkRequest,
  fetchCustomerReworkRequests,
  isBookingEligibleFor48HourRework,
  formatReworkCountdown,
  type ReworkRequestRecord,
} from '../services/reworkService';
import { SUPPORT_CONFIG } from '../config/support';
import type { Booking } from '../types';
import Modal from './Modal';
import { AadhaarVerifyExplainer, SupportContactCard } from './AadhaarVerifyExplainer';

const statusStyle: Record<Booking['status'], string> = {
  searching_helper: 'bg-amber-50 text-amber-800 border-amber-300 animate-pulse',
  assigned: 'bg-emerald-50 text-emerald-800 border-emerald-300',
  manual_needed: 'bg-rose-50 text-rose-800 border-rose-300',
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  broadcasted: 'bg-purple-50 text-purple-700 border-purple-200',
  accepted: 'bg-blue-50 text-blue-700 border-blue-200',
  en_route: 'bg-sky-50 text-sky-700 border-sky-200',
  in_progress: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  upcoming: 'bg-brand-50 text-brand-700 border-brand-200',
  completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  cancelled: 'bg-slate-100 text-slate-500 border-slate-200',
  disputed: 'bg-rose-50 text-rose-700 border-rose-200',
};

const formatStatusLabel = (status: Booking['status']) => {
  if (status === 'searching_helper') return 'PENDING ASSIGNMENT';
  if (status === 'manual_needed') return 'MANUAL ASSIGNMENT IN PROGRESS';
  if (status === 'assigned') return 'HELPER ASSIGNED';
  if (status === 'accepted') return 'JOB ACCEPTED';
  if (status === 'in_progress') return 'IN PROGRESS';
  if (status === 'completed') return 'COMPLETED';
  if (status === 'cancelled') return 'CANCELLED';
  return status.replace(/_/g, ' ').toUpperCase();
};

export default function BookingsView() {
  const { bookings, workers, cancelBooking, updateBooking, refreshBookings, currentUser, setView, showToast } = useApp();
  const [tab, setTab] = useState<'upcoming' | 'completed' | 'cancelled'>('upcoming');
  const [cancelTarget, setCancelTarget] = useState<Booking | null>(null);
  const [activeCallModal, setActiveCallModal] = useState<Booking | null>(null);
  const [activeInvoiceModal, setActiveInvoiceModal] = useState<Booking | null>(null);
  const [ratedBookings, setRatedBookings] = useState<Record<string, number>>({});
  const [ratingTarget, setRatingTarget] = useState<Booking | null>(null);
  const [selectedRating, setSelectedRating] = useState(5);
  const [reworkRequests, setReworkRequests] = useState<ReworkRequestRecord[]>([]);
  const [reworkTarget, setReworkTarget] = useState<Booking | null>(null);
  const [reworkIssueText, setReworkIssueText] = useState('');
  const [submittingRework, setSubmittingRework] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    refreshBookings();
    fetchCustomerReworkRequests(currentUser?.id)
      .then((list) => {
        if (active) setReworkRequests(list);
      })
      .catch((err) => {
        console.warn('Could not load customer rework requests:', err);
      });
    return () => {
      active = false;
    };
  }, [currentUser?.id, refreshBookings]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const filtered = bookings.filter((b) => {
    if (tab === 'upcoming') {
      return isUpcomingBookingStatus(b.status);
    }
    return b.status === tab;
  });

  const confirmCancel = () => {
    if (cancelTarget) {
      cancelBooking(cancelTarget.id);
      setCancelTarget(null);
    }
  };

  const markCompleted = (booking: Booking) => {
    updateBooking({
      ...booking,
      status: 'completed',
      completedAt: new Date().toISOString(),
    });
  };

  const handleRateSubmit = () => {
    if (ratingTarget) {
      setRatedBookings((prev) => ({ ...prev, [ratingTarget.id]: selectedRating }));
      setRatingTarget(null);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-3 sm:px-6 py-6 sm:py-10 w-full max-w-full overflow-x-hidden">
      {/* Page Title */}
      <div className="flex items-center justify-between">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
            <CalendarCheck className="h-3.5 w-3.5" />
            MadadMitra Real-Time Booking Tracker
          </div>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
            My Bookings
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Manage your service appointments, track assigned helpers, and view invoices
          </p>
        </div>
        <button onClick={() => setView('home')} className="btn-ghost text-xs">
          <ArrowRight className="h-4 w-4 rotate-180" /> Home
        </button>
      </div>

      {/* Tabs */}
      <div className="mt-6 flex gap-1.5 rounded-2xl bg-slate-100 p-1.5">
        {(['upcoming', 'completed', 'cancelled'] as const).map((t) => {
          const count = bookings.filter((b) =>
            t === 'upcoming' ? isUpcomingBookingStatus(b.status) : b.status === t
          ).length;
          return (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`flex-1 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-bold capitalize transition-all ${
                tab === t
                  ? 'bg-white text-slate-900 shadow-soft'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              {t} ({count})
            </button>
          );
        })}
      </div>

      {/* Bookings List */}
      <div className="mt-6 space-y-4">
        {filtered.length === 0 ? (
          <div className="card p-12 text-center">
            <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-slate-100 text-slate-400">
              <CalendarCheck className="h-8 w-8" />
            </div>
            <h3 className="mt-4 font-bold text-slate-800 text-lg">No {tab} bookings found</h3>
            <p className="mt-1 text-xs text-slate-500 max-w-xs mx-auto">
              Book a verified helper in Deoria — services starting from ₹119; booking fee from ₹29 (₹29–₹199 tiered, service charge paid directly to helper).
            </p>
            <button onClick={() => setView('home')} className="btn-primary mt-5 text-xs py-2.5 px-6">
              Find a Helper
            </button>
          </div>
        ) : (
          filtered.map((b) => {
            const mockOtp = (Math.abs(b.id.split('').reduce((acc, c) => acc + c.charCodeAt(0), 1000)) % 9000 + 1000).toString();
            const isMonthly = b.time?.toUpperCase().includes('MONTHLY') || b.notes?.toLowerCase().includes('monthly');
            const rawFee = b.platform_fee ?? (typeof b.fee === 'number' ? b.fee : undefined);
            const serviceAmount = b.amount ?? (b.totalAmount ? Math.max(0, b.totalAmount - (rawFee ?? getPlatformFee(b.totalAmount, Boolean(b.isUrgentSOS), isMonthly))) : 250);
            const platformFee = rawFee ?? getPlatformFee(serviceAmount, Boolean(b.isUrgentSOS), isMonthly);
            const totalPayable = b.totalAmount ?? (serviceAmount + platformFee);
            return (
              <div key={b.id} className="card p-5 sm:p-6 border border-slate-200 hover:border-slate-300 transition-all">
                {/* Header row */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs font-extrabold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                      ID: {b.id}
                    </span>
                    <span className="text-xs text-slate-400">•</span>
                    <span className="text-xs font-semibold text-slate-600">
                      {SERVICE_LABELS[b.service] || b.notes || b.service}
                    </span>
                  </div>
                  <span className={`badge self-start sm:self-auto border px-3 py-1 font-bold ${statusStyle[b.status]}`}>
                    {formatStatusLabel(b.status)}
                  </span>
                </div>

                {/* Worker Profile row */}
                <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  {(b.status === 'searching_helper' || b.status === 'pending') ? (
                    <div className="flex items-start gap-4">
                      <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 shadow-soft">
                        <Clock className="h-7 w-7 text-amber-600 animate-spin" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-display font-black text-slate-900 text-lg">
                            Assigning Verified Helper...
                          </h3>
                          <span className="rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 text-[10px] font-bold">
                            Matching in Progress
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-1 max-w-md">
                          Early launch in Deoria: matching with an available helper in {b.area} may take a few minutes. Helper details and call option will appear here as soon as they accept.
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                          <span className="flex items-center gap-1">
                            <CalendarCheck className="h-3.5 w-3.5 text-brand-600" /> {b.date}
                          </span>
                          <span className="flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-brand-600" /> {b.area}
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : b.status === 'manual_needed' ? (
                    <div className="flex items-start gap-4">
                      <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 shadow-soft">
                        <ShieldCheck className="h-7 w-7 text-rose-600" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-display font-black text-slate-900 text-lg">
                            Manual Assignment in Progress
                          </h3>
                          <span className="rounded-full bg-rose-100 text-rose-800 px-2.5 py-0.5 text-[10px] font-bold">
                            Priority Desk
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-1 max-w-md">
                          High demand in {b.area} — our Deoria nodal team is directly coordinating with nearby partners to assign a verified helper.
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                          <span className="flex items-center gap-1">
                            <CalendarCheck className="h-3.5 w-3.5 text-brand-600" /> {b.date}
                          </span>
                          <span className="flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-brand-600" /> {b.area}
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start gap-4">
                      <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-brand-600 text-white font-extrabold text-xl shadow-soft">
                        {b.workerName.charAt(0)}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="font-display font-bold text-slate-900 text-lg">
                            {b.workerName}
                          </h3>
                          <BadgeCheck className="h-4 w-4 text-brand-600" />
                          <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                            Aadhaar Verified
                          </span>
                          <AadhaarVerifyExplainer />
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs text-slate-500">
                          <span className="flex items-center gap-1 font-mono font-bold text-slate-800 bg-slate-100 border border-slate-200/60 px-2 py-0.5 rounded-lg">
                            <Phone className="h-3 w-3 text-emerald-600" /> {b.workerPhone || '9876543210'}
                          </span>
                          <span className="flex items-center gap-1">
                            <CalendarCheck className="h-3.5 w-3.5 text-brand-600" /> {b.date}
                          </span>
                          <span className="flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-brand-600" /> {b.time}
                          </span>
                          <span className="flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-brand-600" /> {b.area}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Actions for upcoming */}
                  <div className="flex sm:flex-col items-center sm:items-end gap-1 shrink-0">
                    <p className="font-display text-lg font-extrabold text-slate-900">
                      ₹{totalPayable}
                    </p>
                    <p className="text-[11px] text-brand-700 font-semibold">₹{platformFee} Booking Fee</p>
                  </div>
                </div>

                {/* Transparent Split-Payment Summary */}
                <div className="mt-4 rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-bold text-slate-800">
                        Service Charge (Pay Directly to Helper After Work via Cash/UPI)
                      </span>
                      <span className="block text-[10px] text-emerald-700 font-semibold italic">
                        100% goes to helper — 0% commission
                      </span>
                      {(() => {
                        if (!isUpiVisibleForBookingStatus(b.status)) return null;
                        const matchedWorker = workers.find(
                          (w) => w.id === (b.assigned_helper_id || b.workerId)
                        );
                        const helperUpi = b.workerUpiId || matchedWorker?.upi_id;
                        if (!helperUpi) return null;
                        return (
                          <span className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-mono font-bold text-emerald-900">
                            Helper UPI ID: {helperUpi}
                          </span>
                        );
                      })()}
                    </div>
                    <span className="font-extrabold text-slate-900 shrink-0">₹{serviceAmount}</span>
                  </div>
                  <div className="flex items-start justify-between gap-2 pt-1.5 border-t border-slate-200/70">
                    <div>
                      <span className="font-bold text-brand-800">
                        MadadMitra Booking Fee
                      </span>
                      <span className="block text-[10px] text-slate-500 italic">
                        Includes 48-Hour Re-work Guarantee &amp; Aadhaar-verified dispatch
                      </span>
                    </div>
                    <span className="font-extrabold text-brand-700 shrink-0">₹{platformFee}</span>
                  </div>
                  <div className="flex items-center justify-between pt-1.5 border-t border-slate-200 font-extrabold text-slate-950">
                    <span>Total Estimated Payable</span>
                    <span className="text-brand-700">₹{totalPayable}</span>
                  </div>
                </div>

                {/* MadadMitra Security OTP Box (For Upcoming / Assigned / Accepted Bookings) */}
                {(b.status === 'upcoming' || b.status === 'assigned' || b.status === 'accepted') && (
                  <div className="mt-5 rounded-2xl bg-amber-50/80 border border-amber-200/80 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-200/60 text-amber-800">
                        <ShieldCheck className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-amber-950">
                          Service Start Code (MadadMitra SafeStart™ Security Protocol)
                        </p>
                        <p className="text-[11px] text-amber-800">
                          Share this OTP with {b.workerName} only after they arrive at your home.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 self-start sm:self-auto">
                      <span className="text-xs font-semibold text-amber-800">OTP:</span>
                      <span className="rounded-xl bg-white px-3.5 py-1.5 font-mono text-base font-extrabold tracking-widest text-slate-900 shadow-sm border border-amber-200">
                        {b.startJobOtp || mockOtp}
                      </span>
                    </div>
                  </div>
                )}

                {/* Notes or Address info if present */}
                {b.address && (
                  <p className="mt-3 text-xs text-slate-500 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                    <span className="font-bold text-slate-700">Service Location: </span>
                    {b.status === 'searching_helper' || b.status === 'pending'
                      ? `Deoria, ${b.area} (Exact house & landmark revealed once partner accepts)`
                      : b.address}
                  </p>
                )}

                {/* Bottom Action Buttons */}
                <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {b.status === 'searching_helper' || b.status === 'pending' ? (
                      <span className="text-xs text-amber-700 font-bold bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 animate-spin text-amber-600" />
                        <span>Awaiting partner acceptance...</span>
                      </span>
                    ) : b.status === 'manual_needed' ? (
                      <a
                        href={`tel:${SUPPORT_CONFIG.phoneDisplay.replace(/[^+\d]/g, '')}`}
                        className="btn bg-rose-600 hover:bg-rose-500 text-white py-1.5 px-3 text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-sm"
                      >
                        <Phone className="h-3.5 w-3.5" />
                        <span>Call Deoria Helpdesk</span>
                      </a>
                    ) : (
                      <a
                        href={`tel:${b.workerPhone || '9876543210'}`}
                        className="btn bg-emerald-600 hover:bg-emerald-500 text-white py-1.5 px-3 text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-sm active:scale-95 transition-all cursor-pointer"
                      >
                        <Phone className="h-3.5 w-3.5" />
                        <span>Call Helper ({b.workerPhone || '9876543210'})</span>
                      </a>
                    )}
                    <button
                      onClick={() => setActiveInvoiceModal(b)}
                      className="btn-ghost py-2 px-3 text-xs flex items-center gap-1.5 text-slate-700"
                    >
                      <FileText className="h-3.5 w-3.5 text-brand-600" /> Invoice Breakdown
                    </button>
                  </div>

                  {(b.status === 'upcoming' ||
                    b.status === 'pending' ||
                    b.status === 'searching_helper' ||
                    b.status === 'assigned' ||
                    b.status === 'accepted') && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setCancelTarget(b)}
                        className="btn-ghost py-2 px-3 text-xs text-error-600 hover:bg-error-50"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Cancel Booking
                      </button>
                      {b.status === 'upcoming' && (
                        <button
                          onClick={() => markCompleted(b)}
                          className="btn-primary py-2 px-3.5 text-xs flex items-center gap-1"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Mark Completed
                        </button>
                      )}
                    </div>
                  )}

                  {b.status === 'completed' && (() => {
                    const existingRework = reworkRequests.find((r) => r.booking_id === b.id);
                    const eligibility = isBookingEligibleFor48HourRework(b, nowTick);
                    const countdown = existingRework
                      ? formatReworkCountdown(existingRework.deadline_at, existingRework.created_at, nowTick)
                      : formatReworkCountdown(eligibility.deadlineIso, null, nowTick);

                    return (
                    <div className="flex flex-wrap items-center gap-2">
                      {existingRework ? (
                        <span className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 border border-amber-200 px-3 py-1.5 text-xs font-bold text-amber-900">
                          <ShieldCheck className="h-3.5 w-3.5 text-amber-700 shrink-0" />
                          <span>
                            Re-work ({existingRework.status.replace(/_/g, ' ')})
                            {existingRework.status === 'resolved' || existingRework.status === 'closed'
                              ? ''
                              : ` • ${countdown.label}`}
                          </span>
                        </span>
                      ) : eligibility.eligible ? (
                        <button
                          onClick={() => {
                            setReworkIssueText('');
                            setReworkTarget(b);
                          }}
                          className="btn-ghost py-2 px-3 text-xs flex items-center gap-1.5 text-emerald-800 bg-emerald-50 border-emerald-300 hover:bg-emerald-100 font-bold cursor-pointer"
                        >
                          <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                          <span>Request 48-Hour Re-work ({countdown.label})</span>
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-xl bg-slate-100 border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-500">
                          <Clock className="h-3 w-3" />
                          <span>48-Hour Re-work Window Ended</span>
                        </span>
                      )}

                      {ratedBookings[b.id] ? (
                        <span className="flex items-center gap-1 text-xs font-bold text-amber-600 bg-amber-50 px-3 py-1.5 rounded-xl">
                          <Star className="h-3.5 w-3.5 fill-amber-400" /> Rated {ratedBookings[b.id]} Stars
                        </span>
                      ) : (
                        <button
                          onClick={() => setRatingTarget(b)}
                          className="btn-ghost py-2 px-3 text-xs flex items-center gap-1 text-amber-700 border-amber-200 hover:bg-amber-50 font-bold"
                        >
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" /> Rate Experience
                        </button>
                      )}
                      <button
                        onClick={() => setView('home')}
                        className="btn-primary py-2 px-3.5 text-xs flex items-center gap-1"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Book Again
                      </button>
                    </div>
                    );
                  })()}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* CALL HELPER MODAL */}
      {activeCallModal && (
        <Modal open={true} onClose={() => setActiveCallModal(null)} title="Contact Service Partner">
          <div className="text-center py-4 space-y-4">
            <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-emerald-100 text-emerald-600 shadow-sm">
              <Phone className="h-8 w-8" />
            </div>
            <div>
              <h3 className="font-display text-xl font-bold text-slate-900">
                {activeCallModal.workerName}
              </h3>
              <p className="text-xs text-slate-500">{SERVICE_LABELS[activeCallModal.service]}</p>
              <p className="mt-3 font-mono text-lg font-bold text-slate-800">
                {activeCallModal.workerPhone || SUPPORT_CONFIG.phoneDisplay}
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                Available between 07:00 AM - 08:00 PM for booking coordination
              </p>
            </div>
            <div className="pt-2 flex gap-2">
              <button onClick={() => setActiveCallModal(null)} className="btn-ghost flex-1 text-xs">
                Close
              </button>
              <a
                href={`tel:${(activeCallModal.workerPhone || SUPPORT_CONFIG.phoneDisplay).replace(/[^+\d]/g, '')}`}
                className="btn-primary flex-1 text-xs py-3 flex items-center justify-center gap-1"
              >
                <Phone className="h-3.5 w-3.5" /> Call Now
              </a>
            </div>
          </div>
        </Modal>
      )}

      {/* INVOICE BREAKDOWN MODAL */}
      {activeInvoiceModal && (() => {
        const invMonthly = activeInvoiceModal.time?.toUpperCase().includes('MONTHLY') || activeInvoiceModal.notes?.toLowerCase().includes('monthly');
        const invRawFee = activeInvoiceModal.platform_fee ?? (typeof activeInvoiceModal.fee === 'number' ? activeInvoiceModal.fee : undefined);
        const invServiceAmt = activeInvoiceModal.amount ?? (activeInvoiceModal.totalAmount ? Math.max(0, activeInvoiceModal.totalAmount - (invRawFee ?? getPlatformFee(activeInvoiceModal.totalAmount, Boolean(activeInvoiceModal.isUrgentSOS), invMonthly))) : 250);
        const invPlatformFee = invRawFee ?? getPlatformFee(invServiceAmt, Boolean(activeInvoiceModal.isUrgentSOS), invMonthly);
        const invTotal = activeInvoiceModal.totalAmount ?? (invServiceAmt + invPlatformFee);
        return (
        <Modal open={true} onClose={() => setActiveInvoiceModal(null)} title="Official Bill & Booking Fee Receipt">
          <div className="space-y-4 py-2">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <p className="font-display font-bold text-slate-900">MadadMitra Household Services</p>
                <p className="text-[11px] text-slate-400">Order ID: {activeInvoiceModal.id}</p>
              </div>
              <span className="badge bg-emerald-100 text-emerald-800">0% Helper Commission</span>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between text-slate-700 gap-2">
                <div>
                  <span className="font-semibold">Service Charge (Pay Directly to Helper After Work via Cash/UPI)</span>
                  <span className="block text-[10px] text-emerald-700">100% goes to {activeInvoiceModal.workerName} — 0% commission</span>
                  {(() => {
                    if (!isUpiVisibleForBookingStatus(activeInvoiceModal.status)) return null;
                    const matchedWorker = workers.find(
                      (w) => w.id === (activeInvoiceModal.assigned_helper_id || activeInvoiceModal.workerId)
                    );
                    const helperUpi = activeInvoiceModal.workerUpiId || matchedWorker?.upi_id;
                    if (!helperUpi) return null;
                    return (
                      <span className="mt-1 inline-block font-mono text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                        Helper UPI ID: {helperUpi}
                      </span>
                    );
                  })()}
                </div>
                <span className="font-bold text-slate-900 shrink-0">₹{invServiceAmt}</span>
              </div>
              <div className="flex justify-between text-brand-800 gap-2">
                <div>
                  <span className="font-semibold">MadadMitra Booking Fee</span>
                  <span className="block text-[10px] text-slate-500">Includes 48-Hour Re-work Guarantee &amp; Aadhaar-verified dispatch</span>
                </div>
                <span className="font-bold text-brand-700 shrink-0">₹{invPlatformFee}</span>
              </div>
              <div className="flex justify-between text-slate-500">
                <span>GST / Taxes (18% included in Platform Fee)</span>
                <span className="font-semibold text-slate-700">₹{(invPlatformFee * 0.18).toFixed(2)} (Included)</span>
              </div>
              <div className="border-t border-slate-200 pt-2 flex justify-between font-display text-base font-extrabold text-slate-900">
                <span>Total Estimated Payable</span>
                <span>₹{invTotal}</span>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 p-3 text-[11px] text-slate-500">
              💡 Zero hidden charges. Your Booking Fee unlocks Aadhaar-verified dispatch and our 48-Hour Re-work Guarantee.
            </div>

            <button onClick={() => setActiveInvoiceModal(null)} className="btn-primary w-full text-xs py-3">
              Done
            </button>
          </div>
        </Modal>
        );
      })()}

      {/* RATE HELPER MODAL */}
      {ratingTarget && (
        <Modal open={true} onClose={() => setRatingTarget(null)} title="Rate Your Service Experience">
          <div className="text-center py-4 space-y-4">
            <p className="text-sm font-semibold text-slate-700">
              How was your service with <span className="text-brand-700 font-bold">{ratingTarget.workerName}</span>?
            </p>
            <div className="flex justify-center gap-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  onClick={() => setSelectedRating(star)}
                  className="p-1 hover:scale-110 transition-transform"
                >
                  <Star
                    className={`h-8 w-8 ${
                      star <= selectedRating
                        ? 'fill-amber-400 text-amber-400'
                        : 'text-slate-300'
                    }`}
                  />
                </button>
              ))}
            </div>
            <p className="text-xs font-bold text-amber-700">
              {selectedRating === 5
                ? '⭐ Excellent! Highly Recommended'
                : selectedRating === 4
                ? '⭐ Very Good'
                : selectedRating === 3
                ? 'Average Service'
                : 'Needs Improvement'}
            </p>
            <textarea
              rows={2}
              placeholder="Leave a quick review for the community (optional)..."
              className="input text-xs"
            />
            <div className="flex gap-2">
              <button onClick={() => setRatingTarget(null)} className="btn-ghost flex-1 text-xs">
                Cancel
              </button>
              <button onClick={handleRateSubmit} className="btn-primary flex-1 text-xs py-2.5">
                Submit Review
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Deoria Booking & Re-work Support Block */}
      <div className="mt-8">
        <SupportContactCard
          title="Deoria Booking & 48-Hour Re-work Help"
          subtitle="Need help with helper assignment, 48-hour re-work coordination, or booking fee refunds?"
        />
      </div>

      {/* 48-HOUR RE-WORK REQUEST MODAL */}
      {reworkTarget && (
        <Modal
          open={true}
          onClose={() => !submittingRework && setReworkTarget(null)}
          title={`Request 48-Hour Re-work • ${reworkTarget.bookingCode || reworkTarget.id}`}
        >
          {(() => {
            const elig = isBookingEligibleFor48HourRework(reworkTarget, nowTick);
            const cd = formatReworkCountdown(elig.deadlineIso, null, nowTick);
            return (
              <div className="space-y-4 py-1">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2 font-bold text-emerald-950">
                    <span>{SERVICE_LABELS[reworkTarget.service] || reworkTarget.service}</span>
                    <span className="font-mono text-emerald-800">{cd.label}</span>
                  </div>
                  <p className="text-emerald-800">
                    Helper: <strong>{reworkTarget.workerName}</strong> • Area: <strong>{reworkTarget.area}</strong>
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    What needs to be fixed or re-worked? *
                  </label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {[
                      'Part of the requested cleaning task was missed',
                      'Issue recurred within 48 hours of service',
                      'Quality finishing touch-up needed',
                    ].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setReworkIssueText(preset)}
                        className="rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700 cursor-pointer"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={3}
                    value={reworkIssueText}
                    onChange={(e) => setReworkIssueText(e.target.value)}
                    placeholder="Describe the exact issue (at least 10 characters)..."
                    className="input text-xs w-full resize-none"
                  />
                </div>

                <div className="flex gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={submittingRework}
                    onClick={() => setReworkTarget(null)}
                    className="btn-ghost flex-1 text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={submittingRework || reworkIssueText.trim().length < 10}
                    onClick={async () => {
                      if (!elig.eligible) {
                        showToast('48-Hour Re-work window has expired for this booking.', 'error');
                        setReworkTarget(null);
                        return;
                      }
                      setSubmittingRework(true);
                      try {
                        const res = await createReworkRequest({
                          bookingId: reworkTarget.id,
                          bookingCode: reworkTarget.bookingCode || null,
                          customerId: reworkTarget.customerId || currentUser?.id || null,
                          customerName: reworkTarget.customerName || currentUser?.fullName || null,
                          customerPhone: reworkTarget.customerPhone || currentUser?.phone || null,
                          helperId: reworkTarget.assigned_helper_id || reworkTarget.workerId || null,
                          helperName: reworkTarget.workerName || null,
                          serviceName: SERVICE_LABELS[reworkTarget.service] || reworkTarget.service,
                          area: reworkTarget.area || 'Deoria',
                          issueSummary: reworkIssueText.trim(),
                          deadlineAt: elig.deadlineIso,
                        });
                        if (!res.success || !res.record) {
                          showToast(res.error || 'Could not submit re-work request. Please try again.', 'error');
                          return;
                        }
                        setReworkRequests((prev) => [res.record!, ...prev]);
                        setReworkTarget(null);
                        showToast(
                          `48-Hour Re-work Support request submitted for ${reworkTarget.bookingCode || reworkTarget.id}.`,
                          'success',
                          6000
                        );
                      } catch (err) {
                        console.error('Rework request submit failed:', err);
                        showToast('Failed to submit re-work request. Please try again.', 'error');
                      } finally {
                        setSubmittingRework(false);
                      }
                    }}
                    className="btn-primary flex-1 text-xs py-2.5 disabled:opacity-40 cursor-pointer"
                  >
                    {submittingRework ? 'Submitting...' : 'Submit Re-work Request'}
                  </button>
                </div>
              </div>
            );
          })()}
        </Modal>
      )}

      {/* CANCEL CONFIRMATION MODAL */}
      {cancelTarget && (
        <Modal open={true} onClose={() => setCancelTarget(null)} title="Cancel Booking?">
          <div className="py-2 space-y-3">
            <p className="text-xs text-slate-600">
              Are you sure you want to cancel the appointment with{' '}
              <span className="font-bold text-slate-900">{cancelTarget.workerName}</span> on{' '}
              <span className="font-semibold">{cancelTarget.date}</span> at{' '}
              <span className="font-semibold">{cancelTarget.time}</span>?
            </p>
            <div className="rounded-xl bg-amber-50 p-2.5 text-[11px] text-amber-800">
              Free cancellation available up to 2 hours before scheduled slot. Your ₹{cancelTarget.platform_fee ?? cancelTarget.fee ?? 29} Booking Fee
              will be credited to your account.
            </div>
            <div className="flex gap-2 pt-2">
              <button onClick={() => setCancelTarget(null)} className="btn-ghost flex-1 text-xs">
                Keep Booking
              </button>
              <button onClick={confirmCancel} className="btn-primary bg-error-600 hover:bg-error-700 flex-1 text-xs">
                Confirm Cancellation
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
