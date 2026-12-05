-- ==============================================================================
-- MadadMitra (मदद मित्र) — Migration 018:
-- 1. is_test tagging on profiles, helpers, bookings, and service_demand_logs
-- 2. Standardized block_reason + BEFORE INSERT booking trigger enforcing is_blocked
-- 3. Admin RLS policies for managing is_test flags & auditing PII reveals
-- ==============================================================================

-- 1. Add is_test columns (never hidden in Admin; excluded from KPIs/funnels when toggled)
ALTER TABLE IF EXISTS public.profiles
  ADD COLUMN IF NOT EXISTS is_test BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS block_reason TEXT;

-- Sync legacy blocked_reason -> block_reason if present
UPDATE public.profiles
SET block_reason = COALESCE(block_reason, blocked_reason)
WHERE block_reason IS NULL AND blocked_reason IS NOT NULL;

ALTER TABLE IF EXISTS public.helpers
  ADD COLUMN IF NOT EXISTS is_test BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE IF EXISTS public.bookings
  ADD COLUMN IF NOT EXISTS is_test BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE IF EXISTS public.service_demand_logs
  ADD COLUMN IF NOT EXISTS is_test BOOLEAN NOT NULL DEFAULT false;

-- Pre-tag known internal QA / test accounts so Admins can review/delete them safely
UPDATE public.profiles
SET is_test = true
WHERE is_test = false
  AND (
    COALESCE(email, '') ILIKE '%iasalok%'
    OR COALESCE(full_name, '') ILIKE '%iasalok%'
  );

-- 2. Enforce customer block at database level on booking inserts
CREATE OR REPLACE FUNCTION public.prevent_blocked_customer_booking()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_blocked BOOLEAN;
  v_reason TEXT;
BEGIN
  IF NEW.customer_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT p.is_blocked, COALESCE(p.block_reason, p.blocked_reason)
    INTO v_is_blocked, v_reason
  FROM public.profiles p
  WHERE p.id = NEW.customer_id;

  IF COALESCE(v_is_blocked, FALSE) THEN
    RAISE EXCEPTION 'Your account is blocked from placing bookings (%). Contact support@madadmitra.work.',
      COALESCE(NULLIF(BTRIM(v_reason), ''), 'policy enforcement');
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_blocked_customer_booking ON public.bookings;
CREATE TRIGGER trg_prevent_blocked_customer_booking
  BEFORE INSERT ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_blocked_customer_booking();

-- 3. Admin RLS policy for updating service_demand_logs (is_test toggling)
DROP POLICY IF EXISTS "Admins can update service demand logs" ON public.service_demand_logs;
CREATE POLICY "Admins can update service demand logs"
  ON public.service_demand_logs FOR UPDATE
  USING (
    auth.role() = 'service_role'
    OR public.is_admin_user()
  )
  WITH CHECK (
    auth.role() = 'service_role'
    OR public.is_admin_user()
  );

-- 4. Admin RLS policy for deleting test profiles from Admin directory
DROP POLICY IF EXISTS "Admins can delete test profiles" ON public.profiles;
CREATE POLICY "Admins can delete test profiles"
  ON public.profiles FOR DELETE
  USING (
    auth.role() = 'service_role'
    OR (public.is_admin_user() AND is_test = true)
  );
