-- ==============================================================================
-- MadadMitra (मदद मित्र) — Migration 019:
-- 1. Database-backed public.promo_codes table + MADADDO seed + Admin/Public RLS
-- 2. 48-hour deadline_at column on public.rework_requests
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.promo_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  discount_type TEXT NOT NULL DEFAULT 'full_waiver'
    CHECK (discount_type IN ('full_waiver', 'flat', 'percentage')),
  discount_value NUMERIC NOT NULL DEFAULT 100,
  max_total_uses INTEGER,
  per_account_limit INTEGER NOT NULL DEFAULT 1,
  starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_promo_codes_active_code
  ON public.promo_codes (code, is_active);

-- Seed default launch promo code MADADDO (idempotent)
INSERT INTO public.promo_codes (
  code,
  discount_type,
  discount_value,
  max_total_uses,
  per_account_limit,
  starts_at,
  expires_at,
  is_active
)
VALUES (
  'MADADDO',
  'full_waiver',
  100,
  500,
  1,
  now(),
  NULL,
  true
)
ON CONFLICT (code) DO NOTHING;

ALTER TABLE public.promo_codes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view active promo codes" ON public.promo_codes;
CREATE POLICY "Public can view active promo codes"
  ON public.promo_codes FOR SELECT
  USING (is_active = true OR public.is_admin_user() OR auth.role() = 'service_role');

DROP POLICY IF EXISTS "Admins can insert promo codes" ON public.promo_codes;
CREATE POLICY "Admins can insert promo codes"
  ON public.promo_codes FOR INSERT
  WITH CHECK (public.is_admin_user() OR auth.role() = 'service_role');

DROP POLICY IF EXISTS "Admins can update promo codes" ON public.promo_codes;
CREATE POLICY "Admins can update promo codes"
  ON public.promo_codes FOR UPDATE
  USING (public.is_admin_user() OR auth.role() = 'service_role')
  WITH CHECK (public.is_admin_user() OR auth.role() = 'service_role');

DROP POLICY IF EXISTS "Admins can delete promo codes" ON public.promo_codes;
CREATE POLICY "Admins can delete promo codes"
  ON public.promo_codes FOR DELETE
  USING (public.is_admin_user() OR auth.role() = 'service_role');

-- 2. Add 48-hour rework deadline tracking column on public.rework_requests
ALTER TABLE IF EXISTS public.rework_requests
  ADD COLUMN IF NOT EXISTS deadline_at TIMESTAMPTZ;

UPDATE public.rework_requests
SET deadline_at = created_at + interval '48 hours'
WHERE deadline_at IS NULL AND created_at IS NOT NULL;
