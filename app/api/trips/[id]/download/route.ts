import { NextResponse } from 'next/server';
import { authConfigured, currentOwner, signedInUserId } from '../../../../../lib/owner';
import { getTrip } from '../../../../../lib/tripStore';
import { isTripId } from '../../../../../lib/tripLibrary';
import { downloadAccess, downloadFileName, planToHtml } from '../../../../../lib/planDownload';
import { SITE_URL } from '../../../../../lib/routePages';

/**
 * GET /api/trips/:id/download — the traveller's OWN saved plan as one
 * self-contained HTML file (free; prints to PDF). Signed-in only when
 * sign-in is set up; other people's plans are not downloadable here
 * (the paid $2.99 download is a later design hook — lib/planDownload).
 */
export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  if (!isTripId(params.id)) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const trip = await getTrip(params.id);
  if (!trip) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const auth = authConfigured();
  const signedIn = auth ? Boolean(await signedInUserId()) : true;
  const { ownerId } = await currentOwner({ create: false });
  const access = downloadAccess({ isOwner: Boolean(ownerId && ownerId === trip.ownerId), authConfigured: auth, signedIn });
  if (access.kind === 'sign_in') {
    return NextResponse.json({ error: 'Sign in to download your plan — it’s free.', signIn: true }, { status: 401 });
  }
  if (access.kind !== 'free') {
    if (trip.visibility !== 'public' || trip.hidden) return NextResponse.json({ error: 'not found' }, { status: 404 });
    return NextResponse.json({ error: 'Only your own plans can be downloaded. Open this one on its trip page.' }, { status: 403 });
  }
  const html = planToHtml(trip.plan, { pageUrl: trip.visibility === 'public' ? `${SITE_URL}/trips/${trip.id}` : undefined });
  return new NextResponse(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Disposition': `attachment; filename="${downloadFileName(trip.plan)}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
