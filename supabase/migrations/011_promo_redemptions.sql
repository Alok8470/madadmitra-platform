-- ==============================================================================
-- MadadMitra (मदद मित्र) — Database-Enforced Promo Redemptions (One Per Account)
-- Migration 011: public.promo_redemptions + promo_waived payment status support
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.promo_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  promo_code TEXT NOT NULL,
  booking_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT TIMEZONE('utc'::text, NOW()),
  CONSTRAINT unique_user_promo UNIQUE (user_id, promo_code)
);

CREATE INDEX IF NOT EXISTS idx_promo_redemptions_user_code
  ON public.promo_redemptions(user_id, promo_code);

ALTER TABLE public.promo_redemptions ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "Users can view own promo redemptions"
    ON public.promo_redemptions
    FOR SELECT
    USING (auth.uid() = user_id);
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE POLICY "Users can insert own promo redemption once"
    ON public.promo_redemptions
    FOR INSERT
    WITH CHECK (auth.uid() = user_id);
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Extend payment_status_type enum if bookings uses an enum instead of plain TEXT
DO $$ BEGIN
  ALTER TYPE payment_status_type ADD VALUE IF NOT EXISTS 'promo_waived';
EXCEPTION
  WHEN duplicate_object THEN null;
  WHEN undefined_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TYPE payment_status_type ADD VALUE IF NOT EXISTS 'zero_fee_promo';
EXCEPTION
  WHEN duplicate_object THEN null;
  WHEN undefined_object THEN null;
END $$;
