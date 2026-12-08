-- ==============================================================================
-- MadadMitra (मदद मित्र) — Migration 021: ECC Security, RLS, Schema & Atomicity Hardening
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Schema Alignment (Missing Columns & Enum Safety)
-- ------------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.helpers
  ADD COLUMN IF NOT EXISTS city TEXT NOT NULL DEFAULT 'Deoria',
  ADD COLUMN IF NOT EXISTS lead_tokens_balance INTEGER NOT NULL DEFAULT 0;

ALTER TABLE IF EXISTS public.bookings
  ADD COLUMN IF NOT EXISTS service TEXT,
  ADD COLUMN IF NOT EXISTS booking_code TEXT,
  ADD COLUMN IF NOT EXISTS booking_date TEXT,
  ADD COLUMN IF NOT EXISTS booking_time TEXT,
  ADD COLUMN IF NOT EXISTS customer_name TEXT,
  ADD COLUMN IF NOT EXISTS customer_phone TEXT,
  ADD COLUMN IF NOT EXISTS worker_id UUID,
  ADD COLUMN IF NOT EXISTS worker_name TEXT,
  ADD COLUMN IF NOT EXISTS worker_phone TEXT,
  ADD COLUMN IF NOT EXISTS worker_upi_id TEXT,
  ADD COLUMN IF NOT EXISTS address TEXT,
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS total_amount NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'payment_status_type') THEN
    BEGIN
      ALTER TYPE public.payment_status_type ADD VALUE IF NOT EXISTS 'booking_fee_paid';
      ALTER TYPE public.payment_status_type ADD VALUE IF NOT EXISTS 'promo_waived';
      ALTER TYPE public.payment_status_type ADD VALUE IF NOT EXISTS 'zero_fee_promo';
    EXCEPTION
      WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 2. Protect Sensitive Profile Columns From Client-Side Self-Elevation
-- ------------------------------------------------------------------------------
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

CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Always allow service_role / migrations / PostgreSQL internal ops
  IF auth.role() = 'service_role' OR current_user IN ('postgres', 'supabase_admin') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- Prevent any client signup from injecting role = 'admin' or pre-clearing block flags
    IF COALESCE(NEW.role, 'customer') = 'admin' AND NOT public.is_admin_user() THEN
      NEW.role := 'customer';
    END IF;
    IF NOT public.is_admin_user() THEN
      NEW.is_blocked := false;
      NEW.block_reason := NULL;
      NEW.blocked_at := NULL;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND NOT public.is_admin_user() THEN
    -- Prevent non-admin users from altering role, moderation flags, or test flags
    IF NEW.role IS DISTINCT FROM OLD.role AND NEW.role = 'admin' THEN
      RAISE EXCEPTION 'Forbidden: role elevation to admin requires server authorization.';
    END IF;
    NEW.role := OLD.role;
    NEW.is_blocked := OLD.is_blocked;
    NEW.block_reason := OLD.block_reason;
    NEW.blocked_at := OLD.blocked_at;
    NEW.is_test := OLD.is_test;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_sensitive_columns ON public.profiles;
CREATE TRIGGER trg_protect_profile_sensitive_columns
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_sensitive_columns();

-- ------------------------------------------------------------------------------
-- 3. Harden RLS Policies Across Core Tables (Drop Overly Permissive Legacy Rules)
-- ------------------------------------------------------------------------------

-- 3a. public.token_ledger: enforce booking ownership on customer_cancel_refund
ALTER TABLE IF EXISTS public.token_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Helpers can view own token ledger" ON public.token_ledger;
CREATE POLICY "Helpers can view own token ledger"
  ON public.token_ledger FOR SELECT
  USING (
    (SELECT auth.uid()) = user_id
    OR (SELECT public.is_admin_user())
    OR EXISTS (
      SELECT 1 FROM public.helpers h
      WHERE h.id::text = token_ledger.helper_id
        AND h.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "Scoped token ledger inserts" ON public.token_ledger;
CREATE POLICY "Scoped token ledger inserts"
  ON public.token_ledger FOR INSERT
  WITH CHECK (
    auth.role() = 'service_role'
    OR (
      (SELECT auth.uid()) IS NOT NULL
      AND (
        (
          reason = 'signup_bonus'
          AND delta = 5
          AND (
            (SELECT auth.uid()) = user_id
            OR EXISTS (
              SELECT 1 FROM public.helpers h
              WHERE h.id::text = helper_id AND h.user_id = (SELECT auth.uid())
            )
          )
        )
        OR (
          reason = 'job_accept'
          AND delta = -1
          AND booking_id IS NOT NULL
          AND (
            (SELECT auth.uid()) = user_id
            OR EXISTS (
              SELECT 1 FROM public.helpers h
              WHERE h.id::text = helper_id AND h.user_id = (SELECT auth.uid())
            )
          )
        )
        OR (
          reason = 'customer_cancel_refund'
          AND delta = 1
          AND booking_id IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM public.bookings b
            WHERE b.id::text = booking_id
              AND b.customer_id = (SELECT auth.uid())
          )
        )
      )
    )
  );

-- 3b. public.bookings: clean legacy USING (true) policies + scope helper visibility
ALTER TABLE IF EXISTS public.bookings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read bookings" ON public.bookings;
DROP POLICY IF EXISTS "Anyone can insert bookings" ON public.bookings;
DROP POLICY IF EXISTS "Anyone can update bookings" ON public.bookings;
DROP POLICY IF EXISTS "Enable read access for all users" ON public.bookings;
DROP POLICY IF EXISTS "Enable insert access for all users" ON public.bookings;
DROP POLICY IF EXISTS "Enable update access for all users" ON public.bookings;

DROP POLICY IF EXISTS "Helpers can view assigned or offered bookings" ON public.bookings;
CREATE POLICY "Helpers can view assigned or offered bookings"
  ON public.bookings FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.helpers h
      WHERE h.user_id = (SELECT auth.uid())
        AND (
          h.id = bookings.assigned_helper_id
          OR h.id = bookings.current_offer_helper_id
          OR h.id = bookings.worker_id
        )
    )
  );

DROP POLICY IF EXISTS "Helpers can update assigned bookings" ON public.bookings;
CREATE POLICY "Helpers can update assigned bookings"
  ON public.bookings FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.helpers h
      WHERE h.user_id = (SELECT auth.uid())
        AND (h.id = bookings.assigned_helper_id OR h.id = bookings.current_offer_helper_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.helpers h
      WHERE h.user_id = (SELECT auth.uid())
        AND (h.id = bookings.assigned_helper_id OR h.id = bookings.current_offer_helper_id OR h.id = bookings.worker_id)
    )
  );

-- 3c. public.helpers: drop unsafe anon write policies if any existed in early schema
ALTER TABLE IF EXISTS public.helpers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public insert helpers" ON public.helpers;
DROP POLICY IF EXISTS "Allow public update helpers" ON public.helpers;
DROP POLICY IF EXISTS "Allow all helpers" ON public.helpers;

DROP POLICY IF EXISTS "Helpers can manage own record" ON public.helpers;
CREATE POLICY "Helpers can manage own record"
  ON public.helpers FOR ALL
  USING (
    (SELECT auth.uid()) = user_id
    OR (SELECT public.is_admin_user())
    OR auth.role() = 'service_role'
  )
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    OR (SELECT public.is_admin_user())
    OR auth.role() = 'service_role'
  );

-- 3d. Storage buckets (`avatars` and `helper-documents`) owner-folder isolation
DROP POLICY IF EXISTS "Authenticated users can upload avatars" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can update avatars" ON storage.objects;
DROP POLICY IF EXISTS "Public read access to avatars" ON storage.objects;

CREATE POLICY "Owner upload avatars"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

CREATE POLICY "Owner update avatars"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

CREATE POLICY "Public read access to avatars"
  ON storage.objects FOR SELECT
  TO public
  USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS "Helpers upload own kyc docs" ON storage.objects;
DROP POLICY IF EXISTS "Helpers read own kyc docs" ON storage.objects;
DROP POLICY IF EXISTS "Admins manage all kyc docs" ON storage.objects;

CREATE POLICY "Helpers upload own kyc docs"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'helper-documents'
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

CREATE POLICY "Helpers read own kyc docs"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'helper-documents'
    AND (
      (storage.foldername(name))[1] = (SELECT auth.uid())::text
      OR (SELECT public.is_admin_user())
    )
  );

CREATE POLICY "Admins manage all kyc docs"
  ON storage.objects FOR ALL
  TO authenticated
  USING (
    bucket_id = 'helper-documents'
    AND (SELECT public.is_admin_user())
  )
  WITH CHECK (
    bucket_id = 'helper-documents'
    AND (SELECT public.is_admin_user())
  );

-- ------------------------------------------------------------------------------
-- 4. Missing Performance Indexes (Hot Dispatch, Availability & Rework Lookups)
-- ------------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_helpers_active_category
  ON public.helpers (service_category, is_online, is_verified)
  WHERE is_suspended = false;

CREATE INDEX IF NOT EXISTS idx_bookings_offer_helper
  ON public.bookings (current_offer_helper_id, status, offer_expires_at);

CREATE INDEX IF NOT EXISTS idx_bookings_assigned_helper
  ON public.bookings (assigned_helper_id, status);

CREATE INDEX IF NOT EXISTS idx_rework_requests_customer_created
  ON public.rework_requests (customer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_service_demand_logs_customer
  ON public.service_demand_logs (customer_id, created_at DESC);

-- ------------------------------------------------------------------------------
-- 5. Atomic Job Accept & Token Debit RPC (Prevents Double Accept & Token Races)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.accept_booking_offer(
  p_booking_id UUID,
  p_helper_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_helper RECORD;
  v_booking RECORD;
  v_balance INTEGER := 0;
  v_caller UUID := auth.uid();
BEGIN
  IF v_caller IS NULL AND auth.role() <> 'service_role' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Authentication required.');
  END IF;

  -- 1. Lock helper row and verify ownership & KYC eligibility
  SELECT *
    INTO v_helper
  FROM public.helpers
  WHERE id = p_helper_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Helper profile not found.');
  END IF;

  IF v_helper.user_id IS DISTINCT FROM v_caller
     AND NOT public.is_admin_user()
     AND auth.role() <> 'service_role' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized helper identity.');
  END IF;

  IF COALESCE(v_helper.is_suspended, false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Helper account is suspended.');
  END IF;

  IF NOT (COALESCE(v_helper.is_verified, false) AND v_helper.verification_status = 'verified') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Helper KYC verification is not approved.');
  END IF;

  -- 2. Lock booking row and ensure it is still claimable
  SELECT *
    INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Booking not found.');
  END IF;

  IF v_booking.status NOT IN ('pending', 'searching_helper', 'manual_needed') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Booking is already assigned or closed.');
  END IF;

  -- 3. Check authoritative token balance and deduct -1 atomically
  SELECT COALESCE(SUM(delta), 0)::INTEGER
    INTO v_balance
  FROM public.token_ledger
  WHERE helper_id = p_helper_id::text
     OR (v_helper.user_id IS NOT NULL AND user_id = v_helper.user_id);

  IF v_balance < 1 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Insufficient lead tokens to accept this booking.');
  END IF;

  INSERT INTO public.token_ledger (helper_id, user_id, delta, reason, booking_id)
  VALUES (p_helper_id::text, v_helper.user_id, -1, 'job_accept', p_booking_id::text)
  ON CONFLICT DO NOTHING;

  UPDATE public.helpers
     SET lead_tokens_balance = GREATEST(0, v_balance - 1),
         updated_at = now()
   WHERE id = p_helper_id;

  -- 4. Assign booking atomically
  UPDATE public.bookings
     SET status = 'assigned',
         assigned_helper_id = p_helper_id,
         worker_id = p_helper_id,
         worker_name = v_helper.full_name,
         worker_phone = v_helper.phone,
         worker_upi_id = v_helper.upi_id,
         current_offer_helper_id = NULL,
         offer_expires_at = NULL,
         updated_at = now()
   WHERE id = p_booking_id;

  RETURN jsonb_build_object(
    'success', true,
    'booking_id', p_booking_id,
    'helper_id', p_helper_id,
    'remaining_tokens', GREATEST(0, v_balance - 1)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.accept_booking_offer(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accept_booking_offer(UUID, UUID) TO authenticated, service_role;
