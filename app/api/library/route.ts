import { NextRequest, NextResponse } from 'next/server';
import { listPublicTrips, reviewsForRoots } from '../../../lib/tripStore';
import { filterCards, libraryCard, parseCardFilter, parseLibrarySort, sortCards } from '../../../lib/tripLibrary';

/**
 * GET /api/library?q=lisbon&sort=top|popular|new&days=short|week|two|long&budget=budget|mid|luxury — the public trip
 * library: plans their owners chose to share (masked copies). sort=top (default) ranks by the
 * stored rating from post-trip reviews, then reuse; popular = most
 * reused; new = newest. Free to browse and reuse, no account needed.
 */
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get('q') ?? '').slice(0, 80);
  try {
    const sort = parseLibrarySort(req.nextUrl.searchParams.get('sort'));
    const filter = parseCardFilter(req.nextUrl.searchParams);
    const narrowed = Boolean(filter.days || filter.budget);
    const trips = await listPublicTrips(q, narrowed ? 200 : 60, sort);
    const reviews = await reviewsForRoots(trips.map((t) => t.id));
    const cards = filterCards(sortCards(trips.map((t) => libraryCard(t, reviews.get(t.id) ?? [])), sort), filter).slice(0, 60);
    return NextResponse.json({ trips: cards, sort });
  } catch (e) {
    console.error('[library] list failed', e);
    return NextResponse.json({ trips: [], error: 'The library is unavailable right now.' }, { status: 503 });
  }
}
