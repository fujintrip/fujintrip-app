-- Dec 29, 2026: reels, plan shares and uploaded media move from files
-- on the container (wiped on every deploy) to the database.
-- Additive only: three new tables, nothing existing is changed.
-- The app runs these itself on first use (lib/db.ts STORE_SCHEMA).
CREATE TABLE IF NOT EXISTS fj_reel_posts (
  id text PRIMARY KEY,
  post jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS fj_plan_shares (
  id text PRIMARY KEY,
  snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS fj_uploads (
  id text PRIMARY KEY,
  mime text NOT NULL,
  ext text NOT NULL,
  data bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
