import { NextRequest, NextResponse } from 'next/server';
import { clientIp, rateLimitOk } from '../../../lib/serverStore';
import { tripadvisorEnabled, tripadvisorLastLookup, tripadvisorPlace, type TaCategory } from '../../../lib/tripadvisor';

/**
 * Tripadvisor fold-out (Terra), on demand only.
 * GET  → { on, last } — whether the fold-out is offered at all (key present AND
 *        TRIPADVISOR_FOLDOUT=on; off by default, see lib/tripadvisor.ts),
 *        and the last lookup's state + reason (to explain an empty box).
 * POST { name, city, category, planKey } → { place } or { place: null }.
 * Never cached (Terra caching policy); the key stays on the server; a
 * failure, a cap or no match is just { place: null } — the page hides
 * the block.
 */
export const dynamic = 'force-dynamic';

const CATEGORIES: TaCategory[] = ['RESTAURANT', 'ATTRACTION', 'HOTEL'];
const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };

export async function GET() {
  // last: the latest lookup's state and reason (no key, no content).
  return NextResponse.json({ on: tripadvisorEnabled(), last: tripadvisorLastLookup() }, { headers });
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const str = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
  const name = str(body.name, 120);
  const city = str(body.city, 80);
  const category = (CATEGORIES as string[]).includes(body.category as string) ? (body.category as TaCategory) : null;
  if (!name || !category) return NextResponse.json({ place: null }, { headers });
  // 20 fold-outs an hour per visitor, on top of the plan and monthly caps.
  if (!rateLimitOk(`tripadvisor:${clientIp(req)}`, 20, 60 * 60 * 1000)) return NextResponse.json({ place: null }, { headers });
  const r = await tripadvisorPlace({ name, city, category, planKey: str(body.planKey, 80) || clientIp(req) });
  if (r.state !== 'ok') {
    if (r.state !== 'not_found' && r.state !== 'not_configured') console.warn('[tripadvisor]', r.state, r.reason);
    return NextResponse.json({ place: null }, { headers });
  }
  return NextResponse.json({ place: r.place }, { headers });
}
