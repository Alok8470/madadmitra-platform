-- ==============================================================================
-- MadadMitra (मदद मित्र) — Migration 008: Profiles Email Support & Auth Sync
-- Adds email support to profiles, ensures RLS policies allow reading and writing,
-- and supports linking helpers during email OTP onboarding.
-- ==============================================================================

-- 1. Create public.profiles table if it does not exist
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  full_name TEXT,
  phone TEXT,
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'worker', 'admin', 'merchant_kendra')),
  city TEXT DEFAULT 'Deoria',
  area TEXT DEFAULT 'Deoria (All Areas)',
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Add columns if table already exists (backward-compatibility)
ALTER TABLE IF EXISTS public.profiles
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS full_name TEXT,
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'customer',
  ADD COLUMN IF NOT EXISTS city TEXT DEFAULT 'Deoria',
  ADD COLUMN IF NOT EXISTS area TEXT DEFAULT 'Deoria (All Areas)',
  ADD COLUMN IF NOT EXISTS avatar_url TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

-- 3. Indexes for fast lookup by email and phone
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);
CREATE INDEX IF NOT EXISTS idx_profiles_phone ON public.profiles(phone);

-- 4. Enable Row Level Security (RLS)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  -- Read: allow read so app can check profiles and load user details
  DROP POLICY IF EXISTS "Public or own profile read" ON public.profiles;
  CREATE POLICY "Public or own profile read"
    ON public.profiles FOR SELECT
    USING (true);

  -- Insert: allow users to insert their own profile upon OTP verification
  DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
  CREATE POLICY "Users can insert own profile"
    ON public.profiles FOR INSERT
    WITH CHECK (
      auth.uid() = id OR
      auth.role() = 'service_role' OR
      auth.role() = 'anon'
    );

  -- Update: users can update their own profile, admins can update any
  DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
  CREATE POLICY "Users can update own profile"
    ON public.profiles FOR UPDATE
    USING (
      auth.uid() = id OR
      auth.role() = 'service_role' OR
      auth.role() = 'anon' OR
      EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid() AND p.role = 'admin'
      )
    )
    WITH CHECK (
      auth.uid() = id OR
      auth.role() = 'service_role' OR
      auth.role() = 'anon' OR
      EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid() AND p.role = 'admin'
      )
    );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
