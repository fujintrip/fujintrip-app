import { NextRequest, NextResponse } from 'next/server';
import { reviewsForRoots, suggestTrips } from '../../../../lib/tripStore';
import { destinationWords, libraryCard } from '../../../../lib/tripLibrary';

/**
 * GET /api/library/suggest?text=5 days in Lisbon on a budget
 * Ready-made plans other travelers made for the destination in the
 * visitor's message — offered before (and while) the AI plans, so a
 * visitor can open one instantly at no AI cost. Up to 3, best match first.
 */
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const words = destinationWords((req.nextUrl.searchParams.get('text') ?? '').slice(0, 300));
  try {
    const trips = await suggestTrips(words, 3);
    const reviews = await reviewsForRoots(trips.map((t) => t.id));
    return NextResponse.json({ trips: trips.map((t) => libraryCard(t, reviews.get(t.id) ?? [])) });
  } catch (e) {
    console.error('[suggest] failed', e);
    return NextResponse.json({ trips: [] });
  }
}
