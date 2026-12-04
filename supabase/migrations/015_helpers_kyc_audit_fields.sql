-- ==============================================================================
-- MadadMitra (मदद मित्र) — Migration 015: KYC Review Metadata on public.helpers
-- ==============================================================================

ALTER TABLE IF EXISTS public.helpers
  ADD COLUMN IF NOT EXISTS kyc_reviewed_by TEXT,
  ADD COLUMN IF NOT EXISTS kyc_reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS kyc_rejection_reason TEXT;

COMMENT ON COLUMN public.helpers.kyc_reviewed_by IS 'Admin identifier (ID/email) that reviewed the helper KYC submission';
COMMENT ON COLUMN public.helpers.kyc_reviewed_at IS 'UTC timestamp of latest KYC approval or rejection decision';
COMMENT ON COLUMN public.helpers.kyc_rejection_reason IS 'Mandatory reason recorded when KYC is rejected';
