-- ==============================================================================
-- MadadMitra (मदद मित्र) — Migration 017: Helpers Ops Controls, Waitlist/Promo Admin RLS,
-- Customer Block Toggle, Payment Ref & 48-Hour Re-work Requests
-- ==============================================================================

-- 1. Helper operational & moderation fields on public.helpers
ALTER TABLE IF EXISTS public.helpers
  ADD COLUMN IF NOT EXISTS is_suspended BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS suspended_reason TEXT,
  ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS timeouts_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cancellations_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS reviews_count INTEGER NOT NULL DEFAULT 0;

-- 2. Bookings reconciliation fields (payment_status & payment_ref)
ALTER TABLE IF EXISTS public.bookings
  ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS payment_ref TEXT;

-- Helper security-definer check (avoids RLS recursion on public.profiles)
CREATE OR REPLACE FUNCTION public.is_admin_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

-- 3. Customer moderation fields on public.profiles + Admin RLS
ALTER TABLE IF EXISTS public.profiles
  ADD COLUMN IF NOT EXISTS is_blocked BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS blocked_reason TEXT,
  ADD COLUMN IF NOT EXISTS blocked_at TIMESTAMPTZ;

DROP POLICY IF EXISTS "Admins can view all profiles" ON public.profiles;
CREATE POLICY "Admins can view all profiles"
  ON public.profiles FOR SELECT
  USING (
    auth.role() = 'service_role'
    OR auth.uid() = id
    OR public.is_admin_user()
  );

DROP POLICY IF EXISTS "Admins can update profiles moderation" ON public.profiles;
CREATE POLICY "Admins can update profiles moderation"
  ON public.profiles FOR UPDATE
  USING (
    auth.role() = 'service_role'
    OR auth.uid() = id
    OR public.is_admin_user()
  )
  WITH CHECK (
    auth.role() = 'service_role'
    OR auth.uid() = id
    OR public.is_admin_user()
  );

-- 4. Allow Admins to insert manual credit adjustments in public.token_ledger
DROP POLICY IF EXISTS "Admins can insert manual token adjustments" ON public.token_ledger;
CREATE POLICY "Admins can insert manual token adjustments"
  ON public.token_ledger FOR INSERT
  WITH CHECK (
    auth.role() = 'service_role'
    OR (
      reason = 'admin_adjustment'
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid() AND p.role = 'admin'
      )
    )
  );

-- 5. Waitlist lead_type column & Admin read policy on public.service_demand_logs
ALTER TABLE IF EXISTS public.service_demand_logs
  ADD COLUMN IF NOT EXISTS lead_type TEXT DEFAULT 'notify_me';

DROP POLICY IF EXISTS "Admins can view all service demand logs" ON public.service_demand_logs;
CREATE POLICY "Admins can view all service demand logs"
  ON public.service_demand_logs FOR SELECT
  USING (
    auth.role() = 'service_role'
    OR auth.uid() = customer_id
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

-- 6. Admin read policy on public.promo_redemptions
DROP POLICY IF EXISTS "Admins can view all promo redemptions" ON public.promo_redemptions;
CREATE POLICY "Admins can view all promo redemptions"
  ON public.promo_redemptions FOR SELECT
  USING (
    auth.role() = 'service_role'
    OR auth.uid() = user_id
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

-- 7. 48-Hour Re-work & Disputes tracking table
CREATE TABLE IF NOT EXISTS public.rework_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id TEXT NOT NULL,
  booking_code TEXT,
  customer_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  customer_name TEXT,
  customer_phone TEXT,
  helper_id TEXT,
  helper_name TEXT,
  service_name TEXT,
  area TEXT,
  issue_summary TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  admin_notes TEXT,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rework_requests_status_created
  ON public.rework_requests (status, created_at DESC);

ALTER TABLE public.rework_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Customers can view own rework requests" ON public.rework_requests;
CREATE POLICY "Customers can view own rework requests"
  ON public.rework_requests FOR SELECT
  USING (
    auth.role() = 'service_role'
    OR auth.uid() = customer_id
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

DROP POLICY IF EXISTS "Customers and admins can create rework requests" ON public.rework_requests;
CREATE POLICY "Customers and admins can create rework requests"
  ON public.rework_requests FOR INSERT
  WITH CHECK (
    auth.role() = 'service_role'
    OR auth.uid() = customer_id
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

DROP POLICY IF EXISTS "Admins can update rework requests" ON public.rework_requests;
CREATE POLICY "Admins can update rework requests"
  ON public.rework_requests FOR UPDATE
  USING (
    auth.role() = 'service_role'
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  )
  WITH CHECK (
    auth.role() = 'service_role'
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );
