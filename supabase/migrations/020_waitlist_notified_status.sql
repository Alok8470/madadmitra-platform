-- ==============================================================================
-- MadadMitra (मदद मित्र) — Migration 020:
-- Waitlist "Mark as Notified" audit columns on public.service_demand_logs
-- ==============================================================================

ALTER TABLE IF EXISTS public.service_demand_logs
  ADD COLUMN IF NOT EXISTS notified BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS notified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS notified_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_demand_logs_notified
  ON public.service_demand_logs(notified, created_at DESC);
