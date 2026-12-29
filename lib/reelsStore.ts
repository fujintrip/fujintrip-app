// Server-only store for reel posts.
// Postgres (table fj_reel_posts, lib/db.ts) when DATABASE_URL is set, so
// posts survive a redeploy (Dec 29, 2026). Without it (local dev,
// tests) posts live in data/reels.json, which a redeploy wipes.
import fs from 'fs';
import path from 'path';
import { randomBytes } from 'crypto';
import { DATA_DIR, readJsonFile, writeJsonFile, uploadIdsStored } from './serverStore';
import { dbConfigured, storePool } from './db';
import type { ReelMedia, ReelPost } from './reels';
import { REELS_SEED } from './reelsSeed';

const POSTS_FILE = path.join(DATA_DIR, 'reels.json');

export type PostsDoc = { posts: ReelPost[] };

export async function listPosts(): Promise<ReelPost[]> {
  // UX direction round 2 (Nov 21 2026 — P0-6d) + roadmap F3: the
  // checked-in seed is ALWAYS merged in by id. A data file that
  // exists because ANY post was created — even one still in review —
  // used to hide the seed entirely, so the community shelf went empty
  // the moment the first reel was submitted and the homepage section
  // vanished with it. The file version still wins on collision: a
  // seed post that was deleted or sent back to review stays deleted
  // or under review — the seed never resurrects a moderated post.
  // And a seed-id post whose media is a dead local-dev upload falls
  // back to the seed's own media (data/uploads is wiped on deploy,
  // so a /api/reels/media/… URL 404s on a fresh deploy and the reel
  // would render as a grey tile instead of its photo).
  const posts = await storedPosts();
  const localIds = posts
    .flatMap((p) => p.media)
    .filter((m) => m.url.startsWith('/api/reels/media/'))
    .map((m) => m.url.slice('/api/reels/media/'.length));
  const alive = localIds.length ? await uploadIdsStored(localIds) : new Set<string>();
  const seen = new Set<string>();
  const merged: ReelPost[] = [];
  for (const post of posts) {
    if (seen.has(post.id)) continue;
    seen.add(post.id);
    const seed = REELS_SEED.find((s) => s.id === post.id);
    merged.push(seed ? { ...post, media: seedMediaFor(post, seed, alive) } : post);
  }
  for (const seed of REELS_SEED) {
    if (!seen.has(seed.id)) merged.push(seed);
  }
  return merged;
}

// The seed post's media: the file version's media is kept when it is
// a durable URL (the seed's own Unsplash photo, a Spaces URL). A
// local-dev upload URL (/api/reels/media/…) whose file is gone from
// this server falls back to the seed's media, so the reel keeps its
// photo instead of a grey tile.
function seedMediaFor(post: ReelPost, seed: ReelPost, alive: Set<string>): ReelMedia[] {
  if (post.media.length === 0) return seed.media;
  const local = post.media.filter((m) => m.url.startsWith('/api/reels/media/'));
  if (local.length === 0) return post.media;
  const dead = local.some((m) => !alive.has(m.url.slice('/api/reels/media/'.length)));
  return dead ? seed.media : post.media;
}

// The posts that were written (not the seed), oldest first.
async function storedPosts(): Promise<ReelPost[]> {
  if (dbConfigured()) {
    const res = await (await storePool()).query('SELECT post FROM fj_reel_posts ORDER BY created_at, id');
    return res.rows.map((r: { post: ReelPost }) => r.post);
  }
  const filePosts = fs.existsSync(POSTS_FILE)
    ? (await readJsonFile<PostsDoc>(POSTS_FILE, { posts: [] })).posts
    : [];
  return Array.isArray(filePosts) ? filePosts : [];
}

export async function getPost(id: string): Promise<ReelPost | null> {
  const posts = await listPosts();
  return posts.find((p) => p.id === id) ?? null;
}

export async function savePost(post: ReelPost): Promise<ReelPost> {
  if (dbConfigured()) {
    await (await storePool()).query(
      `INSERT INTO fj_reel_posts (id, post) VALUES ($1, $2::jsonb)
       ON CONFLICT (id) DO UPDATE SET post = EXCLUDED.post, updated_at = now()`,
      [post.id, JSON.stringify(post)]
    );
    return post;
  }
  const posts = await listPosts();
  const idx = posts.findIndex((p) => p.id === post.id);
  if (idx >= 0) posts[idx] = post;
  else posts.push(post);
  await writeJsonFile(POSTS_FILE, { posts });
  return post;
}

export async function deletePost(id: string): Promise<boolean> {
  if (dbConfigured()) {
    const res = await (await storePool()).query('DELETE FROM fj_reel_posts WHERE id = $1', [id]);
    return (res.rowCount ?? 0) > 0;
  }
  const posts = await listPosts();
  const next = posts.filter((p) => p.id !== id);
  if (next.length === posts.length) return false;
  await writeJsonFile(POSTS_FILE, { posts: next });
  return true;
}

export function newPostId(): string {
  return `reel_${Date.now().toString(36)}${randomBytes(4).toString('hex')}`;
}
