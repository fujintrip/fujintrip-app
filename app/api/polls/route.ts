import { NextRequest, NextResponse } from 'next/server';
import { publicPoll, validatePollInput } from '../../../lib/poll';
import { getPollStore } from '../../../lib/pollStore';
import { clientIp, rateLimitOk } from '../../../lib/serverStore';

/**
 * Group polls — Dec 6 weekly learning #1, cheap slice (Dec 9, 2026).
 *
 * POST /api/polls { action: 'create', question, context, options }
 *   -> { poll, url: '/poll/<id>', store }
 * POST /api/polls { action: 'vote', id, optionIndex, voterToken }
 *   -> { poll, store }
 * GET  /api/polls?id=<id> -> { poll, store }
 *
 * Voting needs no account: one vote per voter token (a random id in
 * the voter's browser — one vote per device, not verified identity).
 * Counts are real; voter tokens never leave the server. `store`
 * reports where the poll lives ('postgres' durable, 'file' ephemeral
 * container storage) so the fallback is never silent — see
 * lib/pollStore.ts.
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ message: 'That request could not be read.' }, { status: 400 });
  const store = await getPollStore();

  if (body.action === 'create') {
    if (!rateLimitOk(`poll-create:${clientIp(req)}`, 20, 60 * 60 * 1000)) {
      return NextResponse.json(
        { message: 'Too many polls from this address just now — try again in a little while.' },
        { status: 429 }
      );
    }
    const input = validatePollInput(body);
    if (!input) {
      return NextResponse.json(
        { message: 'A poll needs a question and 2–4 different options.' },
        { status: 400 }
      );
    }
    const poll = await store.create(input);
    return NextResponse.json({ poll: publicPoll(poll), url: `/poll/${poll.id}`, store: store.kind });
  }

  if (body.action === 'vote') {
    if (!rateLimitOk(`poll-vote:${clientIp(req)}`, 60, 60 * 60 * 1000)) {
      return NextResponse.json(
        { message: 'Too many votes from this address just now — try again in a little while.' },
        { status: 429 }
      );
    }
    const id = typeof body.id === 'string' ? body.id : '';
    const voterToken = typeof body.voterToken === 'string' ? body.voterToken.trim() : '';
    const optionIndex = body.optionIndex;
    if (!id || !voterToken || voterToken.length > 64 || typeof optionIndex !== 'number' || !Number.isInteger(optionIndex)) {
      return NextResponse.json({ message: 'That vote could not be read.' }, { status: 400 });
    }
    const poll = await store.vote(id, voterToken, optionIndex);
    if (!poll) {
      return NextResponse.json(
        { message: 'This poll link is unknown — it may predate a redeploy that cleared stored polls. Ask the traveler to share a fresh link.' },
        { status: 404 }
      );
    }
    return NextResponse.json({ poll: publicPoll(poll), store: store.kind });
  }

  return NextResponse.json({ message: 'Unknown poll action.' }, { status: 400 });
}

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id') ?? '';
  if (!id) return NextResponse.json({ message: 'Give a poll link id.' }, { status: 400 });
  const store = await getPollStore();
  const poll = await store.get(id);
  if (!poll) {
    return NextResponse.json(
      { message: 'This poll link is unknown — it may predate a redeploy that cleared stored polls. Ask the traveler to share a fresh link.' },
      { status: 404 }
    );
  }
  return NextResponse.json({ poll: publicPoll(poll), store: store.kind });
}
