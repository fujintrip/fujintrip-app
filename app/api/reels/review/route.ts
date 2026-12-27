import { NextRequest, NextResponse } from 'next/server';
import { getPost, listPosts, savePost } from '../../../../lib/reelsStore';
import { MOD_CLOSED_MESSAGE, MOD_DENIED_MESSAGE, reelsModAuth } from '../../../../lib/reelsModAuth';

/**
 * GET /api/reels/review — the human moderation queue (community round,
 * design §6): posts waiting for a human (pending_review from the
 * keyword filter, under_review from reports) plus their report counts.
 *
 * POST /api/reels/review — one review action:
 * { id, action: 'approve_feed' | 'approve_strip' | 'reject' }.
 * 'approve_strip' is the only way a post reaches the trip-card strip.
 *
 * Auth (lib/reelsModAuth.ts): both GET and POST need REELS_MOD_TOKEN,
 * sent as x-reels-mod-token. With the token unset, a production build
 * (preview and live) refuses with 403 (DigitalOcean swaps a 503 body for
 * its own outage page, Dec 27 2026); only local development stays
 * open, labelled auth: 'not_configured'. Every action is written onto
 * the post's moderationNote, so the queue keeps its own audit trail.
 */
const ACTIONS = ['approve_feed', 'approve_strip', 'reject'] as const;

function gate(req: NextRequest): NextResponse | null {
  const auth = reelsModAuth(req.headers.get('x-reels-mod-token'), process.env.REELS_MOD_TOKEN, process.env.NODE_ENV);
  if (auth === 'closed') return NextResponse.json({ message: MOD_CLOSED_MESSAGE, auth: 'not_configured' }, { status: 403 });
  if (auth === 'denied') return NextResponse.json({ message: MOD_DENIED_MESSAGE, auth: 'token' }, { status: 401 });
  return null;
}

export async function GET(req: NextRequest) {
  const blocked = gate(req);
  if (blocked) return blocked;
  const posts = await listPosts();
  const queue = posts
    .filter((p) => p.moderation === 'pending_review' || p.moderation === 'under_review')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((p) => ({
      id: p.id,
      createdAt: p.createdAt,
      author: p.author,
      destination: p.destination,
      routeLine: p.routeLine,
      caption: p.caption,
      verified: p.verified,
      moderation: p.moderation,
      moderationNote: p.moderationNote,
      reports: p.reports,
      media: p.media.map((m) => ({ id: m.id, kind: m.kind, url: m.url, alt: m.alt })),
    }));
  return NextResponse.json({
    queue,
    auth: process.env.REELS_MOD_TOKEN ? 'token' : 'not_configured — set REELS_MOD_TOKEN before public launch',
  });
}

export async function POST(req: NextRequest) {
  const blocked = gate(req);
  if (blocked) return blocked;
  const token = process.env.REELS_MOD_TOKEN;
  const body = await req.json().catch(() => ({}));
  const raw = body as Record<string, unknown>;
  const id = typeof raw.id === 'string' ? raw.id : '';
  const action = typeof raw.action === 'string' ? raw.action : '';
  if (!id || !(ACTIONS as readonly string[]).includes(action)) {
    return NextResponse.json({ message: 'Give a post id and an action: approve_feed, approve_strip or reject.' }, { status: 400 });
  }
  const post = await getPost(id);
  if (!post) return NextResponse.json({ message: 'No post with that id.' }, { status: 404 });
  if (post.moderation === 'removed') return NextResponse.json({ message: 'This post was removed by its traveler.' }, { status: 410 });
  if (action === 'approve_feed') {
    post.moderation = 'published';
    post.moderationNote = 'Approved for the feed by a human review.';
  } else if (action === 'approve_strip') {
    if (!post.verified) {
      return NextResponse.json({ message: 'Only posts on a verified trip can go on the trip-card strip.' }, { status: 400 });
    }
    post.moderation = 'strip';
    post.moderationNote = 'Approved for the trip-card strip by a human review.';
  } else {
    post.moderation = 'rejected';
    post.moderationNote = 'Rejected by a human review — it never appears in the feed.';
  }
  await savePost(post);
  return NextResponse.json({
    id: post.id,
    moderation: post.moderation,
    auth: token ? 'token' : 'not_configured',
  });
}
