import { NextResponse } from 'next/server';
import { currentOwner } from '../../../../lib/owner';
import { deleteTrip, getTrip, reviewOf, reviewsForRoots } from '../../../../lib/tripStore';
import { isPublicReview, isReviewDue, isTripId, publicPlan, reviewStats, shownAuthor } from '../../../../lib/tripLibrary';

/**
 * GET /api/trips/:id — one trip. Public trips are readable by anyone
 * (that is the free library); private trips only by their owner.
 * DELETE /api/trips/:id — owner only.
 */
export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  if (!isTripId(params.id)) return NextResponse.json({ error: 'not found' }, { status: 404 });
  // Owner first: right after sign-in this moves the browser's trips to the account.
  const { ownerId } = await currentOwner({ create: false });
  const trip = await getTrip(params.id);
  const isOwner = Boolean(trip && ownerId && trip.ownerId === ownerId);
  if (!trip || (!isOwner && (trip.visibility !== 'public' || trip.hidden))) {
    return NextResponse.json({ error: 'not found' }, { status: 404 });
  }
  const root = trip.forkedFrom ?? trip.id;
  const reviews = (await reviewsForRoots([root])).get(root) ?? [];
  const mine = isOwner && ownerId ? await reviewOf(trip.id, ownerId) : null;
  return NextResponse.json({
    trip: {
      id: trip.id,
      plan: isOwner ? trip.plan : publicPlan(trip.plan),
      visibility: trip.visibility,
      authorName: shownAuthor(trip.authorName),
      reuseCount: trip.reuseCount,
      forkedFrom: trip.forkedFrom,
      updatedAt: trip.updatedAt,
    },
    isOwner,
    reviewDue: isOwner && isReviewDue(trip.plan) && !mine,
    stats: reviewStats(reviews),
    reviews: reviews.filter(isPublicReview).map((r) => ({
      id: r.id,
      authorName: shownAuthor(r.authorName),
      overall: r.overall,
      asPlanned: r.asPlanned,
      budget: r.budget,
      actualSpendUsd: r.actualSpendUsd,
      highlight: r.highlight,
      change: r.change,
      reused: r.tripId !== root,
      createdAt: r.createdAt,
    })),
  });
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const { ownerId } = await currentOwner({ create: false });
  if (!ownerId || !isTripId(params.id)) return NextResponse.json({ ok: false }, { status: 404 });
  return NextResponse.json({ ok: await deleteTrip(params.id, ownerId) });
}
