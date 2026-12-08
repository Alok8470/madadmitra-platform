import { useState, useEffect, useRef } from 'react';
import {
  X,
  ShieldCheck,
  QrCode,
  Smartphone,
  Copy,
  Check,
  Lock,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  MessageCircle,
} from 'lucide-react';
import { IS_PAYMENT_GATEWAY_LIVE } from '../services/pricingService';
import { getWhatsAppSupportUrl } from '../config/support';

interface BookingFeePaymentModalProps {
  open: boolean;
  onClose: () => void;
  platformFee: number;
  servicesTotal: number;
  serviceTitle: string;
  customerName?: string;
  customerPhone?: string;
  onPaymentSuccess: (paymentRef: string) => Promise<void> | void;
}

const MERCHANT_UPI_ID = 'madadmitra@upi';

export default function BookingFeePaymentModal({
  open,
  onClose,
  platformFee,
  servicesTotal,
  serviceTitle,
  onPaymentSuccess,
}: BookingFeePaymentModalProps) {
  const [activeMethod, setActiveMethod] = useState<'qr' | 'upi_intent'>('qr');
  const [customerUpiId, setCustomerUpiId] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [paymentConfirmed, setPaymentConfirmed] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (open) {
      setErrorMsg('');
      setProcessing(false);
      setCopiedUpi(false);
    }
  }, [open]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  if (!open) return null;

  const upiIntentUrl = `upi://pay?pa=${encodeURIComponent(MERCHANT_UPI_ID)}&pn=${encodeURIComponent(
    'MadadMitra'
  )}&am=${platformFee}&cu=INR&tn=${encodeURIComponent(`MadadMitra Booking Fee - ${serviceTitle}`)}`;

  const handleCopyUpi = async () => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    try {
      await navigator.clipboard.writeText(MERCHANT_UPI_ID);
    } catch {
      // Clipboard API unavailable
    }
    setCopiedUpi(true);
    copyTimerRef.current = setTimeout(() => setCopiedUpi(false), 2000);
  };

  const handleCompletePayment = async () => {
    if (!IS_PAYMENT_GATEWAY_LIVE) {
      setErrorMsg(
        'Online UPI/Razorpay gateway verification is not yet active. Please use MADADDO on your first booking or contact Deoria WhatsApp Support.'
      );
      return;
    }
    if (!paymentConfirmed) {
      setErrorMsg('Please confirm that you have completed the booking fee UPI payment to proceed.');
      return;
    }
    setErrorMsg('');
    setProcessing(true);

    try {
      const txnRef = `upi_fee_${Date.now()}`;
      await onPaymentSuccess(txnRef);
    } catch (err) {
      console.error('Online booking fee completion error:', err);
      setErrorMsg('Could not verify payment. Please try again.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/85 backdrop-blur-md animate-fade-in">
      <div className="relative w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-white border border-slate-200 shadow-elevated text-slate-900 max-h-[92dvh] flex flex-col overflow-hidden">
        <div className="flex-1 overflow-y-auto p-5 sm:p-7 pb-28">
        {/* Close button */}
        <button
          type="button"
          onClick={onClose}
          disabled={processing}
          className="absolute top-5 right-5 h-9 w-9 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 transition-colors cursor-pointer"
          aria-label="Close payment modal"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Header */}
        <div className="pr-10">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-emerald-800">
            <Lock className="h-3 w-3 text-emerald-600" />
            <span>Step 2 • Pay Suraksha &amp; Platform Fee</span>
          </span>
          <h2 className="font-display text-xl sm:text-2xl font-black text-slate-950 mt-1.5">
            Pay Online Booking Fee
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Complete your ₹{platformFee} UPI / QR payment to start Aadhaar-verified helper dispatch.
          </p>
        </div>

        {/* Amount Due Online Now (ONLY platformFee) */}
        <div className="mt-5 rounded-2xl bg-gradient-to-br from-slate-900 via-brand-950 to-slate-900 text-white p-5 shadow-lg">
          <div className="flex items-center justify-between gap-3">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-brand-200">
                Pay now (Suraksha &amp; Platform Fee)
              </span>
              <p className="font-display text-3xl sm:text-4xl font-black text-white mt-0.5">
                ₹{platformFee}
              </p>
              <p className="text-[11px] text-emerald-300 font-semibold mt-1 flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                <span>48-Hour Re-work Guarantee + Aadhaar Verified Dispatch</span>
              </p>
            </div>
            <div className="h-14 w-14 rounded-2xl bg-white/10 border border-white/15 grid place-items-center shrink-0">
              <ShieldCheck className="h-7 w-7 text-emerald-400" />
            </div>
          </div>
        </div>

        {/* Clear Reminder About Remaining Service Charge */}
        <div className="mt-4 rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-950 leading-relaxed">
          <span className="font-bold">Pay after work (Direct to Helper — 0% commission): </span>
          <strong>₹{servicesTotal}</strong> paid directly to your helper via Cash or Helper UPI after service completion.
        </div>

        {/* Payment Tabs: UPI QR vs UPI ID / Intent */}
        <div className="mt-5">
          <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-slate-100">
            <button
              type="button"
              onClick={() => setActiveMethod('qr')}
              className={`py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeMethod === 'qr'
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <QrCode className="h-4 w-4 text-brand-600" />
              <span>UPI QR / Scan &amp; Pay</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveMethod('upi_intent')}
              className={`py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeMethod === 'upi_intent'
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Smartphone className="h-4 w-4 text-emerald-600" />
              <span>UPI App Intent</span>
            </button>
          </div>

          {activeMethod === 'qr' ? (
            <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-center space-y-3">
              {/* Crisp Inline SVG QR Illustration */}
              <div className="mx-auto w-36 h-36 bg-white rounded-2xl border border-slate-200 p-3 shadow-xs flex items-center justify-center">
                <svg viewBox="0 0 100 100" className="w-full h-full text-slate-900" aria-label="MadadMitra UPI QR Code">
                  <rect x="4" y="4" width="26" height="26" rx="4" fill="none" stroke="currentColor" strokeWidth="6" />
                  <rect x="12" y="12" width="10" height="10" rx="1" fill="currentColor" />
                  <rect x="70" y="4" width="26" height="26" rx="4" fill="none" stroke="currentColor" strokeWidth="6" />
                  <rect x="78" y="12" width="10" height="10" rx="1" fill="currentColor" />
                  <rect x="4" y="70" width="26" height="26" rx="4" fill="none" stroke="currentColor" strokeWidth="6" />
                  <rect x="12" y="78" width="10" height="10" rx="1" fill="currentColor" />
                  <rect x="38" y="8" width="8" height="8" fill="currentColor" />
                  <rect x="52" y="8" width="8" height="8" fill="currentColor" />
                  <rect x="42" y="22" width="12" height="8" fill="currentColor" />
                  <rect x="8" y="38" width="12" height="8" fill="currentColor" />
                  <rect x="26" y="40" width="10" height="12" fill="currentColor" />
                  <rect x="42" y="38" width="16" height="16" rx="3" fill="#2563eb" />
                  <rect x="64" y="40" width="10" height="10" fill="currentColor" />
                  <rect x="80" y="38" width="14" height="8" fill="currentColor" />
                  <rect x="8" y="54" width="10" height="8" fill="currentColor" />
                  <rect x="38" y="60" width="10" height="12" fill="currentColor" />
                  <rect x="56" y="58" width="14" height="8" fill="currentColor" />
                  <rect x="76" y="56" width="18" height="10" fill="currentColor" />
                  <rect x="40" y="78" width="14" height="14" fill="currentColor" />
                  <rect x="62" y="74" width="10" height="10" fill="currentColor" />
                  <rect x="80" y="72" width="14" height="14" fill="currentColor" />
                  <rect x="64" y="88" width="22" height="8" fill="currentColor" />
                </svg>
              </div>
              <div>
                <p className="text-xs font-bold text-slate-800">
                  Scan with PhonePe, Google Pay, Paytm, or BHIM to pay <strong>₹{platformFee}</strong>
                </p>
                <div className="mt-2 inline-flex items-center gap-2 rounded-xl bg-white border border-slate-200 px-3 py-1.5 text-xs">
                  <span className="font-mono font-bold text-slate-800">{MERCHANT_UPI_ID}</span>
                  <button
                    type="button"
                    onClick={handleCopyUpi}
                    className="text-brand-600 hover:text-brand-800 font-bold flex items-center gap-1 cursor-pointer"
                  >
                    {copiedUpi ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        <span className="text-emerald-700">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <a
                href={upiIntentUrl}
                className="btn bg-emerald-600 hover:bg-emerald-500 text-white w-full py-3 px-4 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm active:scale-95 transition-transform"
              >
                <Smartphone className="h-4 w-4" />
                <span>Open UPI App to Pay ₹{platformFee}</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>

              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">
                  Your UPI ID (Optional Reference)
                </label>
                <input
                  type="text"
                  value={customerUpiId}
                  onChange={(e) => setCustomerUpiId(e.target.value)}
                  placeholder="yourname@okaxis / 98xxxxxxxx@paytm"
                  className="input text-xs bg-white"
                />
              </div>
            </div>
          )}
        </div>

        {!IS_PAYMENT_GATEWAY_LIVE && (
          <div className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-1.5">
            <p className="font-extrabold flex items-center gap-1.5">
              <AlertCircle className="h-4 w-4 text-amber-700 shrink-0" />
              <span>Online Payment Gateway Activation in Progress</span>
            </p>
            <p className="text-[11px] text-amber-900 leading-relaxed">
              Online payment gateway activation for ₹{platformFee} booking fees is currently in progress. Apply <strong>MADADDO</strong> on your first eligible booking for ₹0 confirmation, or contact Deoria WhatsApp Support (+91 7905418332) to coordinate booking confirmation.
            </p>
          </div>
        )}

        {/* Clean UPI Confirmation Checkbox (Only shown when gateway is live) */}
        {IS_PAYMENT_GATEWAY_LIVE && (
          <label className="mt-4 flex items-start gap-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={paymentConfirmed}
              onChange={(e) => {
                setPaymentConfirmed(e.target.checked);
                if (errorMsg) setErrorMsg('');
              }}
              className="mt-0.5 rounded text-emerald-600 focus:ring-emerald-500 h-4 w-4 shrink-0"
            />
            <span className="text-xs text-slate-700 leading-snug">
              I have completed the <strong>₹{platformFee}</strong> Direct UPI / QR payment for the Suraksha &amp; Platform Fee.
            </span>
          </label>
        )}

        {errorMsg && (
          <div className="mt-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold">
            {errorMsg}
          </div>
        )}
        </div>

        {/* Pinned Bottom Action Bar (Outside scroll body so it never covers UPI ID / Copy button) */}
        <div className="z-10 px-5 sm:px-7 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] bg-white/95 backdrop-blur-md border-t border-slate-200 space-y-2 shrink-0">
          {IS_PAYMENT_GATEWAY_LIVE ? (
            <button
              type="button"
              onClick={handleCompletePayment}
              disabled={processing}
              className="btn bg-emerald-600 hover:bg-emerald-500 text-white w-full py-3.5 px-5 text-sm font-black rounded-xl shadow-lg flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-transform"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                {processing
                  ? 'Confirming Payment & Dispatching...'
                  : `Complete Online Booking Fee Payment (₹${platformFee})`}
              </span>
            </button>
          ) : (
            <a
              href={getWhatsAppSupportUrl(
                `Namaste MadadMitra Deoria Support, I want to confirm a ${serviceTitle} booking (Booking fee ₹${platformFee}, Service charge ₹${servicesTotal}).`
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="btn bg-emerald-600 hover:bg-emerald-500 text-white w-full py-3.5 px-5 text-xs sm:text-sm font-black rounded-xl shadow-lg flex items-center justify-center gap-2"
            >
              <MessageCircle className="h-4 w-4 shrink-0" />
              <span>Confirm via Deoria WhatsApp Support</span>
            </a>
          )}

          <button
            type="button"
            onClick={onClose}
            disabled={processing}
            className="btn-ghost w-full py-2 text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            Back to Checkout &amp; Bill Breakup
          </button>
        </div>
      </div>
    </div>
  );
}
