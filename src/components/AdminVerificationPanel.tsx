import { useEffect, useState, useCallback, useRef } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Eye,
  Loader2,
  RefreshCw,
  AlertTriangle,
  Clock,
  BadgeCheck,
  ExternalLink,
  X,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { useApp } from '../context/AppContext';
import type { HelperVerification, VerificationStatus } from '../types';

// ---------------------------------------------------------------------------
// Mock data shown when Supabase is not configured
// ---------------------------------------------------------------------------
const MOCK_DATA: HelperVerification[] = [
  {
    id: 'mock-1',
    helper_id: 'uuid-aaa',
    aadhaar_last4: '5678',
    aadhaar_front_path: null,
    aadhaar_back_path: null,
    selfie_path: null,
    verification_status: 'pending',
    rejection_reason: null,
    submitted_at: new Date(Date.now() - 3600_000).toISOString(),
    verified_at: null,
    helper_name: 'Ramesh Kumar',
    helper_phone: '+91 98765 43210',
  },
  {
    id: 'mock-2',
    helper_id: 'uuid-bbb',
    aadhaar_last4: '1234',
    aadhaar_front_path: null,
    aadhaar_back_path: null,
    selfie_path: null,
    verification_status: 'verified',
    rejection_reason: null,
    submitted_at: new Date(Date.now() - 86400_000).toISOString(),
    verified_at: new Date(Date.now() - 43200_000).toISOString(),
    helper_name: 'Sunita Devi',
    helper_phone: '+91 91234 56789',
  },
  {
    id: 'mock-3',
    helper_id: 'uuid-ccc',
    aadhaar_last4: '9999',
    aadhaar_front_path: null,
    aadhaar_back_path: null,
    selfie_path: null,
    verification_status: 'rejected',
    rejection_reason: 'Document image was blurry and unreadable.',
    submitted_at: new Date(Date.now() - 172800_000).toISOString(),
    verified_at: null,
    helper_name: 'Ajay Singh',
    helper_phone: '+91 70000 11223',
  },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const KYC_RETENTION_POLICY_NOTE =
  'Documents retained strictly for verification and purged/archived per retention policy';

const REJECTION_REASON_PRESETS = [
  'Document image was blurry or unreadable',
  'Aadhaar last-4 digits or name mismatch',
  'Live selfie does not match ID photo',
  'Incomplete front/back Aadhaar upload',
];

function maskAadhaarLast4(raw?: string | null): string {
  const digits = (raw || '').replace(/\D/g, '');
  const last4 = digits.length >= 4 ? digits.slice(-4) : '••••';
  return `XXXX-XXXX-${last4}`;
}

async function writeKycAuditLog(params: {
  adminId?: string | null;
  adminEmail?: string | null;
  action: 'kyc_doc_viewed' | 'kyc_approved' | 'kyc_rejected';
  previousValue?: string | null;
  newValue?: string | null;
  details?: Record<string, unknown>;
}) {
  if (!isSupabaseConfigured || !supabase) return;
  try {
    const { error } = await supabase.from('admin_audit_logs').insert([
      {
        admin_id: params.adminId || null,
        admin_email: params.adminEmail || null,
        action: params.action,
        previous_value: params.previousValue || null,
        new_value: params.newValue || null,
        details: params.details || {},
      },
    ]);
    if (error) {
      console.warn('admin_audit_logs KYC log warning:', error.message);
    }
  } catch (err) {
    console.warn('admin_audit_logs KYC log fallback:', err);
  }
}

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

type TabKey = 'all' | VerificationStatus;

interface Tab {
  key: TabKey;
  label: string;
}

const TABS: Tab[] = [
  { key: 'all', label: 'All Helpers' },
  { key: 'pending', label: 'Pending Review' },
  { key: 'unsubmitted', label: 'Unsubmitted KYC' },
  { key: 'verified', label: 'Verified' },
  { key: 'rejected', label: 'Rejected' },
];

function statusBadge(status: VerificationStatus) {
  switch (status) {
    case 'pending':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700">
          <Clock size={12} /> Pending
        </span>
      );
    case 'verified':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">
          <BadgeCheck size={12} /> Verified
        </span>
      );
    case 'rejected':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">
          <XCircle size={12} /> Rejected
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">
          Unsubmitted
        </span>
      );
  }
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

interface ViewButtonProps {
  label: string;
  docType: 'aadhaar_front' | 'aadhaar_back' | 'selfie';
  helperId: string;
  helperName?: string;
  path: string | null;
  onPreview?: (url: string) => void;
}

function ViewDocButton({ label, docType, helperId, helperName, path, onPreview }: ViewButtonProps) {
  const { currentUser } = useApp();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleView() {
    if (!path || !isSupabaseConfigured || !supabase) return;
    setLoading(true);
    setError(null);
    try {
      const { data, error: signedErr } = await supabase.storage
        .from('helper-documents')
        .createSignedUrl(path, 300);
      if (signedErr || !data?.signedUrl) {
        setError(signedErr?.message ?? 'Could not generate signed URL');
        return;
      }

      // Audit log every time an admin views a private KYC document
      await writeKycAuditLog({
        adminId: currentUser?.id,
        adminEmail: currentUser?.email,
        action: 'kyc_doc_viewed',
        newValue: docType,
        details: {
          helper_id: helperId,
          helper_name: helperName || 'Helper',
          document: label,
          signed_url_ttl_seconds: 300,
        },
      });

      if (onPreview) {
        onPreview(data.signedUrl);
      } else {
        window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  }

  if (!path) {
    return (
      <button
        disabled
        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-400 cursor-not-allowed"
      >
        <Eye size={12} /> {label}
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-0.5">
      <button
        onClick={handleView}
        disabled={loading}
        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-brand-600 transition-colors disabled:opacity-60 cursor-pointer shadow-sm"
      >
        {loading ? <Loader2 size={12} className="animate-spin text-brand-600" /> : <Eye size={12} />}
        {label}
      </button>
      {error && <p className="text-[10px] text-red-500 font-medium">{error}</p>}
    </div>
  );
}

interface RejectFormProps {
  onConfirm: (reason: string) => Promise<void>;
  onCancel: () => void;
  submitting: boolean;
}

function RejectForm({ onConfirm, onCancel, submitting }: RejectFormProps) {
  const [reason, setReason] = useState('');
  const tooShort = reason.trim().length > 0 && reason.trim().length < 10;

  return (
    <div className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 space-y-2.5">
      <p className="text-xs font-bold text-red-800">
        Rejection reason (required, min 10 chars)
      </p>
      <div className="flex flex-wrap gap-1.5">
        {REJECTION_REASON_PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => setReason(preset)}
            className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
              reason === preset
                ? 'border-red-500 bg-red-600 text-white'
                : 'border-red-200 bg-white text-red-800 hover:bg-red-100'
            }`}
          >
            {preset}
          </button>
        ))}
      </div>
      <textarea
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        rows={2}
        placeholder="Select a quick preset above or write a detailed rejection note..."
        className="w-full rounded-lg border border-red-300 bg-white px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-400 resize-none"
      />
      {tooShort && <p className="text-xs text-red-600 font-medium">Please enter at least 10 characters.</p>}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => onConfirm(reason.trim())}
          disabled={reason.trim().length < 10 || submitting}
          className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 transition-colors cursor-pointer"
        >
          {submitting ? <Loader2 size={12} className="animate-spin" /> : <XCircle size={12} />}
          Confirm Reject
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="text-xs text-slate-500 hover:text-slate-700 underline underline-offset-2 cursor-pointer"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

interface VerificationCardProps {
  record: HelperVerification;
  onRefresh: () => void;
  onMockUpdate?: (id: string, status: VerificationStatus, reason?: string) => void;
  onPreview?: (title: string, url: string) => void;
}

function VerificationCard({ record, onRefresh, onMockUpdate, onPreview }: VerificationCardProps) {
  const { setWorkerVerified, currentUser } = useApp();
  const [approving, setApproving] = useState(false);
  const [approveError, setApproveError] = useState<string | null>(null);
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [cleanUpStorageOnApprove, setCleanUpStorageOnApprove] = useState(false);
  const [checklist, setChecklist] = useState({
    maskedIdChecked: false,
    photoMatchChecked: false,
    deoriaConfirmed: false,
  });

  const hasFrontDoc = Boolean(record.aadhaar_front_path && String(record.aadhaar_front_path).trim());
  const hasBackDoc = Boolean(record.aadhaar_back_path && String(record.aadhaar_back_path).trim());
  const hasSelfieDoc = Boolean(record.selfie_path && String(record.selfie_path).trim());
  const hasAllRequiredDocs = hasFrontDoc && hasBackDoc && hasSelfieDoc;
  const missingDocLabels = [
    !hasFrontDoc ? 'Front Aadhaar' : null,
    !hasBackDoc ? 'Back Aadhaar' : null,
    !hasSelfieDoc ? 'Live Selfie' : null,
  ].filter(Boolean) as string[];
  const isUnsubmittedOrMissingDocs =
    record.verification_status === 'unsubmitted' || !hasAllRequiredDocs;
  const allChecklistChecked =
    checklist.maskedIdChecked && checklist.photoMatchChecked && checklist.deoriaConfirmed;

  const reviewerActor = currentUser?.email || currentUser?.id || 'admin';

  async function handleApprove() {
    if (!hasAllRequiredDocs) {
      setApproveError(
        `Cannot approve: missing required document(s): ${missingDocLabels.join(', ')}.`
      );
      return;
    }
    if (!allChecklistChecked) {
      setApproveError('Complete all 3 verification checklist items before approving.');
      return;
    }

    setApproving(true);
    setApproveError(null);
    const nowIso = new Date().toISOString();
    try {
      if (isSupabaseConfigured && supabase) {
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(record.id || '');
        const updatePayload: Record<string, unknown> = {
          verification_status: 'verified',
          is_verified: true,
          verified_at: nowIso,
          rejection_reason: null,
          kyc_rejection_reason: null,
          kyc_reviewed_by: reviewerActor,
          kyc_reviewed_at: nowIso,
          updated_at: nowIso,
        };

        // Optionally delete raw ID images from storage to save space & protect privacy
        if (cleanUpStorageOnApprove) {
          const filesToDelete = [
            record.aadhaar_front_path,
            record.aadhaar_back_path,
            record.selfie_path,
          ].filter(Boolean) as string[];

          if (filesToDelete.length > 0) {
            try {
              const { error: remErr } = await supabase.storage.from('helper-documents').remove(filesToDelete);
              if (!remErr) {
                updatePayload.aadhaar_front_path = null;
                updatePayload.aadhaar_back_path = null;
                updatePayload.selfie_path = null;
              }
            } catch (delErr) {
              console.warn('Storage cleanup note:', delErr);
            }
          }
        }

        if (isUuid) {
          const { error } = await supabase.from('helpers').update(updatePayload).eq('id', record.id);
          if (error) { setApproveError(error.message); return; }
        } else if (record.helper_phone) {
          const { error } = await supabase.from('helpers').update(updatePayload).eq('phone', record.helper_phone);
          if (error) { setApproveError(error.message); return; }
        }

        // Also update helper_verifications if record exists
        try {
          await supabase
            .from('helper_verifications')
            .update({
              verification_status: 'verified',
              verified_at: nowIso,
              rejection_reason: null,
            })
            .eq('id', record.id as string);
        } catch (legErr) {
          console.debug('Legacy helper_verifications approve sync skipped:', legErr);
        }

        await writeKycAuditLog({
          adminId: currentUser?.id,
          adminEmail: currentUser?.email,
          action: 'kyc_approved',
          previousValue: record.verification_status,
          newValue: 'verified',
          details: {
            helper_id: record.helper_id,
            helper_name: record.helper_name || 'Helper',
            aadhaar_masked: maskAadhaarLast4(record.aadhaar_last4),
            purged_raw_docs: cleanUpStorageOnApprove,
            checklist_verified: {
              masked_id_checked: checklist.maskedIdChecked,
              photo_match_checked: checklist.photoMatchChecked,
              deoria_onboarding_confirmed: checklist.deoriaConfirmed,
            },
            reviewed_by: reviewerActor,
            reviewed_at: nowIso,
          },
        });
      }
      // Reflect verified status on the helper's public profile immediately
      setWorkerVerified(record.helper_id || record.id || record.helper_phone || record.helper_name || '', true, 'verified');
      onMockUpdate?.(record.id as string, 'verified');
      onRefresh();
    } catch (e: unknown) {
      setApproveError(e instanceof Error ? e.message : 'Unknown error');
    } finally {
      setApproving(false);
    }
  }

  async function handleReject(reason: string) {
    if (!reason || reason.trim().length < 10) {
      setRejectError('A rejection reason of at least 10 characters is required.');
      return;
    }
    const cleanReason = reason.trim();
    const nowIso = new Date().toISOString();
    setRejecting(true);
    setRejectError(null);
    try {
      if (isSupabaseConfigured && supabase) {
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(record.id || '');
        const updatePayload = {
          verification_status: 'rejected',
          is_verified: false,
          rejection_reason: cleanReason,
          kyc_rejection_reason: cleanReason,
          kyc_reviewed_by: reviewerActor,
          kyc_reviewed_at: nowIso,
          updated_at: nowIso,
        };

        if (isUuid) {
          const { error } = await supabase.from('helpers').update(updatePayload).eq('id', record.id);
          if (error) { setRejectError(error.message); return; }
        } else if (record.helper_phone) {
          const { error } = await supabase.from('helpers').update(updatePayload).eq('phone', record.helper_phone);
          if (error) { setRejectError(error.message); return; }
        }

        // Also update helper_verifications if record exists
        try {
          await supabase
            .from('helper_verifications')
            .update({
              verification_status: 'rejected',
              rejection_reason: cleanReason,
            })
            .eq('id', record.id as string);
        } catch (legErr) {
          console.debug('Legacy helper_verifications reject sync skipped:', legErr);
        }

        await writeKycAuditLog({
          adminId: currentUser?.id,
          adminEmail: currentUser?.email,
          action: 'kyc_rejected',
          previousValue: record.verification_status,
          newValue: 'rejected',
          details: {
            helper_id: record.helper_id,
            helper_name: record.helper_name || 'Helper',
            aadhaar_masked: maskAadhaarLast4(record.aadhaar_last4),
            reason: cleanReason,
            reviewed_by: reviewerActor,
            reviewed_at: nowIso,
          },
        });
      }
      // Reflect rejected status on the helper's public profile
      setWorkerVerified(record.helper_id || record.id || record.helper_phone || record.helper_name || '', false, 'rejected', cleanReason);
      onMockUpdate?.(record.id as string, 'rejected', cleanReason);
      setShowRejectForm(false);
      onRefresh();
    } catch (e: unknown) {
      setRejectError(e instanceof Error ? e.message : 'Unknown error');
    } finally {
      setRejecting(false);
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col gap-3">
      {/* Header row */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold text-slate-800 text-sm">
            {record.helper_name ?? 'Unknown Helper'}
          </p>
          <p className="text-xs text-slate-500">{record.helper_phone ?? '—'}</p>
        </div>
        {statusBadge(record.verification_status)}
      </div>

      {/* Meta */}
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-slate-600">
        <div>
          <span className="text-slate-400">Masked Aadhaar</span>
          <p className="font-mono font-semibold tracking-wider text-slate-800">
            {maskAadhaarLast4(record.aadhaar_last4)}
          </p>
        </div>
        {record.verification_status !== 'unsubmitted' && hasAllRequiredDocs && record.submitted_at ? (
          <div>
            <span className="text-slate-400">Submitted</span>
            <p>{formatDate(record.submitted_at)}</p>
          </div>
        ) : record.verification_status !== 'verified' ? (
          <div>
            <span className="text-slate-400">Submission Status</span>
            <p className="font-medium text-slate-500">
              {record.verification_status === 'unsubmitted'
                ? 'Not submitted yet'
                : `Incomplete (${missingDocLabels.join(', ')} missing)`}
            </p>
          </div>
        ) : null}
        {record.kyc_reviewed_at && record.verification_status !== 'unsubmitted' && (
          <div className="col-span-2">
            <span className="text-slate-400">Last Reviewed</span>
            <p className="text-slate-700">
              {formatDate(record.kyc_reviewed_at)}
              {record.kyc_reviewed_by ? ` by ${record.kyc_reviewed_by}` : ''}
            </p>
          </div>
        )}
        {record.verification_status === 'verified' && record.verified_at && (
          <div className="col-span-2">
            <span className="text-slate-400">Verified at</span>
            <p>{formatDate(record.verified_at)}</p>
          </div>
        )}
        {record.verification_status === 'rejected' && (record.kyc_rejection_reason || record.rejection_reason) && (
          <div className="col-span-2">
            <span className="text-slate-400">Rejection reason</span>
            <p className="text-red-600">{record.kyc_rejection_reason || record.rejection_reason}</p>
          </div>
        )}
      </div>

      {/* Document view buttons */}
      <div className="flex flex-wrap gap-2">
        <ViewDocButton
          label="View Front"
          docType="aadhaar_front"
          helperId={record.helper_id}
          helperName={record.helper_name}
          path={record.aadhaar_front_path}
          onPreview={(url) => onPreview?.(`${record.helper_name ?? 'Helper'} — Aadhaar Front`, url)}
        />
        <ViewDocButton
          label="View Back"
          docType="aadhaar_back"
          helperId={record.helper_id}
          helperName={record.helper_name}
          path={record.aadhaar_back_path}
          onPreview={(url) => onPreview?.(`${record.helper_name ?? 'Helper'} — Aadhaar Back`, url)}
        />
        <ViewDocButton
          label="View Selfie"
          docType="selfie"
          helperId={record.helper_id}
          helperName={record.helper_name}
          path={record.selfie_path}
          onPreview={(url) => onPreview?.(`${record.helper_name ?? 'Helper'} — Live Selfie`, url)}
        />
      </div>

      {/* Admin actions — gated strictly by document completeness and checklist */}
      {record.verification_status !== 'verified' ? (
        isUnsubmittedOrMissingDocs ? (
          <div className="border-t border-slate-100 pt-3">
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2.5 text-xs text-amber-900 space-y-1">
              <div className="flex items-center gap-1.5 font-bold">
                <AlertTriangle size={13} className="text-amber-700 shrink-0" />
                <span>
                  {record.verification_status === 'unsubmitted'
                    ? 'Awaiting Helper KYC Submission'
                    : 'Cannot Approve — Required Documents Missing'}
                </span>
              </div>
              <p className="text-[11px] text-amber-800/90 leading-relaxed">
                Missing: <strong>{missingDocLabels.join(', ')}</strong>. Front Aadhaar, Back Aadhaar, and Live Selfie must all be uploaded before verification actions are enabled.
              </p>
            </div>
          </div>
        ) : (
          <div className="border-t border-slate-100 pt-3 space-y-3">
            {/* Mandatory Pre-Approval Verification Checklist */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-3 space-y-2">
              <p className="text-[11px] font-extrabold uppercase tracking-wide text-slate-700">
                Verification Checklist (Required to Approve)
              </p>
              <label className="flex items-start gap-2 text-[11px] text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={checklist.maskedIdChecked}
                  onChange={(e) =>
                    setChecklist((prev) => ({ ...prev, maskedIdChecked: e.target.checked }))
                  }
                  className="mt-0.5 rounded text-brand-600 focus:ring-brand-500 h-3.5 w-3.5"
                />
                <span>
                  Masked Aadhaar (<code className="font-mono">{maskAadhaarLast4(record.aadhaar_last4)}</code>) &amp; helper name verified on Front/Back ID
                </span>
              </label>
              <label className="flex items-start gap-2 text-[11px] text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={checklist.photoMatchChecked}
                  onChange={(e) =>
                    setChecklist((prev) => ({ ...prev, photoMatchChecked: e.target.checked }))
                  }
                  className="mt-0.5 rounded text-brand-600 focus:ring-brand-500 h-3.5 w-3.5"
                />
                <span>Live selfie clearly matches Aadhaar photo &amp; identity details</span>
              </label>
              <label className="flex items-start gap-2 text-[11px] text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={checklist.deoriaConfirmed}
                  onChange={(e) =>
                    setChecklist((prev) => ({ ...prev, deoriaConfirmed: e.target.checked }))
                  }
                  className="mt-0.5 rounded text-brand-600 focus:ring-brand-500 h-3.5 w-3.5"
                />
                <span>Deoria service locality &amp; partner onboarding details confirmed</span>
              </label>
            </div>

            <label className="flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={cleanUpStorageOnApprove}
                onChange={(e) => setCleanUpStorageOnApprove(e.target.checked)}
                className="rounded text-brand-600 focus:ring-brand-500 h-3.5 w-3.5"
              />
              <span>Delete raw ID images from storage on approve (saves storage space &amp; protects privacy)</span>
            </label>

            {!showRejectForm && (
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  onClick={handleApprove}
                  disabled={!hasAllRequiredDocs || !allChecklistChecked || approving}
                  title={
                    !allChecklistChecked
                      ? 'Complete all 3 checklist items above to enable Approve'
                      : undefined
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-green-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer shadow-sm"
                >
                  {approving
                    ? <Loader2 size={12} className="animate-spin" />
                    : <CheckCircle2 size={12} />}
                  ✓ Approve
                </button>
                <button
                  onClick={() => setShowRejectForm(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                >
                  <XCircle size={12} /> ✗ Reject
                </button>
              </div>
            )}
            {approveError && <p className="text-xs text-red-500">{approveError}</p>}
            {showRejectForm && (
              <RejectForm
                onConfirm={handleReject}
                onCancel={() => { setShowRejectForm(false); setRejectError(null); }}
                submitting={rejecting}
              />
            )}
            {rejectError && <p className="text-xs text-red-500">{rejectError}</p>}
          </div>
        )
      ) : (
        <div className="border-t border-slate-100 pt-3 flex items-center justify-between">
          <span className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
            <CheckCircle2 size={13} /> Active & Verified in Catalog
          </span>
          {!showRejectForm && (
            <button
              onClick={() => setShowRejectForm(true)}
              className="text-[11px] font-semibold text-red-600 hover:text-red-700 underline cursor-pointer"
            >
              Revoke / Reject Verification
            </button>
          )}
          {showRejectForm && (
            <div className="w-full mt-2">
              <RejectForm
                onConfirm={handleReject}
                onCancel={() => { setShowRejectForm(false); setRejectError(null); }}
                submitting={rejecting}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main panel
// ---------------------------------------------------------------------------

export default function AdminVerificationPanel({
  onPendingCountChange,
}: {
  onPendingCountChange?: (pendingCount: number) => void;
} = {}) {
  const [records, setRecords] = useState<HelperVerification[]>([]);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('all');
  const [previewModal, setPreviewModal] = useState<{ title: string; url: string } | null>(null);

  const mountedRef = useRef(true);
  const fetchSeqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    onPendingCountChange?.(records.filter((r) => r.verification_status === 'pending').length);
  }, [records, onPendingCountChange]);

  const fetchRecords = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) {
      setRecords(MOCK_DATA);
      return;
    }
    const seq = ++fetchSeqRef.current;
    setLoading(true);
    setFetchError(null);
    try {
      // 1. Primary: fetch all helpers directly from public.helpers table
      const { data, error } = await supabase
        .from('helpers')
        .select('*')
        .order('created_at', { ascending: false });

      if (!mountedRef.current || fetchSeqRef.current !== seq) return;

      if (error) {
        console.warn('Failed to fetch from helpers table:', error.message);
        setFetchError(error.message);
        return;
      }

      if (Array.isArray(data)) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const mappedRecords: HelperVerification[] = data.map((row: Record<string, any>) => {
          const verStatus: VerificationStatus = (row.verification_status as VerificationStatus) || 'unsubmitted';
          const hasDocs = Boolean(row.aadhaar_front_path && row.aadhaar_back_path && row.selfie_path);
          return {
            id: row.id,
            helper_id: row.id,
            helper_name: row.full_name || row.name || 'Service Partner',
            helper_phone: row.phone || '',
            aadhaar_last4: row.aadhaar_last4 || '••••',
            aadhaar_front_path: row.aadhaar_front_path || null,
            aadhaar_back_path: row.aadhaar_back_path || null,
            selfie_path: row.selfie_path || null,
            verification_status: verStatus,
            rejection_reason: row.kyc_rejection_reason || row.rejection_reason || null,
            kyc_rejection_reason: row.kyc_rejection_reason || row.rejection_reason || null,
            kyc_reviewed_by: row.kyc_reviewed_by || null,
            kyc_reviewed_at: verStatus === 'unsubmitted' ? null : (row.kyc_reviewed_at || null),
            submitted_at:
              verStatus === 'unsubmitted' || !hasDocs
                ? null
                : (row.submitted_at || row.updated_at || row.created_at || null),
            verified_at: verStatus === 'verified' ? (row.verified_at || null) : null,
          };
        });
        setRecords(mappedRecords);
      }
    } catch (e: unknown) {
      if (mountedRef.current && fetchSeqRef.current === seq) {
        setFetchError(e instanceof Error ? e.message : 'Failed to fetch records');
      }
    } finally {
      if (mountedRef.current && fetchSeqRef.current === seq) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    fetchRecords();

    // Subscribe to Supabase Realtime changes on public.helpers
    if (isSupabaseConfigured && supabase) {
      const channel = supabase
        .channel('admin_kyc_helpers_realtime')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'helpers' },
          () => {
            fetchRecords();
          }
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    }
  }, [fetchRecords]);

  const handleMockUpdate = (id: string, newStatus: VerificationStatus, reason?: string) => {
    if (!isSupabaseConfigured) {
      setRecords((prev) =>
        prev.map((r) =>
          r.id === id
            ? {
                ...r,
                verification_status: newStatus,
                verified_at: newStatus === 'verified' ? new Date().toISOString() : r.verified_at,
                rejection_reason: reason || null,
              }
            : r
        )
      );
    }
  };

  const countFor = (tab: TabKey) =>
    tab === 'all' ? records.length : records.filter((r) => r.verification_status === tab).length;

  const filtered =
    activeTab === 'all'
      ? records
      : records.filter((r) => r.verification_status === activeTab);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShieldCheck className="text-brand-600" size={22} />
          <h2 className="text-lg font-bold text-slate-800">Aadhaar Verification Review</h2>
        </div>
        <button
          onClick={fetchRecords}
          disabled={loading}
          title="Refresh"
          className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 disabled:opacity-50 transition-colors"
        >
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {/* Supabase not configured notice */}
      {!isSupabaseConfigured && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 flex items-start gap-3">
          <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-600" />
          <p className="text-sm text-amber-800">
            <span className="font-semibold">Supabase not configured.</span> Add{' '}
            <code className="rounded bg-amber-100 px-1 font-mono text-xs">VITE_SUPABASE_URL</code>{' '}
            and{' '}
            <code className="rounded bg-amber-100 px-1 font-mono text-xs">VITE_SUPABASE_ANON_KEY</code>{' '}
            to your <code className="rounded bg-amber-100 px-1 font-mono text-xs">.env</code> file.
            Showing mock data below.
          </p>
        </div>
      )}

      {/* Fetch error */}
      {fetchError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 flex items-center gap-2 text-sm text-red-700">
          <AlertTriangle size={16} /> {fetchError}
        </div>
      )}

      {/* Retention & Privacy Policy Notice */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 flex items-center justify-between gap-2 text-xs text-slate-600">
        <span>
          <strong className="text-slate-800">Privacy &amp; Retention:</strong> {KYC_RETENTION_POLICY_NOTE}. Every document preview and review decision is logged to <code className="font-mono text-[11px]">admin_audit_logs</code>.
        </span>
      </div>

      {/* Tab filter bar */}
      <div className="flex flex-nowrap gap-0 border-b border-slate-200 overflow-x-auto whitespace-nowrap">
        {TABS.map((tab) => {
          const count = countFor(tab.key);
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'border-b-2 border-brand-600 text-brand-600'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              {tab.label}
              <span
                className={`rounded-full px-1.5 py-0.5 text-xs font-semibold ${
                  isActive
                    ? 'bg-brand-100 text-brand-700'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Loading skeleton */}
      {loading && (
        <div className="flex justify-center py-10 text-slate-400">
          <Loader2 size={28} className="animate-spin" />
        </div>
      )}

      {/* Card grid */}
      {!loading && filtered.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((record) => (
            <VerificationCard
              key={record.id ?? record.helper_id}
              record={record}
              onRefresh={fetchRecords}
              onMockUpdate={handleMockUpdate}
              onPreview={(title, url) => setPreviewModal({ title, url })}
            />
          ))}
        </div>
      )}

      {/* Empty state */}
      {!loading && filtered.length === 0 && !fetchError && (
        <div className="flex flex-col items-center justify-center py-16 text-center text-slate-400 space-y-3">
          <ShieldCheck size={40} className="opacity-30" />
          <p className="text-sm font-medium">
            {activeTab === 'pending'
              ? 'No pending verifications — all clear!'
              : `No ${activeTab === 'all' ? '' : activeTab + ' '}records found.`}
          </p>
        </div>
      )}

      {/* Lightbox Document Preview Modal */}
      {previewModal && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-fade-in">
          <div className="relative max-w-2xl w-full bg-white rounded-2xl overflow-hidden shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between p-3.5 border-b border-slate-100 bg-slate-50">
              <div className="flex items-center gap-2">
                <Eye className="h-4 w-4 text-brand-600" />
                <h3 className="font-bold text-slate-900 text-sm">{previewModal.title}</h3>
              </div>
              <div className="flex items-center gap-1.5">
                <a
                  href={previewModal.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-200 transition-colors"
                  title="Open full size in new tab"
                >
                  <ExternalLink size={16} />
                </a>
                <button
                  onClick={() => setPreviewModal(null)}
                  className="p-1.5 text-slate-500 hover:text-slate-800 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer"
                  title="Close preview"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            <div className="p-4 flex items-center justify-center bg-slate-950/5 min-h-[300px] max-h-[72vh] overflow-auto">
              <img
                src={previewModal.url}
                alt={previewModal.title}
                className="max-h-[66vh] w-auto object-contain rounded-lg shadow-sm"
              />
            </div>
            <div className="p-3 border-t border-slate-100 bg-slate-50 flex flex-wrap justify-between items-center gap-2 text-xs text-slate-500">
              <span>Private bucket signed URL (300s expiry) • {KYC_RETENTION_POLICY_NOTE}</span>
              <button
                onClick={() => setPreviewModal(null)}
                className="btn py-1 px-3 text-xs font-semibold bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
