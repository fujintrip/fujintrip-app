import { NextRequest, NextResponse } from 'next/server';
import { currentOwner } from '../../../../../lib/owner';
import { clientIp, rateLimitOk } from '../../../../../lib/serverStore';
import { getTrip, upsertReview } from '../../../../../lib/tripStore';
import { isReviewDue, isTripId, sanitizeReview } from '../../../../../lib/tripLibrary';

/**
 * POST /api/trips/:id/review — the post-trip review. Only the traveler
 * who saved the trip can review it, and only after it ends, so every
 * published review comes from someone who took that plan. Checked for
 * links / emails / phone numbers and length; the traveler chooses
 * whether it is published. An admin can hide it later
 * (/api/admin/moderate).
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  if (!rateLimitOk(`review:${clientIp(req)}`, 20, 60 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many tries — please wait a bit.' }, { status: 429 });
  }
  if (!isTripId(params.id)) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const { ownerId, needsSignIn } = await currentOwner({ create: false });
  const trip = await getTrip(params.id);
  if (!trip) return NextResponse.json({ error: 'not found' }, { status: 404 });
  if (!ownerId || trip.ownerId !== ownerId) {
    return NextResponse.json({ error: 'Only the traveler who saved this trip can review it.', signup: needsSignIn }, { status: 403 });
  }
  if (!isReviewDue(trip.plan)) {
    return NextResponse.json({ error: 'You can review this trip once it has ended.' }, { status: 400 });
  }
  const parsed = sanitizeReview(await req.json().catch(() => ({})));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const review = await upsertReview(trip.id, ownerId, parsed.review);
  return NextResponse.json({ ok: true, published: review.publish && trip.visibility === 'public' });
}
