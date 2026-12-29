// Server-only store for plan-share snapshots ("Send this plan to my
// phone"). A snapshot is the plan as JSON under a short id; /plan/<id>
// opens the same Today view on another device.
//
// Postgres (table fj_plan_shares, lib/db.ts) when DATABASE_URL is set,
// so share links survive a redeploy (Dec 29, 2026). Without it, data/
// shares.json, which a redeploy wipes. A share link is a copy, not
// account sync — see files/plan-sync-design.md.
import path from 'path';
import { randomBytes } from 'crypto';
import { DATA_DIR, readJsonFile, writeJsonFile } from './serverStore';
import { dbConfigured, storePool } from './db';
import type { OfflineSnapshot } from './today';

const SHARES_FILE = path.join(DATA_DIR, 'shares.json');

export type SharesDoc = { shares: Record<string, { snapshot: OfflineSnapshot; createdAt: string }> };

export function newShareId(): string {
  // Short, URL-safe id for /plan/<id>. Collision-checked by the caller.
  return randomBytes(6).toString('base64url');
}

export async function saveShare(id: string, snapshot: OfflineSnapshot): Promise<void> {
  if (dbConfigured()) {
    await (await storePool()).query(
      `INSERT INTO fj_plan_shares (id, snapshot) VALUES ($1, $2::jsonb)
       ON CONFLICT (id) DO UPDATE SET snapshot = EXCLUDED.snapshot`,
      [id, JSON.stringify(snapshot)]
    );
    return;
  }
  const doc = await readJsonFile<SharesDoc>(SHARES_FILE, { shares: {} });
  doc.shares[id] = { snapshot, createdAt: new Date().toISOString() };
  await writeJsonFile(SHARES_FILE, doc);
}

export async function getShare(id: string): Promise<OfflineSnapshot | null> {
  if (dbConfigured()) {
    const res = await (await storePool()).query('SELECT snapshot FROM fj_plan_shares WHERE id = $1', [id]);
    return res.rows.length ? (res.rows[0].snapshot as OfflineSnapshot) : null;
  }
  const doc = await readJsonFile<SharesDoc>(SHARES_FILE, { shares: {} });
  return doc.shares[id]?.snapshot ?? null;
}
