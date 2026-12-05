import { ArrowLeft, ShieldCheck, FileText, RotateCcw, Lock } from 'lucide-react';
import { useApp, type View } from '../context/AppContext';
import { SupportContactCard } from './AadhaarVerifyExplainer';
import { SUPPORT_CONFIG } from '../config/support';

interface LegalPagesProps {
  activePolicy: 'privacy-policy' | 'terms-of-service' | 'refund-policy';
}

export default function LegalPages({ activePolicy }: LegalPagesProps) {
  const { setView } = useApp();

  const tabs: Array<{ id: Extract<View, 'privacy-policy' | 'terms-of-service' | 'refund-policy'>; label: string; icon: typeof ShieldCheck }> = [
    { id: 'privacy-policy', label: 'Privacy Policy', icon: Lock },
    { id: 'terms-of-service', label: 'Terms of Service', icon: FileText },
    { id: 'refund-policy', label: 'Refund & Re-work Policy', icon: RotateCcw },
  ];

  const operatorBlock = (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 text-xs text-slate-700 space-y-1">
      <p>
        <strong>Platform / Brand:</strong> {SUPPORT_CONFIG.brandName} ({SUPPORT_CONFIG.domain})
      </p>
      <p>
        <strong>Merchant / Operator:</strong> Operated by {SUPPORT_CONFIG.legalEntity} • Deoria ({SUPPORT_CONFIG.businessType})
      </p>
      <p>
        <strong>Registered Address:</strong> {SUPPORT_CONFIG.registeredAddress}
      </p>
      <p>
        <strong>Official Phone / WhatsApp:</strong> {SUPPORT_CONFIG.phoneDisplay} •{' '}
        <strong>Support Email:</strong> {SUPPORT_CONFIG.email}
      </p>
    </div>
  );

  return (
    <div className="mx-auto max-w-4xl px-3 sm:px-6 py-6 sm:py-10 w-full max-w-full overflow-x-hidden">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <button
          type="button"
          onClick={() => setView('home')}
          className="btn-ghost text-xs inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Home
        </button>
        <span className="text-[11px] font-bold text-slate-600">
          MadadMitra • Deoria, Uttar Pradesh
        </span>
      </div>

      {/* Policy Switcher Tabs */}
      <div className="flex flex-wrap gap-2 rounded-2xl bg-slate-100 p-1.5 mb-6">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activePolicy === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setView(tab.id)}
              className={`flex-1 min-w-[140px] rounded-xl px-3 py-2.5 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                isActive
                  ? 'bg-white text-brand-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Content Card */}
      <div className="card p-5 sm:p-8 border border-slate-200 space-y-6 bg-white">
        {activePolicy === 'privacy-policy' && (
          <>
            <header className="border-b border-slate-100 pb-4 space-y-3">
              <div>
                <span className="badge bg-brand-50 text-brand-700 border border-brand-200 text-[10px] font-black uppercase">
                  Privacy &amp; Data Protection
                </span>
                <h1 className="font-display text-2xl sm:text-3xl font-black text-slate-950 mt-2">
                  Privacy Policy
                </h1>
                <p className="text-xs text-slate-600 mt-1">
                  Applies to MadadMitra services in Deoria, Uttar Pradesh • Last updated December 2026
                </p>
              </div>
              {operatorBlock}
            </header>

            <section className="space-y-4 text-xs sm:text-sm text-slate-700 leading-relaxed">
              <div>
                <h2 className="font-display text-base font-extrabold text-slate-900 mb-1">
                  1. Customer Information We Collect
                </h2>
                <p>
                  When you register or place a booking on MadadMitra ({SUPPORT_CONFIG.domain}), operated by{' '}
                  <strong>{SUPPORT_CONFIG.legalEntity}</strong> ({SUPPORT_CONFIG.registeredAddress}), we collect your
                  name, mobile phone number, Deoria locality/colony, and house landmark details. This information is
                  used solely to coordinate service dispatch, process booking fees via authorized payment partners, share
                  start/end verification OTPs, send booking updates, and support 48-hour re-work requests.
                </p>
              </div>

              <div>
                <h2 className="font-display text-base font-extrabold text-slate-900 mb-1">
                  2. Masked Contact &amp; Landmark Protection
                </h2>
                <p>
                  To protect household privacy, your exact house landmark and contact phone number are withheld from
                  general helper discovery views and revealed only to the specific verified helper once they accept
                  your booking assignment.
                </p>
              </div>

              <div>
                <h2 className="font-display text-base font-extrabold text-slate-900 mb-1">
                  3. Helper KYC Document Handling
                </h2>
                <p>
                  Helpers onboarding onto MadadMitra voluntarily submit consent-based masked/offline Aadhaar KYC
                  documents, profile photos, personal UPI IDs, and Deoria local reference details. We do not perform
                  unauthorized real-time biometric or direct UIDAI API authentication. Submitted KYC images are uploaded
                  into a private storage bucket (<code className="font-mono text-xs">helper-documents</code>) with strict
                  owner and admin-only access controls (never exposed as public URLs), and are used exclusively for
                  identity verification, safety accountability, and Deoria onboarding review.
                </p>
              </div>

              <div>
                <h2 className="font-display text-base font-extrabold text-slate-900 mb-1">
                  4. Data Retention, Deletion &amp; Contact
                </h2>
                <p>
                  MadadMitra never sells or rents customer or helper personal data to third-party marketers. You may
                  request profile updates or deletion of your account and KYC records at any time by calling/WhatsApping{' '}
                  {SUPPORT_CONFIG.phoneDisplay} or emailing {SUPPORT_CONFIG.email}.
                </p>
              </div>

              <div>
                <h2 className="font-display text-base font-extrabold text-slate-900 mb-1">
                  5. Security Safeguards, Audit Logging &amp; Cookies
                </h2>
                <p>
                  All account authentication, booking dispatch updates, and private KYC file views use encrypted HTTPS
                  transport and strict database role-based access rules. When an operations coordinator views a masked
                  contact phone number or reviews helper KYC documents, the access event is recorded in{' '}
                  <code className="font-mono text-xs">admin_audit_logs</code> for accountability. Essential browser storage
                  is used strictly to remember your Deoria locality, active booking session, and language preference.
                </p>
              </div>
            </section>
          </>
        )}

        {activePolicy === 'terms-of-service' && (
          <>
            <header className="border-b border-slate-100 pb-4 space-y-3">
              <div>
                <span className="badge bg-brand-50 text-brand-700 border border-brand-200 text-[10px] font-black uppercase">
                  Platform Usage Terms
                </span>
                <h1 className="font-display text-2xl sm:text-3xl font-black text-slate-950 mt-2">
                  Terms of Service
                </h1>
                <p className="text-xs text-slate-600 mt-1">
                  Applies to Customers &amp; Service Partners of MadadMitra • Last updated December 2026
                </p>
              </div>
              {operatorBlock}
            </header>

            <section className="space-y-4 text-xs sm:text-sm text-slate-700 leading-relaxed">
              <div>
                <h2 className="font-display text-base font-extrabold text-slate-900 mb-1">
                  1. Platform Operator &amp; Scope of Service
                </h2>
                <p>
                  MadadMitra ({SUPPORT_CONFIG.domain}) is operated by <strong>{SUPPORT_CONFIG.legalEntity}</strong>{' '}
                  ({SUPPORT_CONFIG.businessType}), registered at {SUPPORT_CONFIG.registeredAddress}. We provide a
                  hyper-local coordination platform in Deoria connecting households with independent local helpers
                  (starting with House Maid &amp; Cleaning, with additional categories launching progressively). Helpers
                  are independent local service providers, not employees of {SUPPORT_CONFIG.legalEntity}.
                </p>
              </div>

              <div>
                <h2 className="font-display text-base font-extrabold text-slate-900 mb-1">
                  2. Transparent Split-Payment Model &amp; Partner Passes
                </h2>
                <p>
                  Services start from ₹119. Customers pay only the tiered MadadMitra Booking Fee
                  (₹29 to ₹199 depending on order size/package, plus optional +₹30 priority dispatch for House Maid
                  &amp; Cleaning, or ₹0 when an eligible first-booking promo such as MADADDO is applied). 100% of the
                  service charge is settled directly between the customer and helper after service completion via Cash or
                  helper UPI (0% helper commission). Registered helpers receive 5 free acceptance credits on signup
                  (1 credit = 1 accepted customer job) and may activate Weekly or Monthly Partner Passes (₹499/mo) once
                  their free signup quota concludes.
                </p>
              </div>

              <div>
                <h2 className="font-display text-base font-extrabold text-slate-900 mb-1">
                  3. Customer &amp; Helper Responsibilities
                </h2>
                <p>
                  Customers agree to provide accurate Deoria locality and landmark details, maintain a safe working
                  environment, and verify Start/End OTPs on arrival and completion. Helpers agree to uphold quoted
                  rate-card pricing, arrive punctually within Deoria service hours, and maintain respectful conduct.
                </p>
              </div>

              <div>
                <h2 className="font-display text-base font-extrabold text-slate-900 mb-1">
                  4. Account Misuse &amp; Grievance Contact
                </h2>
                <p>
                  First-booking promotional codes (such as MADADDO) are limited to one redemption per customer
                  account. Misuse, fraudulent bookings, or policy violations may result in suspension of platform
                  access. For billing or legal inquiries, contact MadadMitra Support at{' '}
                  {SUPPORT_CONFIG.email} or {SUPPORT_CONFIG.phoneDisplay}.
                </p>
              </div>

              <div>
                <h2 className="font-display text-base font-extrabold text-slate-900 mb-1">
                  5. Safety Verification &amp; Local Deoria Jurisdiction
                </h2>
                <p>
                  Every booking uses two-step Start and End OTP confirmation so both the household and helper have a verified
                  record of when work started and concluded. Spare hardware materials (if applicable) are optional add-ons
                  sourced at transparent local shop MRP. These terms are governed by applicable Indian laws with Deoria,
                  Uttar Pradesh support oversight from {SUPPORT_CONFIG.registeredAddress}.
                </p>
              </div>
            </section>
          </>
        )}

        {activePolicy === 'refund-policy' && (
          <>
            <header className="border-b border-slate-100 pb-4 space-y-3">
              <div>
                <span className="badge bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-black uppercase">
                  Clear Fee, Re-work &amp; Settlement Rules
                </span>
                <h1 className="font-display text-2xl sm:text-3xl font-black text-slate-950 mt-2">
                  Refund &amp; Re-work Policy
                </h1>
                <p className="text-xs text-slate-600 mt-1">
                  Applies to MadadMitra Booking Fees and Service Settlements • Last updated December 2026
                </p>
              </div>
              {operatorBlock}
            </header>

            <section className="space-y-4 text-xs sm:text-sm text-slate-700 leading-relaxed">
              <div>
                <h2 className="font-display text-base font-extrabold text-slate-900 mb-1">
                  1. Tiered Booking Fees (₹29–₹199)
                </h2>
                <ul className="list-disc list-inside space-y-1">
                  <li>Standard services up to ₹499: ₹29 booking fee</li>
                  <li>Standard services ₹500 to ₹1,499: ₹49 booking fee</li>
                  <li>Standard services ₹1,500+: ₹79 booking fee</li>
                  <li>Monthly Cook / Maid packages: ₹199 placement &amp; verification fee</li>
                  <li>Priority Dispatch (House Maid &amp; Cleaning only): +₹30</li>
                  <li>First-booking MADADDO promo (when eligible): ₹0 booking fee</li>
                </ul>
              </div>

              <div>
                <h2 className="font-display text-base font-extrabold text-slate-900 mb-1">
                  2. 48-Hour Re-work Coordination
                </h2>
                <p>
                  If an issue directly related to your completed booking recurs or was missed within 48 hours of
                  service completion, contact MadadMitra via <strong>My Bookings</strong>, WhatsApp ({SUPPORT_CONFIG.phoneDisplay}), or {SUPPORT_CONFIG.email}.
                  We will coordinate with your assigned helper (or arrange an alternative available Deoria helper if
                  needed) to resolve the work at no additional booking fee.
                </p>
              </div>

              <div>
                <h2 className="font-display text-base font-extrabold text-slate-900 mb-1">
                  3. Booking Fee Cancellation &amp; Refund Timeline
                </h2>
                <p>
                  If MadadMitra cannot assign an available helper in your Deoria colony, an assigned helper fails to
                  arrive, or you cancel at least 2 hours before the scheduled slot, you may request a full refund of the
                  paid ₹29–₹199 booking fee (or free rescheduling) via {SUPPORT_CONFIG.phoneDisplay} or{' '}
                  {SUPPORT_CONFIG.email} with your booking ID. Approved refunds are processed back to the original
                  payment method within 5–7 business days. Once a helper arrives at your doorstep and work begins with
                  Start OTP verification, the booking fee is non-refundable.
                </p>
              </div>

              <div>
                <h2 className="font-display text-base font-extrabold text-slate-900 mb-1">
                  4. Direct-to-Helper Post-Service Settlement &amp; Helper Pass Credits
                </h2>
                <p>
                  Because MadadMitra charges 0% commission on helper labor, the service charge (from ₹119 per task) is
                  paid directly to the helper via Cash or helper UPI after work completion. For helpers, if a customer
                  cancels an accepted booking prior to work start, the 1 acceptance credit used for that booking is
                  credited back to the helper&apos;s ledger automatically.
                </p>
              </div>

              <div>
                <h2 className="font-display text-base font-extrabold text-slate-900 mb-1">
                  5. What Is Covered vs. Excluded Under Re-work Requests
                </h2>
                <p>
                  48-hour re-work applies to checklist items included in your booked rate-card SKU (such as missed floor
                  mopping corners, kitchen slab degreasing spots, or bathroom tile scrubbing). New tasks outside the original
                  booking scope or hardware part failures caused by customer-supplied fixtures are quoted transparently as a
                  separate add-on before any extra work begins.
                </p>
              </div>
            </section>
          </>
        )}

        {/* Visible Support Block */}
        <SupportContactCard
          title="Need Help with Policies, Refunds, or Re-work?"
          subtitle="Reach the MadadMitra Deoria Customer & Partner Help Desk directly on WhatsApp, phone, or email."
        />
      </div>
    </div>
  );
}
