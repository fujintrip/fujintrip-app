import { NextRequest, NextResponse } from 'next/server';
import { listPublicTrips, reviewsForRoots } from '../../../lib/tripStore';
import { libraryCard, parseLibrarySort, sortCards } from '../../../lib/tripLibrary';

/**
 * GET /api/library?q=lisbon&sort=top|popular|new — the public trip
 * library: plans shared anonymously. sort=top (default) ranks by the
 * stored rating from post-trip reviews, then reuse; popular = most
 * reused; new = newest. Free to browse and reuse, no account needed.
 */
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get('q') ?? '').slice(0, 80);
  try {
    const sort = parseLibrarySort(req.nextUrl.searchParams.get('sort'));
    const trips = await listPublicTrips(q, 60, sort);
    const reviews = await reviewsForRoots(trips.map((t) => t.id));
    const cards = sortCards(trips.map((t) => libraryCard(t, reviews.get(t.id) ?? [])), sort).slice(0, 60);
    return NextResponse.json({ trips: cards, sort });
  } catch (e) {
    console.error('[library] list failed', e);
    return NextResponse.json({ trips: [], error: 'The library is unavailable right now.' }, { status: 503 });
  }
}
