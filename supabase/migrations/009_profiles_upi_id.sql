-- Migration: 009_profiles_upi_id.sql
-- Add upi_id column to public.profiles table for saving preferred customer/helper UPI IDs

ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS upi_id text;

COMMENT ON COLUMN public.profiles.upi_id IS 'Saved UPI ID (e.g. name@okaxis, 9876543210@paytm) for fast checkout and refunds';
