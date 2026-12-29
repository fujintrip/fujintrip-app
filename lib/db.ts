// Shared Postgres pool for reels, plan shares and uploaded media
// (Dec 29, 2026). Server-only.
//
// Postgres when DATABASE_URL is set (the managed database bound to the
// app), so posts, share links and media survive a redeploy. Without it
// (local development, tests) the stores keep using the JSON files under
// data/. Tables are created on first use (CREATE TABLE IF NOT EXISTS);
// nothing existing is changed. The same statements are kept in
// db/2026-12-29_reels_shares_media.sql for review.
import type { Pool as PgPool } from 'pg';

export function dbConfigured(): boolean {
  return Boolean((process.env.DATABASE_URL ?? '').trim());
}

export function connectionConfig(raw: string): {
  connectionString: string;
  ssl: false | { rejectUnauthorized: boolean; ca?: string };
} {
  // Same rules as lib/tripStore: DigitalOcean's CA when bound, otherwise
  // an encrypted connection without the CA check; no SSL for localhost.
  let connectionString = raw;
  let wantsSsl = !/localhost|127\.0\.0\.1/.test(raw);
  try {
    const u = new URL(raw);
    const mode = u.searchParams.get('sslmode');
    if (mode === 'disable') wantsSsl = false;
    u.searchParams.delete('sslmode');
    connectionString = u.toString();
  } catch {
    /* keep raw */
  }
  if (!wantsSsl) return { connectionString, ssl: false };
  const ca = (process.env.DATABASE_CA_CERT ?? '').trim();
  return { connectionString, ssl: ca ? { rejectUnauthorized: true, ca } : { rejectUnauthorized: false } };
}

export const STORE_SCHEMA = `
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
`;

let poolPromise: Promise<PgPool> | null = null;
let poolUrl = '';

/** The shared pool, with the store tables ready. Throws if Postgres is unreachable. */
export async function storePool(): Promise<PgPool> {
  const url = (process.env.DATABASE_URL ?? '').trim();
  if (!url) throw new Error('DATABASE_URL is not set');
  if (poolPromise && poolUrl === url) return poolPromise;
  poolUrl = url;
  poolPromise = (async () => {
    const { Pool } = await import('pg');
    const p = new Pool({ ...connectionConfig(url), max: 4, idleTimeoutMillis: 30_000 });
    await p.query(STORE_SCHEMA);
    return p;
  })().catch((e) => {
    poolPromise = null; // retry on the next request
    throw e;
  });
  return poolPromise;
}

/** For tests: close the pool so the process can exit. */
export async function closeStorePool(): Promise<void> {
  const p = poolPromise;
  poolPromise = null;
  if (p) await (await p).end().catch(() => {});
}
