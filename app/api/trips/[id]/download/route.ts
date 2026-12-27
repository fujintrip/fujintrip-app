import { NextResponse } from 'next/server';
import { authConfigured, currentOwner, signedInUserId } from '../../../../../lib/owner';
import { getTrip } from '../../../../../lib/tripStore';
import { isTripId, viewTrip } from '../../../../../lib/tripLibrary';
import { downloadAccess, downloadFileName, planToPdf } from '../../../../../lib/planDownload';
import { affiliatesFromEnv } from '../../../../../lib/affiliateEnv';
import { SITE_URL } from '../../../../../lib/routePages';
import { pdfPhotos } from '../../../../../lib/pdfPhotos';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * GET /api/trips/:id/download — the traveller's OWN saved plan as a PDF
 * (Dec 16, 2026: PDF, not HTML/JSON), with every "Book it" partner link
 * clickable. Always needs a signed-in account: where sign-in can't work
 * (the preview with production keys) there is no PDF, never a free one.
 * Your own plans, and plans their travelers shared in the library
 * (public version), can be downloaded; private plans of others 404.
 */
export const dynamic = 'force-dynamic';

export async function GET(req: Request, { params }: { params: { id: string } }) {
  if (!isTripId(params.id)) return NextResponse.json({ error: 'not found' }, { status: 404 });
  // Owner first: right after sign-in this moves the browser's trips to the account.
  const { ownerId } = await currentOwner({ create: false });
  const trip = await getTrip(params.id);
  if (!trip) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const auth = authConfigured();
  const signedIn = auth && Boolean(await signedInUserId());
  // Owner: the whole plan. Anyone else: the masked copy of a public plan, or 404.
  const view = viewTrip(trip, ownerId);
  if (!view) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const isOwner = view.isOwner;
  const isPublic = trip.visibility === 'public' && !trip.hidden;
  const access = downloadAccess({ isOwner, authConfigured: auth, signedIn, isPublic });
  if (access.kind === 'sign_in') {
    // A link opened in the browser goes to sign-in, and comes back for the PDF.
    if ((req.headers.get('accept') ?? '').includes('text/html')) {
      return new NextResponse(null, { status: 303, headers: { Location: `/sign-in?redirect_url=${encodeURIComponent(`/?pdf=${params.id}`)}`, 'Cache-Control': 'no-store' } });
    }
    return NextResponse.json({ error: 'Sign in to download your plan — it’s free.', signIn: true }, { status: 401 });
  }
  if (access.kind !== 'free') return NextResponse.json({ error: 'This plan can’t be downloaded.' }, { status: 403 });
  // Someone else's shared plan: the masked public version.
  const plan = view.plan;
  // Licensed photos only (Wikimedia Commons, credited); skipped if slow.
  const media = await pdfPhotos(plan).catch(() => ({ cover: null, photos: {} }));
  // The emblem from the site's own files (no network); the PDF goes out without it if it can't be read.
  const emblem = await readFile(join(process.cwd(), 'public', 'brand', 'logo-480.jpg')).then((b) => new Uint8Array(b)).catch(() => null);
  const pdf = planToPdf(plan, affiliatesFromEnv(), { pageUrl: trip.visibility === 'public' ? `${SITE_URL}/trips/${trip.id}` : undefined, ...media, emblem });
  return new NextResponse(Buffer.from(pdf), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${downloadFileName(plan)}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
