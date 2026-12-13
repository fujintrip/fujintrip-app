import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import { setHidden } from '../../../../lib/tripStore';
import { isTripId } from '../../../../lib/tripLibrary';

/**
 * POST /api/admin/moderate — hide or restore a published trip or review.
 * Body: { key: STATUS_KEY, kind: 'trip'|'review', id, hidden: boolean }
 */
function keyOk(given: unknown): boolean {
  const want = (process.env.STATUS_KEY ?? '').trim();
  if (!want || typeof given !== 'string') return false;
  const a = Buffer.from(given);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (!keyOk(body.key)) return NextResponse.json({ error: 'not found' }, { status: 404 });
  const kind = body.kind === 'review' ? 'review' : body.kind === 'trip' ? 'trip' : null;
  if (!kind || !isTripId(body.id)) return NextResponse.json({ error: 'bad request' }, { status: 400 });
  return NextResponse.json({ ok: await setHidden(kind, body.id, body.hidden !== false) });
}
