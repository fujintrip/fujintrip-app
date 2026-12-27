// Trip library storage (Dec 12, 2026) — server-only.
//
// Postgres when DATABASE_URL is set (the DigitalOcean managed database
// "fujintrip-db" is already bound to the app), so saved trips, the
// public library and reviews survive deploys. Without DATABASE_URL
// (local development) the same functions use a JSON file under data/,
// which a redeploy would wipe — never rely on it in production; the
// /status page shows which one is active.
//
// Tables are created on first use (CREATE TABLE IF NOT EXISTS), so no
// migration step is needed.
import path from 'path';
import { randomBytes } from 'crypto';
import type { Pool as PgPool } from 'pg';
import { DATA_DIR, readJsonFile, writeJsonFile } from './serverStore';
import type { TripPlan } from './tripPlan';
import {
  countDestinations,
  decideSharing,
  type ShareRequest,
  suggestScore,
  type DestinationCount,
  matchesQuery,
  searchTerms,
  type LibrarySort,
  type ReviewInput,
  type StoredTrip,
  type TripReview,
  type Visibility,
} from './tripLibrary';

export function newId(): string {
  return randomBytes(8).toString('base64url');
}

export function storeMode(): 'postgres' | 'file' {
  return (process.env.DATABASE_URL ?? '').trim() ? 'postgres' : 'file';
}

// ---- Postgres ---------------------------------------------------------

let poolPromise: Promise<PgPool> | null = null;

function connectionConfig(raw: string): { connectionString: string; ssl: false | { rejectUnauthorized: boolean; ca?: string } } {
  // node-postgres treats sslmode=require as full certificate checking,
  // which fails on DigitalOcean's own CA unless it is supplied. Use the
  // CA when the app has it (DATABASE_CA_CERT, bind ${fujintrip-db.CA_CERT}),
  // otherwise keep the connection encrypted without checking the CA.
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

const SCHEMA = `
CREATE TABLE IF NOT EXISTS fj_trips (
  id text PRIMARY KEY,
  owner_id text NOT NULL,
  plan jsonb NOT NULL,
  visibility text NOT NULL DEFAULT 'private',
  author_name text NOT NULL DEFAULT '',
  forked_from text,
  reuse_count integer NOT NULL DEFAULT 0,
  hidden boolean NOT NULL DEFAULT false,
  search text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fj_trips_owner_idx ON fj_trips (owner_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS fj_trips_public_idx ON fj_trips (visibility, hidden, updated_at DESC);
CREATE INDEX IF NOT EXISTS fj_trips_fork_idx ON fj_trips (forked_from);
CREATE TABLE IF NOT EXISTS fj_trip_reviews (
  id text PRIMARY KEY,
  trip_id text NOT NULL REFERENCES fj_trips(id) ON DELETE CASCADE,
  author_id text NOT NULL,
  author_name text NOT NULL DEFAULT '',
  overall smallint NOT NULL,
  as_planned smallint NOT NULL,
  budget text NOT NULL,
  actual_spend_usd integer,
  highlight text NOT NULL DEFAULT '',
  change text NOT NULL DEFAULT '',
  publish boolean NOT NULL DEFAULT true,
  hidden boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (trip_id, author_id)
);
ALTER TABLE fj_trips ADD COLUMN IF NOT EXISTS rating_avg real;
-- Private by default (Dec 27, 2026; also db/2026-12-27_private_by_default.sql):
-- 'owner' once the owner pressed the switch, 'auto' for the system default.
ALTER TABLE fj_trips ALTER COLUMN visibility SET DEFAULT 'private';
ALTER TABLE fj_trips ADD COLUMN IF NOT EXISTS visibility_set_by text NOT NULL DEFAULT 'auto';
ALTER TABLE fj_trips ADD COLUMN IF NOT EXISTS rating_count integer NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS fj_trips_rating_idx ON fj_trips (visibility, hidden, rating_count DESC, rating_avg DESC);
CREATE TABLE IF NOT EXISTS fj_api_usage (
  source text NOT NULL,
  period text NOT NULL,
  units integer NOT NULL DEFAULT 0,
  PRIMARY KEY (source, period)
);
`;

// The stored rating of root trips, from their published reviews and
// their reuses' reviews. One statement for one root, or all roots.
const RATING_SQL = (oneRoot: boolean) => `
UPDATE fj_trips t SET rating_avg = agg.avg, rating_count = agg.n
FROM (
  SELECT x.id AS root,
         (SELECT avg(r.overall)::real FROM fj_trip_reviews r JOIN fj_trips f ON f.id = r.trip_id
            WHERE COALESCE(f.forked_from, f.id) = x.id AND r.publish AND NOT r.hidden) AS avg,
         (SELECT count(*)::int FROM fj_trip_reviews r JOIN fj_trips f ON f.id = r.trip_id
            WHERE COALESCE(f.forked_from, f.id) = x.id AND r.publish AND NOT r.hidden) AS n
  FROM fj_trips x WHERE x.forked_from IS NULL ${oneRoot ? 'AND x.id = $1' : 'AND EXISTS (SELECT 1 FROM fj_trip_reviews)'}
) agg
WHERE t.id = agg.root AND (t.rating_count IS DISTINCT FROM agg.n OR t.rating_avg IS DISTINCT FROM agg.avg)`;

const ORDER_BY: Record<LibrarySort, string> = {
  top: 'COALESCE(rating_avg, 0) * LEAST(rating_count, 5) DESC, reuse_count DESC, updated_at DESC',
  popular: 'reuse_count DESC, updated_at DESC',
  new: 'created_at DESC',
};

async function pool(): Promise<PgPool> {
  if (!poolPromise) {
    poolPromise = (async () => {
      const { Pool } = await import('pg');
      const p = new Pool({ ...connectionConfig(process.env.DATABASE_URL!.trim()), max: 4, idleTimeoutMillis: 30_000 });
      await p.query(SCHEMA);
      // Backfill stored ratings once per start (cheap; no-op when current).
      await p.query(RATING_SQL(false)).catch((e) => console.error('[tripStore] rating backfill failed', e));
      return p;
    })().catch((e) => {
      poolPromise = null; // retry on the next request
      throw e;
    });
  }
  return poolPromise;
}

type TripRow = {
  id: string;
  owner_id: string;
  plan: TripPlan;
  visibility: Visibility;
  visibility_set_by?: 'auto' | 'owner';
  author_name: string;
  forked_from: string | null;
  reuse_count: number;
  hidden: boolean;
  created_at: Date;
  updated_at: Date;
  rating_avg?: number | null;
  rating_count?: number;
};

type ReviewRow = {
  id: string;
  trip_id: string;
  author_id: string;
  author_name: string;
  overall: number;
  as_planned: number;
  budget: TripReview['budget'];
  actual_spend_usd: number | null;
  highlight: string;
  change: string;
  publish: boolean;
  hidden: boolean;
  created_at: Date;
};

const tripFromRow = (r: TripRow): StoredTrip => ({
  id: r.id,
  ownerId: r.owner_id,
  plan: r.plan,
  visibility: r.visibility === 'public' ? 'public' : 'private',
  visibilitySetBy: r.visibility_set_by === 'owner' ? 'owner' : 'auto',
  authorName: r.author_name,
  forkedFrom: r.forked_from,
  reuseCount: r.reuse_count,
  hidden: r.hidden,
  createdAt: new Date(r.created_at).toISOString(),
  updatedAt: new Date(r.updated_at).toISOString(),
  ratingAvg: r.rating_avg ?? null,
  ratingCount: r.rating_count ?? 0,
});

// Keep a root trip's stored rating in step after a review changes.
export async function refreshRating(tripId: string): Promise<void> {
  if (storeMode() !== 'postgres') return; // file mode computes ratings on read
  const root = await rootOf(tripId);
  await (await pool()).query(RATING_SQL(true), [root]);
}

const reviewFromRow = (r: ReviewRow): TripReview => ({
  id: r.id,
  tripId: r.trip_id,
  authorId: r.author_id,
  authorName: r.author_name,
  overall: r.overall,
  asPlanned: r.as_planned,
  budget: r.budget,
  actualSpendUsd: r.actual_spend_usd,
  highlight: r.highlight,
  change: r.change,
  publish: r.publish,
  hidden: r.hidden,
  createdAt: new Date(r.created_at).toISOString(),
});

// ---- JSON file fallback -----------------------------------------------

const LIBRARY_FILE = path.join(DATA_DIR, 'library.json');
type LibraryDoc = { trips: Record<string, StoredTrip>; reviews: Record<string, TripReview> };
// File fallback: a trip with no visibility is private (Dec 27, 2026).
const readDoc = async (): Promise<LibraryDoc> => {
  const doc = await readJsonFile<LibraryDoc>(LIBRARY_FILE, { trips: {}, reviews: {} });
  for (const t of Object.values(doc.trips)) {
    t.visibility = t.visibility === 'public' ? 'public' : 'private';
    t.visibilitySetBy = t.visibilitySetBy === 'owner' ? 'owner' : 'auto';
  }
  return doc;
};

// ---- public API -------------------------------------------------------

export type SaveInput = {
  id: string | null;
  ownerId: string;
  plan: TripPlan;
  visibility: Visibility;
  /** Who set the visibility: 'owner' (the switch) or 'auto'. Default 'auto'. */
  visibilitySetBy?: 'auto' | 'owner';
  authorName: string;
  forkedFrom: string | null;
};

export class NotOwnerError extends Error {}

/**
 * Save with the private-by-default rule (Dec 27, 2026, decideSharing):
 * auto-saves never make a plan public; only the owner's explicit choice
 * does. Someone else's trip id is never written: a new trip is made.
 */
export async function saveShared(input: Omit<SaveInput, 'visibility'> & { share: ShareRequest }): Promise<StoredTrip> {
  const { share, ...rest } = input;
  const before = rest.id ? await getTrip(rest.id).catch(() => null) : null;
  const own = before && before.ownerId === rest.ownerId ? before : null;
  const forkedFrom = own ? own.forkedFrom : rest.forkedFrom;
  const decided = decideSharing(share, rest.plan, own, Boolean(forkedFrom));
  return saveTrip({ ...rest, id: own ? own.id : null, forkedFrom, plan: decided.plan, visibility: decided.visibility, visibilitySetBy: decided.setBy });
}

// The root of a reuse chain: reusing a reused trip credits the original.
export async function rootOf(id: string): Promise<string> {
  const t = await getTrip(id);
  return t?.forkedFrom ?? id;
}

export async function saveTrip(input: SaveInput): Promise<StoredTrip> {
  const now = new Date().toISOString();
  if (storeMode() === 'postgres') {
    const db = await pool();
    if (input.id) {
      const r = await db.query<TripRow>(
        `UPDATE fj_trips SET plan = $3, visibility = $4, author_name = $5, search = $6, visibility_set_by = $7, updated_at = now()
         WHERE id = $1 AND owner_id = $2 RETURNING *`,
        [input.id, input.ownerId, JSON.stringify(input.plan), input.visibility, input.authorName, searchTerms(input.plan), input.visibilitySetBy ?? 'auto']
      );
      if (r.rows[0]) return tripFromRow(r.rows[0]);
      const exists = await db.query('SELECT 1 FROM fj_trips WHERE id = $1', [input.id]);
      if (exists.rowCount) throw new NotOwnerError('not the owner');
    }
    const r = await db.query<TripRow>(
      `INSERT INTO fj_trips (id, owner_id, plan, visibility, author_name, forked_from, search, visibility_set_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [newId(), input.ownerId, JSON.stringify(input.plan), input.visibility, input.authorName, input.forkedFrom, searchTerms(input.plan), input.visibilitySetBy ?? 'auto']
    );
    return tripFromRow(r.rows[0]);
  }

  const doc = await readDoc();
  if (input.id && doc.trips[input.id]) {
    const t = doc.trips[input.id];
    if (t.ownerId !== input.ownerId) throw new NotOwnerError('not the owner');
    const next = { ...t, plan: input.plan, visibility: input.visibility, visibilitySetBy: input.visibilitySetBy ?? 'auto', authorName: input.authorName, updatedAt: now };
    doc.trips[t.id] = next;
    await writeJsonFile(LIBRARY_FILE, doc);
    return next;
  }
  const trip: StoredTrip = {
    id: newId(),
    ownerId: input.ownerId,
    plan: input.plan,
    visibility: input.visibility,
    visibilitySetBy: input.visibilitySetBy ?? 'auto',
    authorName: input.authorName,
    forkedFrom: input.forkedFrom,
    reuseCount: 0,
    hidden: false,
    createdAt: now,
    updatedAt: now,
  };
  doc.trips[trip.id] = trip;
  await writeJsonFile(LIBRARY_FILE, doc);
  return trip;
}

export async function getTrip(id: string): Promise<StoredTrip | null> {
  if (storeMode() === 'postgres') {
    const r = await (await pool()).query<TripRow>('SELECT * FROM fj_trips WHERE id = $1', [id]);
    return r.rows[0] ? tripFromRow(r.rows[0]) : null;
  }
  return (await readDoc()).trips[id] ?? null;
}

export async function deleteTrip(id: string, ownerId: string): Promise<boolean> {
  if (storeMode() === 'postgres') {
    const r = await (await pool()).query('DELETE FROM fj_trips WHERE id = $1 AND owner_id = $2', [id, ownerId]);
    return Boolean(r.rowCount);
  }
  const doc = await readDoc();
  if (doc.trips[id]?.ownerId !== ownerId) return false;
  delete doc.trips[id];
  for (const [rid, r] of Object.entries(doc.reviews)) if (r.tripId === id) delete doc.reviews[rid];
  await writeJsonFile(LIBRARY_FILE, doc);
  return true;
}

export async function listOwnerTrips(ownerId: string): Promise<StoredTrip[]> {
  if (storeMode() === 'postgres') {
    const r = await (await pool()).query<TripRow>(
      'SELECT * FROM fj_trips WHERE owner_id = $1 ORDER BY updated_at DESC LIMIT 100',
      [ownerId]
    );
    return r.rows.map(tripFromRow);
  }
  return Object.values((await readDoc()).trips)
    .filter((t) => t.ownerId === ownerId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 100);
}

export async function listPublicTrips(q: string, limit = 60, sort: LibrarySort = 'top'): Promise<StoredTrip[]> {
  const words = q.toLowerCase().split(/[\s,]+/).filter((w) => w.length >= 2).slice(0, 6);
  if (storeMode() === 'postgres') {
    const params: unknown[] = [];
    const conds = words.map((w) => {
      params.push(`%${w.replace(/[%_\\]/g, (c) => `\\${c}`)}%`);
      return `search LIKE $${params.length}`;
    });
    params.push(Math.min(200, limit));
    const r = await (await pool()).query<TripRow>(
      `SELECT * FROM fj_trips WHERE visibility = 'public' AND NOT hidden ${conds.length ? `AND ${conds.join(' AND ')}` : ''}
       ORDER BY ${ORDER_BY[sort]} LIMIT $${params.length}`,
      params
    );
    return r.rows.map(tripFromRow);
  }
  // File mode (local development): the caller sorts the cards with
  // their reviews (sortCards), so every public match is returned.
  return Object.values((await readDoc()).trips)
    .filter((t) => t.visibility === 'public' && !t.hidden && matchesQuery(t.plan, q))
    .sort((a, b) => b.reuseCount - a.reuseCount || b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, Math.max(limit, 500));
}

export async function bumpReuse(id: string): Promise<void> {
  if (storeMode() === 'postgres') {
    await (await pool()).query('UPDATE fj_trips SET reuse_count = reuse_count + 1 WHERE id = $1', [id]);
    return;
  }
  const doc = await readDoc();
  if (!doc.trips[id]) return;
  doc.trips[id].reuseCount += 1;
  await writeJsonFile(LIBRARY_FILE, doc);
}

// Reviews of the given trips and of every trip reused from them, keyed
// by the root trip id — a reuse's review counts toward the original.
export async function reviewsForRoots(rootIds: string[]): Promise<Map<string, TripReview[]>> {
  const out = new Map<string, TripReview[]>(rootIds.map((id) => [id, []]));
  if (!rootIds.length) return out;
  if (storeMode() === 'postgres') {
    const r = await (await pool()).query<ReviewRow & { root: string }>(
      `SELECT r.*, COALESCE(t.forked_from, t.id) AS root FROM fj_trip_reviews r
       JOIN fj_trips t ON t.id = r.trip_id
       WHERE COALESCE(t.forked_from, t.id) = ANY($1) ORDER BY r.created_at DESC`,
      [rootIds]
    );
    for (const row of r.rows) out.get(row.root)?.push(reviewFromRow(row));
    return out;
  }
  const doc = await readDoc();
  for (const rev of Object.values(doc.reviews).sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
    const t = doc.trips[rev.tripId];
    if (!t) continue;
    out.get(t.forkedFrom ?? t.id)?.push(rev);
  }
  return out;
}

export async function reviewOf(tripId: string, authorId: string): Promise<TripReview | null> {
  if (storeMode() === 'postgres') {
    const r = await (await pool()).query<ReviewRow>(
      'SELECT * FROM fj_trip_reviews WHERE trip_id = $1 AND author_id = $2',
      [tripId, authorId]
    );
    return r.rows[0] ? reviewFromRow(r.rows[0]) : null;
  }
  return Object.values((await readDoc()).reviews).find((r) => r.tripId === tripId && r.authorId === authorId) ?? null;
}

// One review per traveler per trip; sending again replaces it.
export async function upsertReview(tripId: string, authorId: string, input: ReviewInput): Promise<TripReview> {
  if (storeMode() === 'postgres') {
    const r = await (await pool()).query<ReviewRow>(
      `INSERT INTO fj_trip_reviews (id, trip_id, author_id, author_name, overall, as_planned, budget, actual_spend_usd, highlight, change, publish)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT (trip_id, author_id) DO UPDATE SET author_name = EXCLUDED.author_name, overall = EXCLUDED.overall,
         as_planned = EXCLUDED.as_planned, budget = EXCLUDED.budget, actual_spend_usd = EXCLUDED.actual_spend_usd,
         highlight = EXCLUDED.highlight, change = EXCLUDED.change, publish = EXCLUDED.publish, created_at = now()
       RETURNING *`,
      [newId(), tripId, authorId, input.authorName, input.overall, input.asPlanned, input.budget, input.actualSpendUsd, input.highlight, input.change, input.publish]
    );
    await refreshRating(tripId).catch((e) => console.error('[tripStore] rating refresh failed', e));
    return reviewFromRow(r.rows[0]);
  }
  const doc = await readDoc();
  const existing = Object.values(doc.reviews).find((r) => r.tripId === tripId && r.authorId === authorId);
  const review: TripReview = {
    ...input,
    id: existing?.id ?? newId(),
    tripId,
    authorId,
    hidden: existing?.hidden ?? false,
    createdAt: new Date().toISOString(),
  };
  doc.reviews[review.id] = review;
  await writeJsonFile(LIBRARY_FILE, doc);
  return review;
}

// Admin moderation (STATUS_KEY): hide or show a trip or a review.
export async function setHidden(kind: 'trip' | 'review', id: string, hidden: boolean): Promise<boolean> {
  if (storeMode() === 'postgres') {
    if (kind === 'review') {
      const r = await (await pool()).query<{ trip_id: string }>(
        'UPDATE fj_trip_reviews SET hidden = $2 WHERE id = $1 RETURNING trip_id',
        [id, hidden]
      );
      if (r.rows[0]) await refreshRating(r.rows[0].trip_id).catch((e) => console.error('[tripStore] rating refresh failed', e));
      return Boolean(r.rowCount);
    }
    const r = await (await pool()).query('UPDATE fj_trips SET hidden = $2 WHERE id = $1', [id, hidden]);
    return Boolean(r.rowCount);
  }
  const doc = await readDoc();
  const bucket = kind === 'trip' ? doc.trips : doc.reviews;
  if (!bucket[id]) return false;
  bucket[id].hidden = hidden;
  await writeJsonFile(LIBRARY_FILE, doc);
  return true;
}

// Connection check for /status.
export async function storeHealth(): Promise<{ mode: 'postgres' | 'file'; ok: boolean; trips: number | null; error?: string }> {
  if (storeMode() === 'file') {
    return { mode: 'file', ok: true, trips: Object.keys((await readDoc()).trips).length };
  }
  try {
    const r = await (await pool()).query<{ n: string }>('SELECT count(*)::text AS n FROM fj_trips');
    return { mode: 'postgres', ok: true, trips: Number(r.rows[0]?.n ?? 0) };
  } catch (e) {
    return { mode: 'postgres', ok: false, trips: null, error: e instanceof Error ? e.message.slice(0, 160) : 'failed' };
  }
}

// Plans whose places match words from a visitor's message ("5 days in
// Lisbon on a budget" → Lisbon plans), best match first. Used to offer
// ready-made plans before the AI spends tokens on a new one.
export async function suggestTrips(words: string[], limit = 3): Promise<StoredTrip[]> {
  if (!words.length) return [];
  let candidates: StoredTrip[];
  if (storeMode() === 'postgres') {
    const params = words.map((w) => `%${w}%`);
    const conds = params.map((_, i) => `search LIKE $${i + 1}`).join(' OR ');
    const r = await (await pool()).query<TripRow>(
      `SELECT * FROM fj_trips WHERE visibility = 'public' AND NOT hidden AND (${conds})
       ORDER BY reuse_count DESC, updated_at DESC LIMIT 60`,
      params
    );
    candidates = r.rows.map(tripFromRow);
  } else {
    candidates = Object.values((await readDoc()).trips).filter((t) => t.visibility === 'public' && !t.hidden);
  }
  return candidates
    .map((t) => ({ t, score: suggestScore(t.plan, words) }))
    .filter((x) => x.score >= 3)
    .sort((a, b) => b.score - a.score || b.t.reuseCount - a.t.reuseCount || b.t.updatedAt.localeCompare(a.t.updatedAt))
    .slice(0, limit)
    .map((x) => x.t);
}

// Destinations with public plans, for hub pages and the sitemap.
export async function listDestinations(limit = 300): Promise<DestinationCount[]> {
  if (storeMode() === 'postgres') {
    const r = await (await pool()).query<{ plan: TripPlan }>(
      `SELECT plan FROM fj_trips WHERE visibility = 'public' AND NOT hidden ORDER BY updated_at DESC LIMIT 5000`
    );
    return countDestinations(r.rows.map((x) => x.plan)).slice(0, limit);
  }
  const trips = Object.values((await readDoc()).trips).filter((t) => t.visibility === 'public' && !t.hidden);
  return countDestinations(trips.map((t) => t.plan)).slice(0, limit);
}

// Public trips for the sitemap (id + last change).
export async function listPublicIds(limit = 20000): Promise<{ id: string; updatedAt: string; plan: TripPlan }[]> {
  if (storeMode() === 'postgres') {
    const r = await (await pool()).query<{ id: string; updated_at: Date; plan: TripPlan }>(
      `SELECT id, updated_at, plan FROM fj_trips WHERE visibility = 'public' AND NOT hidden ORDER BY updated_at DESC LIMIT $1`,
      [limit]
    );
    return r.rows.map((x) => ({ id: x.id, updatedAt: new Date(x.updated_at).toISOString(), plan: x.plan }));
  }
  return Object.values((await readDoc()).trips)
    .filter((t) => t.visibility === 'public' && !t.hidden)
    .map((t) => ({ id: t.id, updatedAt: t.updatedAt, plan: t.plan }));
}

// A traveler who planned signed out and then signs in keeps their trips:
// everything saved under the browser cookie moves to the account.
export async function claimTrips(fromOwner: string, toOwner: string): Promise<number> {
  if (fromOwner === toOwner) return 0;
  if (storeMode() === 'postgres') {
    const db = await pool();
    const r = await db.query('UPDATE fj_trips SET owner_id = $2 WHERE owner_id = $1', [fromOwner, toOwner]);
    await db.query(
      `UPDATE fj_trip_reviews SET author_id = $2 WHERE author_id = $1
       AND NOT EXISTS (SELECT 1 FROM fj_trip_reviews x WHERE x.author_id = $2 AND x.trip_id = fj_trip_reviews.trip_id)`,
      [fromOwner, toOwner]
    );
    return r.rowCount ?? 0;
  }
  const doc = await readDoc();
  let n = 0;
  for (const t of Object.values(doc.trips)) if (t.ownerId === fromOwner) (t.ownerId = toOwner), n++;
  for (const r of Object.values(doc.reviews)) if (r.authorId === fromOwner) r.authorId = toOwner;
  if (n) await writeJsonFile(LIBRARY_FILE, doc);
  return n;
}

// ---- paid API usage meter (Dec 18, 2026) -------------------------------
// A durable count of billable units per source and period ("all" for a
// lifetime allowance, "2026-12" for a month), so a cost cap survives
// restarts and deploys. Postgres when configured, else a JSON file.

const USAGE_FILE = path.join(DATA_DIR, 'api-usage.json');

export async function usageGet(source: string, periods: string[]): Promise<Record<string, number>> {
  const out: Record<string, number> = Object.fromEntries(periods.map((p) => [p, 0]));
  if (storeMode() === 'postgres') {
    const db = await pool();
    const r = await db.query('SELECT period, units FROM fj_api_usage WHERE source = $1 AND period = ANY($2)', [source, periods]);
    for (const row of r.rows as { period: string; units: number }[]) out[row.period] = Number(row.units) || 0;
    return out;
  }
  const doc = await readJsonFile<Record<string, number>>(USAGE_FILE, {});
  for (const p of periods) out[p] = doc[`${source}|${p}`] ?? 0;
  return out;
}

export async function usageAdd(source: string, periods: string[], units: number): Promise<void> {
  if (!(units > 0)) return;
  if (storeMode() === 'postgres') {
    const db = await pool();
    for (const p of periods) {
      await db.query(
        'INSERT INTO fj_api_usage (source, period, units) VALUES ($1, $2, $3) ON CONFLICT (source, period) DO UPDATE SET units = fj_api_usage.units + $3',
        [source, p, units]
      );
    }
    return;
  }
  const doc = await readJsonFile<Record<string, number>>(USAGE_FILE, {});
  for (const p of periods) doc[`${source}|${p}`] = (doc[`${source}|${p}`] ?? 0) + units;
  await writeJsonFile(USAGE_FILE, doc);
}
