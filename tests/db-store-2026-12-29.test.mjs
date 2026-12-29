// Reels, plan shares and uploaded media in Postgres (Dec 29, 2026).
// Runs against a real Postgres when FUJIN_TEST_DATABASE_URL is set;
// the source checks below always run.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const PG = process.env.FUJIN_TEST_DATABASE_URL;

test('the stores take the database path when DATABASE_URL is set', () => {
  for (const f of ['lib/reelsStore.ts', 'lib/planShareStore.ts', 'lib/serverStore.ts']) {
    const src = readFileSync(f, 'utf8');
    assert.match(src, /dbConfigured\(\)/, f);
    assert.match(src, /storePool\(\)/, f);
  }
  const sql = readFileSync('db/2026-12-29_reels_shares_media.sql', 'utf8');
  for (const t of ['fj_reel_posts', 'fj_plan_shares', 'fj_uploads']) assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS ${t}`));
  assert.doesNotMatch(sql, /DROP|ALTER|DELETE|TRUNCATE/i, 'additive only');
});

test('visitors no longer read that posts and links vanish on redeploy', () => {
  assert.doesNotMatch(readFileSync('components/CommunityPage.tsx', 'utf8'), /survive a redeploy|keyword filter/);
  assert.doesNotMatch(readFileSync('components/TodayView.tsx', 'utf8'), /survive a redeploy/);
});

test('reels, shares and media round-trip through Postgres', { skip: !PG && 'FUJIN_TEST_DATABASE_URL not set' }, async () => {
  process.env.DATABASE_URL = PG;
  const db = await import('../lib/db.ts');
  const pool = await db.storePool();
  await pool.query('TRUNCATE fj_reel_posts, fj_plan_shares, fj_uploads');
  const reels = await import('../lib/reelsStore.ts');
  const shares = await import('../lib/planShareStore.ts');
  const store = await import('../lib/serverStore.ts');
  const { REELS_SEED } = await import('../lib/reelsSeed.ts');

  // Uploads
  await store.saveUploadFile('u1', 'image/jpeg', 'jpg', Buffer.from([1, 2, 3]));
  const up = await store.readUploadFile('u1');
  assert.deepEqual([...up.buffer], [1, 2, 3]);
  assert.equal(up.mime, 'image/jpeg');
  assert.equal(await store.readUploadFile('nope'), null);
  assert.deepEqual([...(await store.uploadIdsStored(['u1', 'nope']))], ['u1']);

  // Reels: seed still shows, a new post is stored, updated and deleted
  const before = await reels.listPosts();
  assert.equal(before.length, REELS_SEED.length);
  const base = before[0];
  const post = { ...base, id: reels.newPostId(), media: [{ ...base.media[0], url: '/api/reels/media/u1' }] };
  await reels.savePost(post);
  assert.equal((await reels.getPost(post.id)).id, post.id);
  await reels.savePost({ ...post, caption: 'changed' });
  assert.equal((await reels.getPost(post.id)).caption, 'changed');
  assert.equal((await reels.listPosts()).length, REELS_SEED.length + 1);
  assert.equal(await reels.deletePost(post.id), true);
  assert.equal(await reels.deletePost(post.id), false);

  // A seed post with dead local media falls back to the seed's photo
  if (REELS_SEED.length) {
    const seed = REELS_SEED[0];
    await reels.savePost({ ...seed, media: [{ ...seed.media[0], url: '/api/reels/media/gone' }] });
    assert.deepEqual((await reels.getPost(seed.id)).media, seed.media);
  }

  // Plan shares
  const id = shares.newShareId();
  await shares.saveShare(id, { title: 'Lisbon' });
  assert.deepEqual(await shares.getShare(id), { title: 'Lisbon' });
  assert.equal(await shares.getShare('missing'), null);

  // A second pool (a new deploy) still sees the data
  await db.closeStorePool();
  assert.deepEqual(await shares.getShare(id), { title: 'Lisbon' });
  await pool.query('TRUNCATE fj_reel_posts, fj_plan_shares, fj_uploads').catch(() => {});
});

after(async () => {
  if (PG) await (await import('../lib/db.ts')).closeStorePool();
});
