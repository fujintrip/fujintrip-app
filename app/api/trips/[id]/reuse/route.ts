import { NextRequest, NextResponse } from 'next/server';
import { bumpReuse, getTrip } from '../../../../../lib/tripStore';
import { clientIp, rateLimitOk } from '../../../../../lib/serverStore';
import { currentOwner } from '../../../../../lib/owner';
import { isTripId, publicPlan } from '../../../../../lib/tripLibrary';

/**
 * POST /api/trips/:id/reuse — open a trip in the planner.
 *  - Someone else's public trip ("Use this trip, free"): returns the plan
 *    without the original traveler's departure city, and the id of the
 *    original, which the planner keeps so a later save links back to it
 *    and that traveler's review counts toward the original. The reuse
 *    counter goes up once per IP per trip per day.
 *  - The traveler's own trip (public or private): returns it as is with
 *    ownId, so saving updates the same trip.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  if (!isTripId(params.id)) return NextResponse.json({ error: 'not found' }, { status: 404 });
  // Owner first: right after sign-in this moves the browser's trips to the account.
  const { ownerId } = await currentOwner({ create: false });
  const trip = await getTrip(params.id);
  if (!trip) return NextResponse.json({ error: 'not found' }, { status: 404 });
  if (ownerId && trip.ownerId === ownerId) {
    return NextResponse.json({ plan: trip.plan, rootId: trip.forkedFrom, ownId: trip.id, visibility: trip.visibility });
  }
  if (trip.visibility !== 'public' || trip.hidden) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const root = trip.forkedFrom ?? trip.id;
  if (rateLimitOk(`reuse:${root}:${clientIp(req)}`, 1, 24 * 60 * 60 * 1000)) await bumpReuse(root);
  return NextResponse.json({ plan: publicPlan(trip.plan), rootId: root });
}
