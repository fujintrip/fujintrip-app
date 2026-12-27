import { NextRequest, NextResponse } from 'next/server';
import { bumpReuse, getTrip } from '../../../../../lib/tripStore';
import { clientIp, rateLimitOk } from '../../../../../lib/serverStore';
import { currentOwner } from '../../../../../lib/owner';
import { idFromSlug, reusePlan, viewTrip } from '../../../../../lib/tripLibrary';

/**
 * POST /api/trips/:id/reuse — open a trip in the planner.
 *  - Someone else's public trip ("Use this trip, free"): returns the plan
 *    and its picks without anything personal (lib/privacy.ts) and
 *    without their flights, live prices as dated estimates, and the id of the
 *    original, which the planner keeps so a later save links back to it
 *    and that traveler's review counts toward the original. The reuse
 *    counter goes up once per IP per trip per day.
 *  - The traveler's own trip (public or private): returns it as is with
 *    ownId, so saving updates the same trip.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const id = idFromSlug(params.id);
  if (!id) return NextResponse.json({ error: 'not found' }, { status: 404 });
  // Owner first: right after sign-in this moves the browser's trips to the account.
  const { ownerId } = await currentOwner({ create: false });
  const trip = await getTrip(id);
  // Owner: the whole plan. Anyone else: a private or hidden trip is 404,
  // a public one starts from the masked copy (viewTrip → planForViewer).
  const view = trip ? viewTrip(trip, ownerId) : null;
  if (!trip || !view) return NextResponse.json({ error: 'not found' }, { status: 404 });
  if (view.isOwner) {
    return NextResponse.json({ plan: trip.plan, rootId: trip.forkedFrom, ownId: trip.id, visibility: trip.visibility, ownerPrivate: trip.plan.ownerPrivate === true });
  }
  const root = trip.forkedFrom ?? trip.id;
  if (rateLimitOk(`reuse:${root}:${clientIp(req)}`, 1, 24 * 60 * 60 * 1000)) await bumpReuse(root);
  // No AI call: the masked public plan and its picks (reusePlan runs the same scrubPlan path).
  return NextResponse.json({ plan: reusePlan(trip.plan), rootId: root, checkedOn: trip.updatedAt.slice(0, 10) });
}
