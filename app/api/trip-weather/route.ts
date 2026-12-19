import { NextRequest, NextResponse } from 'next/server';
import { clientIp, rateLimitOk } from '../../../lib/serverStore';
import { tripWeather, type DayWeather } from '../../../lib/weather';

/**
 * POST /api/trip-weather — the forecast for each day of a plan.
 * Body: { legs: [{ lat, lng, startDate, endDate }] } (at most 6).
 * Returns { days: { [YYYY-MM-DD]: DayWeather }, attribution, disclaimer }.
 * Only dates a real forecast covers are in `days`; the rest are simply
 * absent, never a typical or guessed value.
 */
export const dynamic = 'force-dynamic';

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export async function POST(req: NextRequest) {
  const headers = { 'Cache-Control': 'no-store' };
  if (!rateLimitOk(`trip-weather:${clientIp(req)}`, 60, 60 * 60 * 1000)) return NextResponse.json({ days: {} }, { headers });
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const legs = (Array.isArray(body.legs) ? body.legs : [])
    .map((x) => (x && typeof x === 'object' ? (x as Record<string, unknown>) : {}))
    .filter((x) => typeof x.lat === 'number' && typeof x.lng === 'number' && ISO.test(String(x.startDate)) && ISO.test(String(x.endDate)))
    .slice(0, 6);
  const results = await Promise.all(legs.map((l) => tripWeather({ lat: l.lat as number, lng: l.lng as number, startDate: String(l.startDate), endDate: String(l.endDate) }).catch(() => null)));
  const days: Record<string, DayWeather> = {};
  let attribution: { text: string; url: string } | null = null;
  let disclaimer: string | null = null;
  for (const r of results) {
    if (r?.state !== 'ok') continue;
    attribution = r.attribution;
    disclaimer = r.disclaimer;
    // On a travel day two cities cover the same date: the city you arrive in wins.
    for (const d of r.days) days[d.date] = d;
  }
  return NextResponse.json({ days, attribution, disclaimer }, { headers });
}
