// Server-only file store (Next.js route handlers + server components).
//
// Fujin has no database layer yet — the Managed Postgres cluster
// exists on DigitalOcean but the app has never used it (DATABASE_URL is
// bound, unused in code). Until accounts + Postgres land (see
// files/plan-sync-design.md and files/reels-design.md), server-persisted
// data (reel posts, plan-share snapshots, uploaded media) lives in JSON
// files under data/ — gitignored, created on demand.
//
// HONEST LIMIT, stated here and in the design docs: the App Platform
// container filesystem is EPHEMERAL. A redeploy wipes data/. Posts and
// share links made on the live site do not survive a deploy. This store
// is the dev + verification path and the shape of the real one — the
// Postgres replacement keeps the same function signatures.
//
// Dec 29, 2026: uploaded media goes to Postgres (fj_uploads, lib/db.ts)
// when DATABASE_URL is set; reels and plan shares moved there too (see
// lib/reelsStore and lib/planShareStore). The files below remain the
// local-dev path.
import { promises as fs } from 'fs';
import path from 'path';
import { dbConfigured, storePool } from './db';

export const DATA_DIR = path.join(process.cwd(), 'data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

async function ensureDir(dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
}

export async function readJsonFile<T>(file: string, fallback: T): Promise<T> {
  try {
    const raw = await fs.readFile(file, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

// Writes are serialized through one promise chain per process so two
// concurrent posts cannot overwrite each other's file.
let writeQueue: Promise<unknown> = Promise.resolve();

export function writeJsonFile(file: string, value: unknown): Promise<void> {
  const run = writeQueue.then(async () => {
    await ensureDir(path.dirname(file));
    await fs.writeFile(file, JSON.stringify(value, null, 2), 'utf8');
  });
  writeQueue = run.catch(() => {});
  return run;
}

export async function readUploadFile(id: string): Promise<{ buffer: Buffer; mime: string } | null> {
  if (dbConfigured()) {
    const res = await (await storePool()).query('SELECT mime, data FROM fj_uploads WHERE id = $1', [id]);
    if (!res.rows.length) return null;
    return { buffer: Buffer.from(res.rows[0].data as Buffer), mime: String(res.rows[0].mime) };
  }
  const meta = await readJsonFile<Record<string, { mime: string; ext: string }>>(
    path.join(UPLOADS_DIR, 'index.json'),
    {}
  );
  const entry = meta[id];
  if (!entry) return null;
  try {
    const buffer = await fs.readFile(path.join(UPLOADS_DIR, `${id}.${entry.ext}`));
    return { buffer, mime: entry.mime };
  } catch {
    return null;
  }
}

export async function saveUploadFile(id: string, mime: string, ext: string, buffer: Buffer): Promise<void> {
  if (dbConfigured()) {
    await (await storePool()).query(
      `INSERT INTO fj_uploads (id, mime, ext, data) VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE SET mime = EXCLUDED.mime, ext = EXCLUDED.ext, data = EXCLUDED.data`,
      [id, mime, ext, buffer]
    );
    return;
  }
  await ensureDir(UPLOADS_DIR);
  await fs.writeFile(path.join(UPLOADS_DIR, `${id}.${ext}`), buffer);
  const meta = await readJsonFile<Record<string, { mime: string; ext: string }>>(
    path.join(UPLOADS_DIR, 'index.json'),
    {}
  );
  meta[id] = { mime, ext };
  await writeJsonFile(path.join(UPLOADS_DIR, 'index.json'), meta);
}

/** Which of these upload ids are stored on this server (database or files). */
export async function uploadIdsStored(ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  if (dbConfigured()) {
    const res = await (await storePool()).query('SELECT id FROM fj_uploads WHERE id = ANY($1::text[])', [ids]);
    return new Set(res.rows.map((r: { id: string }) => r.id));
  }
  const meta = await readJsonFile<Record<string, { ext: string }>>(path.join(UPLOADS_DIR, 'index.json'), {});
  const out = new Set<string>();
  for (const id of ids) {
    const entry = meta[id];
    if (!entry) continue;
    try {
      await fs.access(path.join(UPLOADS_DIR, `${id}.${entry.ext}`));
      out.add(id);
    } catch {
      /* gone */
    }
  }
  return out;
}

// Basic anti-spam guard for unauthenticated writes (no accounts yet):
// N requests per IP per window. In-memory per process — a restart resets
// it. It is a speed bump, not abuse-proofing; the design docs say so.
const hits = new Map<string, number[]>();

export function rateLimitOk(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= limit) {
    hits.set(key, list);
    return false;
  }
  list.push(now);
  hits.set(key, list);
  return true;
}

/** Give back the latest hit on `key` (a request that failed on our side). */
export function refundRateLimit(key: string): void {
  const list = hits.get(key);
  if (list?.length) list.pop();
}

export function clientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return req.headers.get('x-real-ip') ?? 'unknown';
}
