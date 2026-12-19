import { NextRequest, NextResponse } from 'next/server';
import { clientIp, rateLimitOk } from '../../../lib/serverStore';
import { placeCard, type CardKind } from '../../../lib/placeCards';

/**
 * POST /api/place-cards — photos and ratings for the choice cards.
 * Body: { items: [{ name, city, kind }] } (at most 4; up to 12
 * when they are all plain places, which only look up licensed photos).
 * Returns { cards: { [name]: PlaceCard } }. Keys stay on the server;
 * results are not cached (Tripadvisor and Google terms).
 */
export const dynamic = 'force-dynamic';

const KINDS: CardKind[] = ['flight', 'stay', 'activity', 'restaurant', 'transfer', 'ground', 'cruise', 'place', 'idea'];

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const items = (Array.isArray(body.items) ? body.items : [])
    .map((x) => (x && typeof x === 'object' ? (x as Record<string, unknown>) : {}))
    .map((x) => ({
      name: typeof x.name === 'string' ? x.name.trim().slice(0, 100) : '',
      city: typeof x.city === 'string' ? x.city.trim().slice(0, 80) : '',
      kind: (KINDS as string[]).includes(x.kind as string) ? (x.kind as CardKind) : 'idea',
    }))
    .filter((x) => x.name)
    .slice(0, 12)
    // Only plain places (free, licensed photos) may come in a longer list;
    // anything that can spend a paid lookup stays at four.
    .filter((x, i, all) => x.kind === 'place' || all.slice(0, i).filter((y) => y.kind !== 'place').length < 4);
  const headers = { 'Cache-Control': 'no-store' };
  if (!items.length) return NextResponse.json({ cards: {} }, { headers });
  if (!rateLimitOk(`place-cards:${clientIp(req)}`, 40, 60 * 60 * 1000)) {
    return NextResponse.json({ cards: {}, reason: 'rate_limited' }, { headers });
  }
  const cards = await Promise.all(items.map((i) => placeCard(i).catch(() => null)));
  return NextResponse.json({ cards: Object.fromEntries(items.map((i, k) => [i.name, cards[k]])) }, { headers });
}
