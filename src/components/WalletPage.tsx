import { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  Wallet,
  Landmark,
  Clock,
  ShieldCheck,
  PlusCircle,
  Sparkles,
  CheckCircle2,
  Edit2,
  Trash2,
  AlertCircle,
  Receipt,
  Check,
  RefreshCw,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { saveUserUpiIdToSupabase, saveSession } from '../services/authService';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { SERVICE_LABELS, type ServiceId } from '../data/mockData';
import { getPlatformFee, IS_PAYMENT_GATEWAY_LIVE } from '../services/pricingService';
import {
  getTokenLedgerSummary,
  isValidHelperUpiId,
  saveHelperUpiId,
  LEAD_TOKEN_COST_INR,
  SIGNUP_FREE_LEADS,
} from '../services/tokenLedgerService';
import Modal from './Modal';

function formatReceiptDate(dateStr?: string): string {
  if (!dateStr) return 'Recently';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return dateStr;
  }
}

interface ReceiptRecord {
  id: string;
  service?: ServiceId | string;
  service_category?: string;
  created_at?: string;
  date?: string;
  platform_fee?: number;
  fee?: number;
  amount?: number;
  totalAmount?: number;
  isUrgentSOS?: boolean;
}

export default function WalletPage() {
  const { currentUser, setCurrentUser, setView, bookings, workers, showToast } = useApp();
  const [sikkeBalance, setSikkeBalance] = useState(0);
  const [leadsUsedThisMonth, setLeadsUsedThisMonth] = useState(0);

  const safeWorkers = useMemo(() => (Array.isArray(workers) ? workers : []), [workers]);
  const safeBookings = useMemo(() => (Array.isArray(bookings) ? bookings : []), [bookings]);
  const matchingWorker = useMemo(() => {
    if (!currentUser || currentUser.role !== 'worker') return undefined;
    const myPhoneDigits = currentUser.phone ? currentUser.phone.replace(/\D/g, '').slice(-10) : '';
    return safeWorkers.find(
      (w) =>
        (currentUser.id && w?.user_id === currentUser.id) ||
        (myPhoneDigits.length >= 8 &&
          w?.phone &&
          String(w.phone).replace(/\D/g, '').endsWith(myPhoneDigits))
    );
  }, [safeWorkers, currentUser]);
  const helperKey = matchingWorker?.id || currentUser?.id || '';

  useEffect(() => {
    if (!currentUser || currentUser.role !== 'worker' || !helperKey) return;
    let active = true;
    getTokenLedgerSummary(helperKey, currentUser.id)
      .then((summary) => {
        if (!active) return;
        setSikkeBalance(Number(summary?.balance ?? 0));
        setLeadsUsedThisMonth(Number(summary?.usedThisMonth ?? 0));
      })
      .catch(() => {
        if (active) {
          setSikkeBalance(0);
          setLeadsUsedThisMonth(0);
        }
      });
    return () => {
      active = false;
    };
  }, [currentUser, helperKey, safeBookings]);

  // Receipts State
  const [receipts, setReceipts] = useState<ReceiptRecord[]>([]);
  const [receiptsLoading, setReceiptsLoading] = useState(true);

  // UPI Management State
  const [isUpiModalOpen, setIsUpiModalOpen] = useState(false);
  const [inputUpi, setInputUpi] = useState('');
  const [upiError, setUpiError] = useState('');
  const [savingUpi, setSavingUpi] = useState(false);

  // Load Real Receipts from Supabase & App Context
  useEffect(() => {
    if (!currentUser) return;
    const activeUser = currentUser;

    let isMounted = true;
    async function loadReceipts() {
      setReceiptsLoading(true);
      const cleanPhone = activeUser.phone?.replace(/\D/g, '').slice(-10);

      // 1. Query Supabase bookings table
      if (isSupabaseConfigured && supabase) {
        try {
          let query = supabase
            .from('bookings')
            .select('*')
            .order('created_at', { ascending: false });

          if (activeUser.id && !activeUser.id.startsWith('usr_') && cleanPhone) {
            query = query.or(`customer_id.eq.${activeUser.id},customer_phone.ilike.%${cleanPhone}%`);
          } else if (activeUser.id && !activeUser.id.startsWith('usr_')) {
            query = query.eq('customer_id', activeUser.id);
          } else if (cleanPhone) {
            query = query.ilike('customer_phone', `%${cleanPhone}%`);
          }

          const { data, error } = await query;
          if (!error && data && data.length > 0 && isMounted) {
            setReceipts(data as ReceiptRecord[]);
            setReceiptsLoading(false);
            return;
          }
        } catch (err) {
          console.warn('Error fetching Supabase receipts:', err);
        }
      }

      // 2. Fall back to local app context bookings
      if (isMounted) {
        const userBookings = safeBookings.filter((b) => {
          const bPhone = b.customerPhone?.replace(/\D/g, '').slice(-10);
          return (
            (cleanPhone && bPhone === cleanPhone) ||
            b.customerId === activeUser.id
          );
        });
        setReceipts(userBookings);
        setReceiptsLoading(false);
      }
    }

    loadReceipts();

    return () => {
      isMounted = false;
    };
  }, [currentUser, safeBookings]);

  // UPI Validation helper (strict regex: ^[a-zA-Z0-9._-]+@[a-zA-Z0-9]+$)
  const validateUpi = (val: string) => isValidHelperUpiId(val);

  const openUpiModal = () => {
    setInputUpi(currentUser?.upi_id || matchingWorker?.upi_id || '');
    setUpiError('');
    setIsUpiModalOpen(true);
  };

  const handleSaveUpi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setUpiError('');
    const clean = inputUpi.trim();

    if (!clean) {
      setUpiError('Please enter a valid UPI ID (e.g. name@okaxis)');
      return;
    }

    if (!validateUpi(clean)) {
      setUpiError('Invalid UPI ID format. Use letters, digits, ., _, - before @ and letters/digits after @ (e.g. name@okaxis).');
      return;
    }

    setSavingUpi(true);
    try {
      let ok = false;
      if (currentUser.role === 'worker') {
        const res = await saveHelperUpiId(matchingWorker?.id || '', currentUser.id, clean);
        ok = res.success;
        if (!res.success) {
          setUpiError(res.error || 'Could not save UPI ID. Please try again.');
          return;
        }
      } else {
        ok = await saveUserUpiIdToSupabase(currentUser.id, clean);
        if (!ok && isSupabaseConfigured) {
          setUpiError('Could not save UPI ID to database. Please try again.');
          return;
        }
      }

      const updatedUser = { ...currentUser, upi_id: clean };
      saveSession(updatedUser);
      setCurrentUser(updatedUser);
      setIsUpiModalOpen(false);
      showToast('UPI ID saved successfully!', 'success');
    } catch (err) {
      console.error('Save UPI error:', err);
      setUpiError('Failed to save UPI ID. Please try again.');
    } finally {
      setSavingUpi(false);
    }
  };

  const handleRemoveUpi = async () => {
    if (!currentUser) return;
    if (!confirm('Are you sure you want to remove your saved UPI ID?')) return;

    setSavingUpi(true);
    try {
      const ok = await saveUserUpiIdToSupabase(currentUser.id, '');
      if (!ok && isSupabaseConfigured) {
        showToast('Could not remove UPI ID on server. Please try again.', 'error');
        return;
      }

      const updatedUser = { ...currentUser, upi_id: '' };
      saveSession(updatedUser);
      setCurrentUser(updatedUser);
      showToast('UPI ID removed', 'info');
    } catch (err) {
      console.error('Remove UPI error:', err);
      showToast('Failed to remove UPI ID.', 'error');
    } finally {
      setSavingUpi(false);
    }
  };

  if (!currentUser) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-20 text-center animate-fade-in">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-brand-50 text-brand-600 mb-4 shadow-soft">
          <Wallet className="h-8 w-8" />
        </div>
        <h2 className="font-display text-2xl font-extrabold text-slate-900">Sign in to view Wallet</h2>
        <p className="mt-2 text-slate-500">Manage your earnings, lead tokens, and refund protections.</p>
        <button onClick={() => setView('home')} className="btn-primary mt-6">
          Back to Home
        </button>
      </div>
    );
  }

  const isWorker = currentUser.role === 'worker';
  const savedUpiId = currentUser.upi_id || matchingWorker?.upi_id || '';
  const helperCompletedBookings = safeBookings.filter(
    (b) =>
      b?.status === 'completed' &&
      (b.workerId === helperKey ||
        b.assigned_helper_id === helperKey ||
        (currentUser.fullName && b.workerName && b.workerName.toLowerCase() === currentUser.fullName.toLowerCase()))
  );
  const directCashEarned = helperCompletedBookings.reduce(
    (sum, b) => sum + (b.amount ?? b.totalAmount ?? 0),
    0
  );
  const leadFeesUsedInr = leadsUsedThisMonth * LEAD_TOKEN_COST_INR;

  return (
    <div className="pb-28 max-w-4xl mx-auto px-3 sm:px-6 py-4 sm:py-6 animate-fade-in w-full max-w-full overflow-x-hidden">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-4">
          <button
            onClick={() => setView(isWorker ? 'worker' : 'home')}
            className="p-2 rounded-full hover:bg-slate-100 text-slate-600 transition-colors"
            aria-label="Back"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900">
              {isWorker ? 'Lead Sikka & Earnings' : 'Madad Wallet & Suraksha'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              {isWorker
                ? 'Manage your lead tokens (सिक्के) and direct customer earnings'
                : 'Manage your warranty, refund protections, and saved UPI'}
            </p>
          </div>
        </div>
      </div>

      {isWorker ? (
        // ---------------- WORKER WALLET VIEW (SIKKA TOKEN MODEL) ----------------
        <div className="space-y-6 w-full max-w-full">
          {/* SIKKA TOKENS CARD */}
          <div className="card bg-gradient-to-br from-amber-600 via-amber-700 to-amber-900 p-4 sm:p-8 text-white relative overflow-hidden shadow-xl w-full max-w-full">
            <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div>
                <span className="text-amber-200 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4" /> Acceptance Credits
                </span>
                <h2 className="font-display text-4xl sm:text-5xl font-black mt-1 text-white">
                  {sikkeBalance} <span className="text-amber-200 text-2xl">Credits</span>
                </h2>
                <p className="text-amber-100 text-xs mt-2 max-w-md">
                  0% commission. 1 Credit = 1 Accepted Customer Job. New helpers receive {SIGNUP_FREE_LEADS} Free Acceptance Credits on signup.
                </p>
              </div>
              <div className="flex flex-col items-start sm:items-end gap-2">
                <button
                  type="button"
                  onClick={() => setView('partner-pass')}
                  className="btn bg-white text-slate-900 hover:bg-amber-50 px-5 py-3 font-black rounded-xl shadow-lg flex items-center justify-center gap-2 text-sm cursor-pointer"
                >
                  <PlusCircle className="h-4 w-4 text-amber-700" />
                  <span>View Partner Passes</span>
                </button>
                <span className="text-[11px] text-amber-100 font-semibold">
                  {SIGNUP_FREE_LEADS} Free Acceptance Credits on signup
                </span>
              </div>
            </div>
            {!IS_PAYMENT_GATEWAY_LIVE && (
              <div className="relative z-10 mt-4 rounded-xl bg-slate-950/40 border border-amber-300/30 p-3 text-xs text-amber-50">
                Online Payment Gateway Activation in Progress. Helpers keep 100% of customer payments with 0% commission.
              </div>
            )}
          </div>

          {/* DIRECT CASH COLLECTION EXPLANATION */}
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-start gap-3">
            <ShieldCheck className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
            <div className="text-xs text-emerald-900 leading-relaxed">
              <strong>0% Commission • Direct Settlement: </strong>
              Many platforms charge commissions from your hard work. MadadMitra takes 0% commission — only ₹{LEAD_TOKEN_COST_INR} per accepted job. Customers pay the service charge directly to you in cash or via your personal UPI ID after completion.
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="card p-5 border border-slate-100">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-600 mb-3">
                <Wallet className="h-5 w-5" />
              </div>
              <p className="text-xs font-bold uppercase text-slate-400 tracking-wider">Direct Cash Earned</p>
              <p className="font-display text-xl font-bold text-slate-900 mt-1">
                ₹{directCashEarned.toLocaleString('en-IN')}
              </p>
              <p className="text-[10px] text-slate-400 mt-0.5">
                {helperCompletedBookings.length > 0
                  ? `From ${helperCompletedBookings.length} completed job(s)`
                  : 'Retained directly from customers'}
              </p>
            </div>
            <div className="card p-5 border border-slate-100">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-amber-50 text-amber-600 mb-3">
                <Clock className="h-5 w-5" />
              </div>
              <p className="text-xs font-bold uppercase text-slate-400 tracking-wider">Sikke Used This Month</p>
              <p className="font-display text-xl font-bold text-slate-900 mt-1">
                {leadsUsedThisMonth} {leadsUsedThisMonth === 1 ? 'Lead' : 'Leads'}
              </p>
              <p className="text-[10px] text-slate-400 mt-0.5">
                Lead token value used: ₹{leadFeesUsedInr} (₹{LEAD_TOKEN_COST_INR}/accepted job)
              </p>
            </div>
          </div>

          {/* Bank / UPI Details */}
          <div className="card p-6 border border-slate-100">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-bold text-slate-900">Personal UPI ID for Direct Customer Transfers</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Shared with customers only after you accept their booking.
                </p>
              </div>
              <button onClick={openUpiModal} className="text-xs font-bold text-brand-600 hover:underline">
                {savedUpiId ? 'Edit' : 'Add UPI ID'}
              </button>
            </div>
            <div className="flex items-center gap-4 rounded-xl bg-slate-50 p-4 border border-slate-200">
              <div className="grid h-12 w-12 place-items-center rounded-xl bg-white shadow-sm border border-slate-100">
                <Landmark className="h-6 w-6 text-slate-700" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-slate-900">PhonePe / GPay / BHIM UPI</p>
                <p className="text-xs text-slate-600 font-mono mt-0.5 truncate">
                  {savedUpiId || 'No personal UPI ID added yet'}
                </p>
              </div>
              <span
                className={`badge font-bold ml-auto text-[10px] ${
                  savedUpiId ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'
                }`}
              >
                {savedUpiId ? 'Saved' : 'Not Set'}
              </span>
            </div>
          </div>
        </div>
      ) : (
        // ---------------- CUSTOMER WALLET VIEW ----------------
        <div className="space-y-6">
          {/* Madad Suraksha & Protection Card */}
          <div className="card bg-gradient-to-r from-slate-900 to-slate-800 p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-400 mb-1 uppercase tracking-wider">
              <ShieldCheck className="h-4 w-4" /> Madad Suraksha Protection Status
            </div>
            <h2 className="font-display text-4xl sm:text-5xl font-extrabold flex items-center gap-3">
              <span>Active</span>
              <span className="text-emerald-400 text-3xl font-black">✓</span>
            </h2>
            <p className="text-slate-300 text-xs sm:text-sm mt-2 max-w-lg leading-relaxed">
              Every booking made via MadadMitra comes with{' '}
              <strong>Booking fee from ₹29 (₹29–₹199 tiered; service charge paid directly to helper)</strong>, unlocking our{' '}
              <strong>48-Hour Re-work Guarantee</strong> and Aadhaar-verified dispatch.
            </p>
          </div>

          {/* 3. Fast UPI & Cards with REAL Saveable UPI ID */}
          <div className="card p-6 border border-slate-100 shadow-soft">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-bold text-slate-900">Fast UPI & Cards</h3>
                <p className="text-xs text-slate-500">Your preferred payment method for instant 1-click Suraksha checkout</p>
              </div>
              <button
                onClick={openUpiModal}
                className="btn-ghost text-xs font-bold text-brand-600 hover:text-brand-700 flex items-center gap-1.5 py-1.5 px-3 rounded-xl border border-brand-200 bg-brand-50/50 hover:bg-brand-50"
              >
                {savedUpiId ? (
                  <>
                    <Edit2 className="h-3.5 w-3.5" />
                    <span>Edit UPI</span>
                  </>
                ) : (
                  <>
                    <PlusCircle className="h-3.5 w-3.5" />
                    <span>+ Add New</span>
                  </>
                )}
              </button>
            </div>

            {savedUpiId ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-slate-50 to-emerald-50/40 p-4 border border-emerald-200/80">
                <div className="flex items-center gap-3.5">
                  <div className="grid h-11 w-11 place-items-center rounded-xl bg-white shadow-xs border border-emerald-200 text-sm font-black text-brand-700">
                    UPI
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-bold text-slate-900 text-sm">Instant PhonePe / Google Pay / Paytm</p>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black uppercase tracking-wider">
                        <Check className="h-3 w-3 text-emerald-600" /> Preferred
                      </span>
                    </div>
                    <p className="text-xs font-mono font-bold text-slate-700 mt-1 select-all">{savedUpiId}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-center">
                  <button
                    onClick={openUpiModal}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-white transition-colors"
                    title="Edit UPI ID"
                  >
                    <Edit2 className="h-4 w-4" />
                  </button>
                  <button
                    onClick={handleRemoveUpi}
                    className="p-1.5 rounded-lg text-red-500 hover:text-red-700 hover:bg-red-50 transition-colors"
                    title="Remove UPI ID"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/60 p-6 text-center">
                <div className="mx-auto grid h-10 w-10 place-items-center rounded-full bg-slate-100 text-slate-500 mb-2">
                  <Landmark className="h-5 w-5" />
                </div>
                <h4 className="text-sm font-bold text-slate-800">No UPI ID saved yet</h4>
                <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                  Add your UPI ID for 1-click Suraksha checkout and direct guarantee claim payouts.
                </p>
                <button
                  onClick={openUpiModal}
                  className="mt-3.5 inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-xs font-bold text-white shadow-soft hover:bg-brand-700 active:scale-95 transition-all"
                >
                  <PlusCircle className="h-3.5 w-3.5" />
                  <span>Add Preferred UPI ID</span>
                </button>
              </div>
            )}
          </div>

          {/* 2. Real Booking & Protection Receipts (Replaced hardcoded ₹15 dummy receipt) */}
          <div className="card p-6 border border-slate-100 shadow-soft">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-bold text-slate-900">Recent In-App Protection Receipts</h3>
                <p className="text-xs text-slate-500">Official Madad Suraksha &amp; platform convenience receipts</p>
              </div>
              <span className="text-xs font-bold text-slate-400">
                {receipts.length} {receipts.length === 1 ? 'Receipt' : 'Receipts'}
              </span>
            </div>

            {receiptsLoading ? (
              <div className="py-8 flex flex-col items-center justify-center text-slate-400 gap-2">
                <RefreshCw className="h-5 w-5 animate-spin text-brand-600" />
                <span className="text-xs font-medium">Loading your official receipts...</span>
              </div>
            ) : receipts.length > 0 ? (
              <div className="divide-y divide-slate-100">
                {receipts.map((b) => {
                  const serviceLabel =
                    SERVICE_LABELS[b.service as ServiceId] ||
                    b.service_category ||
                    b.service ||
                    'Household Helper';
                  const bookingDate = formatReceiptDate(b.created_at || b.date);
                  const receiptFee =
                    b.platform_fee ??
                    (b.fee && b.fee >= 29 ? b.fee : getPlatformFee(b.amount ?? b.totalAmount ?? 250, Boolean(b.isUrgentSOS)));

                  return (
                    <div key={b.id} className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100 shrink-0">
                          <ShieldCheck className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="font-bold text-slate-900 text-sm truncate">MadadMitra Booking Fee</p>
                            <span className="inline-flex items-center text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                              Covered
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 truncate mt-0.5">
                            {serviceLabel} Service • {bookingDate}
                          </p>
                          <p className="text-[10px] text-slate-400 font-mono">
                            Ref: #{b.id?.slice(0, 14)}
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="font-black text-slate-900 text-base">₹{receiptFee}</span>
                        <p className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider">Booking Fee</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              // Clean Empty State
              <div className="py-10 text-center rounded-2xl bg-slate-50/50 border border-dashed border-slate-200 p-6">
                <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-slate-400 mb-3">
                  <Receipt className="h-6 w-6" />
                </div>
                <h4 className="font-bold text-slate-800 text-sm">No receipts yet</h4>
                <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                  Your booking & Suraksha protection receipts will appear here automatically when you book a helper.
                </p>
                <button
                  onClick={() => setView('home')}
                  className="btn-primary mt-4 text-xs font-bold py-2 px-4 rounded-xl shadow-soft"
                >
                  Book a Verified Helper
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* UPI MODAL */}
      <Modal isOpen={isUpiModalOpen} onClose={() => setIsUpiModalOpen(false)} title="Manage Preferred UPI ID">
        <form onSubmit={handleSaveUpi} className="space-y-4 text-left">
          <div className="text-center pb-2">
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-600 mb-2">
              <Landmark className="h-6 w-6" />
            </div>
            <h3 className="font-display font-extrabold text-slate-900 text-lg">Save Your UPI ID</h3>
            <p className="text-xs text-slate-500 mt-1">
              Used for 1-click Suraksha checkout and direct 48-Hour guarantee settlements.
            </p>
          </div>

          {upiError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium flex items-start gap-2">
              <AlertCircle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
              <span>{upiError}</span>
            </div>
          )}

          <div>
            <label className="text-xs font-bold text-slate-700 block mb-1">
              Enter Virtual Payment Address (UPI ID) *
            </label>
            <div className="relative">
              <input
                type="text"
                required
                autoFocus
                placeholder="e.g. name@okaxis, 9876543210@paytm"
                value={inputUpi}
                onChange={(e) => setInputUpi(e.target.value.replace(/\s+/g, ''))}
                className="input text-xs sm:text-sm font-mono font-medium"
              />
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Accepted handles: @okaxis, @okhdfcbank, @paytm, @ybl, @ibl, @oksbi, etc.
            </p>
          </div>

          {/* Quick handle suggestions */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[11px] font-bold text-slate-500 mr-1">Quick Suffix:</span>
            {['@okaxis', '@okhdfcbank', '@paytm', '@ybl', '@oksbi'].map((suffix) => (
              <button
                key={suffix}
                type="button"
                onClick={() => {
                  const base = inputUpi.split('@')[0] || (currentUser?.phone ? currentUser.phone.replace(/\D/g, '').slice(-10) : 'user');
                  setInputUpi(`${base}${suffix}`);
                }}
                className="text-[10px] font-mono font-bold px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 transition-colors"
              >
                {suffix}
              </button>
            ))}
          </div>

          <div className="pt-3 flex gap-2">
            <button
              type="button"
              onClick={() => setIsUpiModalOpen(false)}
              className="btn-ghost flex-1 py-2.5 text-xs font-bold text-slate-600 rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingUpi}
              className="btn-primary flex-1 py-2.5 text-xs font-bold rounded-xl flex items-center justify-center gap-2"
            >
              {savingUpi ? (
                <span>Saving...</span>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Save UPI ID</span>
                </>
              )}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
