import { NextRequest, NextResponse } from 'next/server';
import { currentOwner } from '../../../lib/owner';
import { clientIp, rateLimitOk } from '../../../lib/serverStore';
import { NotOwnerError, listOwnerTrips, reviewOf, saveTrip } from '../../../lib/tripStore';
import { cleanDisplayName, isReviewDue, isTripId, planFromBody } from '../../../lib/tripLibrary';

/**
 * /api/trips — the traveler's own saved trips (Dec 12, 2026).
 *
 * GET  → { trips: [{ id, title, startDate, endDate, visibility, reuseCount, reviewDue, reviewed, updatedAt }] }
 * POST { id?, plan, visibility: 'private'|'public', authorName?, forkedFrom? }
 *      → { trip: { id, visibility } }  (id given and owned → updated)
 * 401 { signup: true } when sign-in is set up and the traveler is signed out.
 */
export const dynamic = 'force-dynamic';

export async function GET() {
  const { ownerId, needsSignIn } = await currentOwner({ create: false });
  if (!ownerId) return NextResponse.json({ trips: [], signup: needsSignIn });
  const trips = await listOwnerTrips(ownerId);
  const out = await Promise.all(
    trips.map(async (t) => {
      const due = isReviewDue(t.plan);
      const reviewed = due ? Boolean(await reviewOf(t.id, ownerId)) : false;
      return {
        id: t.id,
        title: t.plan.title,
        cities: t.plan.stops.map((s) => s.city),
        startDate: t.plan.startDate,
        endDate: t.plan.endDate,
        visibility: t.visibility,
        reuseCount: t.reuseCount,
        forkedFrom: t.forkedFrom,
        reviewDue: due && !reviewed,
        reviewed,
        updatedAt: t.updatedAt,
      };
    })
  );
  return NextResponse.json({ trips: out });
}

export async function POST(req: NextRequest) {
  if (!rateLimitOk(`trips-save:${clientIp(req)}`, 60, 60 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many saves this hour — try again shortly.' }, { status: 429 });
  }
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const plan = planFromBody(body.plan);
  if (!plan) return NextResponse.json({ error: 'That plan is incomplete.' }, { status: 400 });
  const { ownerId, needsSignIn } = await currentOwner({ create: true, allowAnon: true });
  if (!ownerId) return NextResponse.json({ error: 'Sign up free to save trips.', signup: needsSignIn }, { status: 401 });
  try {
    const trip = await saveTrip({
      id: isTripId(body.id) ? body.id : null,
      ownerId,
      plan,
      visibility: body.visibility === 'public' ? 'public' : 'private',
      authorName: cleanDisplayName(body.authorName),
      forkedFrom: isTripId(body.forkedFrom) ? body.forkedFrom : null,
    });
    return NextResponse.json({ trip: { id: trip.id, visibility: trip.visibility } });
  } catch (e) {
    if (e instanceof NotOwnerError) return NextResponse.json({ error: 'You can only change your own trips.' }, { status: 403 });
    console.error('[trips] save failed', e);
    return NextResponse.json({ error: 'Saving failed — please try again.' }, { status: 500 });
  }
}
