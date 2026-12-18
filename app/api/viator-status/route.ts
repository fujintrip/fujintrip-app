import { NextRequest, NextResponse } from 'next/server';
import { clientIp, rateLimitOk } from '../../../lib/serverStore';
import { viatorDiagnose } from '../../../lib/viator';

/**
 * GET /api/viator-status — why Viator does or doesn't answer (Dec 18,
 * 2026). Never the key: only its shape (length, UUID-like, stray
 * characters) and the HTTP status production and the sandbox each give
 * to one destination lookup. Cached 5 minutes; rate limited.
 */
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
  if (!rateLimitOk(`viator-status:${clientIp(req)}`, 12, 60 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many checks this hour.' }, { status: 429, headers });
  }
  return NextResponse.json(await viatorDiagnose(), { headers });
}
