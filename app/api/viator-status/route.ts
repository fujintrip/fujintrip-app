import { NextRequest, NextResponse } from 'next/server';
import { clientIp, rateLimitOk } from '../../../lib/serverStore';
import { viatorHealth } from '../../../lib/viator';

/**
 * GET /api/viator-status — { present, lastResult, checkedAt }: is there a
 * key, and the class of the last result (ok, auth_refused, sandbox_key,
 * wrong_pid, timeout…). Nothing about the key itself. The check behind it
 * is cached 5 minutes; rate limited.
 */
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
  if (!rateLimitOk(`viator-status:${clientIp(req)}`, 12, 60 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many checks this hour.' }, { status: 429, headers });
  }
  return NextResponse.json(await viatorHealth(), { headers });
}
