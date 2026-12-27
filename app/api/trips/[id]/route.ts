import { NextResponse } from 'next/server';
import { currentOwner } from '../../../../lib/owner';
import { deleteTrip, getTrip, reviewOf, reviewsForRoots, saveShared } from '../../../../lib/tripStore';
import { idFromSlug, isPublicReview, isReviewDue, reviewStats, shownAuthor, viewTrip } from '../../../../lib/tripLibrary';

/**
 * GET /api/trips/:id — one trip. The owner gets the whole plan; anyone
 * else gets the masked public copy (viewTrip → planForViewer), and a
 * private or hidden trip is 404 for them.
 * PATCH  /api/trips/:id { visibility: 'private' | 'public' } — owner only
 *        (lib/owner.ts). decideVisibility: public only when the plan is
 *        finished and not a copy of someone else's plan. Saves
 *        visibility_set_by = 'owner' and answers { visibility } with the
 *        saved value. The older { share } body is still accepted.
 * DELETE /api/trips/:id — owner only.
 */
export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const id = idFromSlug(params.id);
  if (!id) return NextResponse.json({ error: 'not found' }, { status: 404 });
  // Owner first: right after sign-in this moves the browser's trips to the account.
  const { ownerId } = await currentOwner({ create: false });
  const trip = await getTrip(id);
  const view = trip ? viewTrip(trip, ownerId) : null;
  if (!trip || !view) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const isOwner = view.isOwner;
  const root = trip.forkedFrom ?? trip.id;
  const reviews = (await reviewsForRoots([root])).get(root) ?? [];
  const mine = isOwner && ownerId ? await reviewOf(trip.id, ownerId) : null;
  return NextResponse.json({
    trip: {
      id: trip.id,
      plan: view.plan,
      visibility: trip.visibility,
      authorName: view.authorName,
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

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const id = idFromSlug(params.id);
  const { ownerId } = await currentOwner({ create: false });
  const trip = id && ownerId ? await getTrip(id) : null;
  if (!trip || trip.ownerId !== ownerId) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { visibility?: unknown; share?: unknown };
  const requested = body.visibility ?? body.share;
  if (requested !== 'private' && requested !== 'public') return NextResponse.json({ error: 'visibility must be private or public' }, { status: 400 });
  // decideVisibility({ requested, current, isFork: Boolean(forkedFrom), finished }) runs in saveShared → decideSharing.
  const saved = await saveShared({ id: trip.id, ownerId, plan: trip.plan, share: requested, authorName: trip.authorName, forkedFrom: trip.forkedFrom });
  return NextResponse.json({ visibility: saved.visibility, trip: { id: saved.id, visibility: saved.visibility, ownerPrivate: saved.plan.ownerPrivate === true } });
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const id = idFromSlug(params.id);
  const { ownerId } = await currentOwner({ create: false });
  if (!ownerId || !id) return NextResponse.json({ ok: false }, { status: 404 });
  return NextResponse.json({ ok: await deleteTrip(id, ownerId) });
}
