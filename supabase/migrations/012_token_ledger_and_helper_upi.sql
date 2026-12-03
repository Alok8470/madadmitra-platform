-- ==============================================================================
-- MadadMitra (मदद मित्र) — Migration 012: Ledger-Backed Tokens, Helper UPI & Private KYC Storage
-- ==============================================================================

-- 1. Add validated upi_id column to public.helpers
ALTER TABLE IF EXISTS public.helpers
  ADD COLUMN IF NOT EXISTS upi_id TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'helpers_upi_id_format_chk'
  ) THEN
    ALTER TABLE public.helpers
      ADD CONSTRAINT helpers_upi_id_format_chk
      CHECK (upi_id IS NULL OR upi_id = '' OR upi_id ~ '^[a-zA-Z0-9._-]+@[a-zA-Z0-9]+$');
  END IF;
END $$;

COMMENT ON COLUMN public.helpers.upi_id IS 'Helper personal UPI ID for direct customer payouts; revealed only after booking acceptance.';

-- 2. Create public.token_ledger (single source of truth for helper lead tokens)
CREATE TABLE IF NOT EXISTS public.token_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  helper_id TEXT NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  delta INTEGER NOT NULL CHECK (delta <> 0),
  reason TEXT NOT NULL CHECK (
    reason IN ('signup_bonus', 'job_accept', 'customer_cancel_refund', 'verified_topup', 'admin_adjustment')
  ),
  booking_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_token_ledger_helper_id ON public.token_ledger (helper_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_token_ledger_user_id ON public.token_ledger (user_id, created_at DESC);

-- Prevent duplicate signup bonuses, double job-accept deductions, or duplicate customer-cancel refunds
CREATE UNIQUE INDEX IF NOT EXISTS idx_token_ledger_unique_signup
  ON public.token_ledger (helper_id)
  WHERE reason = 'signup_bonus';

CREATE UNIQUE INDEX IF NOT EXISTS idx_token_ledger_unique_job_accept
  ON public.token_ledger (helper_id, booking_id)
  WHERE reason = 'job_accept' AND booking_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_token_ledger_unique_cancel_refund
  ON public.token_ledger (helper_id, booking_id)
  WHERE reason = 'customer_cancel_refund' AND booking_id IS NOT NULL;

-- 3. Row Level Security for public.token_ledger
ALTER TABLE public.token_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Helpers can view own token ledger" ON public.token_ledger;
CREATE POLICY "Helpers can view own token ledger"
  ON public.token_ledger FOR SELECT
  USING (
    auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.helpers h
      WHERE h.id::text = token_ledger.helper_id AND h.user_id = auth.uid()
    )
  );

-- Helpers can claim only their one-time signup bonus (+5) or deduct -1 when accepting a job.
-- Customers who cancel an accepted booking can insert a +1 customer_cancel_refund for that booking's helper.
-- Client-side verified_topup minting is explicitly disallowed without service_role / server webhook.
DROP POLICY IF EXISTS "Scoped token ledger inserts" ON public.token_ledger;
CREATE POLICY "Scoped token ledger inserts"
  ON public.token_ledger FOR INSERT
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND (
      (
        reason = 'signup_bonus'
        AND delta = 5
        AND (auth.uid() = user_id OR EXISTS (SELECT 1 FROM public.helpers h WHERE h.id::text = helper_id AND h.user_id = auth.uid()))
      )
      OR (
        reason = 'job_accept'
        AND delta = -1
        AND booking_id IS NOT NULL
        AND (auth.uid() = user_id OR EXISTS (SELECT 1 FROM public.helpers h WHERE h.id::text = helper_id AND h.user_id = auth.uid()))
      )
      OR (
        reason = 'customer_cancel_refund'
        AND delta = 1
        AND booking_id IS NOT NULL
      )
    )
  );

-- 4. Ensure private helper-documents storage bucket exists with strict private access
DO $$
BEGIN
  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES (
    'helper-documents',
    'helper-documents',
    false,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  )
  ON CONFLICT (id) DO UPDATE SET public = false;
EXCEPTION WHEN others THEN
  NULL;
END $$;
