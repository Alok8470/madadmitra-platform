# Supabase Database Migration & Rollback Runbook

All migrations in `supabase/migrations/` (`001` through `021`) are forward-only SQL scripts. Always follow this runbook before applying migrations to production Supabase.

## 1. Pre-Deploy Safety Checklist
1. Take a manual Supabase database backup / Point-in-Time Recovery (PITR) snapshot in **Supabase Dashboard -> Database -> Backups**.
2. Test pending migrations on a staging branch/project first.
3. Apply migrations sequentially in numeric order (`001` -> `021`).

## 2. Targeted Rollback Procedures

### Rollback for `021_ecc_security_and_atomicity_hardening.sql`
If `021` causes unexpected trigger or RPC rejections on an edge client:

```sql
-- 1. Remove atomic accept RPC if reverting to legacy client dispatch
DROP FUNCTION IF EXISTS public.accept_booking_offer(UUID, UUID);

-- 2. Disable protected profile column trigger (CAUTION: weakens privilege escalation protection)
DROP TRIGGER IF EXISTS trg_protect_profile_sensitive_columns ON public.profiles;
DROP FUNCTION IF EXISTS public.protect_profile_sensitive_columns();
```

### Rollback for `019_promo_codes_and_rework_deadline.sql`
```sql
ALTER TABLE IF EXISTS public.bookings
  DROP COLUMN IF EXISTS rework_deadline_at;

DROP TABLE IF EXISTS public.promo_codes;
```

### Rollback for `013_bookings_table_and_rls.sql`
Only drop additive indexes/policies—never run `DROP TABLE public.bookings` on production without exporting rows first:
```sql
DROP INDEX IF EXISTS public.idx_bookings_customer_created;
```

## 3. Application Release Rollback (Vercel)
1. Open **Vercel Dashboard -> Deployments**.
2. Locate the last known-good deployment commit.
3. Click **... -> Instant Rollback** (reverts frontend bundle and `vercel.json` headers immediately with zero rebuild delay).
4. Bump `CACHE_NAME` in `public/sw.js` if a rollback needs connected PWA clients to refresh cached assets.
