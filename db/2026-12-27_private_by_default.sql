-- db/2026-12-27_private_by_default.sql
-- Run once against fujintrip-db (DO Managed Postgres). Safe to re-run.
-- The preview has no DATABASE_URL, so this only matters where Postgres is bound.

BEGIN;

-- 1) New rows start private.
ALTER TABLE fj_trips ALTER COLUMN visibility SET DEFAULT 'private';

-- 2) Remember whether the OWNER chose public, so auto-publishing can never come back.
ALTER TABLE fj_trips ADD COLUMN IF NOT EXISTS visibility_set_by text NOT NULL DEFAULT 'auto';
-- values: 'auto' (system default) | 'owner' (owner pressed the switch)

-- 3) Only valid values.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fj_trips_visibility_chk') THEN
    ALTER TABLE fj_trips ADD CONSTRAINT fj_trips_visibility_chk CHECK (visibility IN ('private','public'));
  END IF;
END $$;

-- 4) Plans that went public automatically under the old rule become private.
--    Skip this UPDATE if you want to keep today's public library as it is.
UPDATE fj_trips
   SET visibility = 'private', updated_at = now()
 WHERE visibility = 'public'
   AND visibility_set_by = 'auto';

COMMIT;

-- Check:
-- SELECT visibility, visibility_set_by, count(*) FROM fj_trips GROUP BY 1,2;
