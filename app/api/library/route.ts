import { NextRequest, NextResponse } from 'next/server';
import { listPublicTrips, reviewsForRoots } from '../../../lib/tripStore';
import { libraryCard, rankCards } from '../../../lib/tripLibrary';

/**
 * GET /api/library?q=lisbon — the public trip library: trips travelers
 * chose to publish, ranked by their reviews, then by how often others
 * reused them. Free to browse and reuse, no account needed.
 */
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get('q') ?? '').slice(0, 80);
  try {
    const trips = await listPublicTrips(q, 60);
    const reviews = await reviewsForRoots(trips.map((t) => t.id));
    const cards = rankCards(trips.map((t) => libraryCard(t, reviews.get(t.id) ?? [])));
    return NextResponse.json({ trips: cards });
  } catch (e) {
    console.error('[library] list failed', e);
    return NextResponse.json({ trips: [], error: 'The library is unavailable right now.' }, { status: 503 });
  }
}
