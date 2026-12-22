import { NextRequest, NextResponse } from 'next/server';
import { resolveAirportCode } from '../../../lib/airportCodes';
import { fetchFareCalendar } from '../../../lib/fareCalendar';

/**
 * GET /api/fare-calendar?from=New York&to=Rome&month=2027-03
 *   (&fromIata=JFK&toIata=FCO when the place picker supplied them)
 *
 * The flight price calendar: cheapest CACHED one-way fare per day for
 * one month (Aviasales via Travelpayouts, plus Ignav searches already
 * in this server's cache), each with its source and check date, and a
 * low / typical / high band. Always 200; available:false carries an
 * honest label and no prices. Keys never leave the server.
 */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const from = (q.get('from') || '').trim().slice(0, 120);
  const to = (q.get('to') || '').trim().slice(0, 120);
  const month = (q.get('month') || '').trim();
  const originIata = from ? resolveAirportCode(from, q.get('fromIata')) : null;
  const destIata = to ? resolveAirportCode(to, q.get('toIata')) : null;
  if (!originIata || !destIata) {
    const missing = [!originIata ? from || 'the departure city' : '', !destIata ? to || 'the destination' : ''].filter(Boolean).join(' / ');
    return NextResponse.json({
      available: false,
      configured: Boolean(process.env.TRAVELPAYOUTS_TOKEN),
      originIata,
      destIata,
      month,
      days: [],
      checkedAt: new Date().toISOString().slice(0, 10),
      label: `No price calendar: ${missing} has no airport code on file (codes are never guessed). Pick it from the list.`,
      reason: 'bad-input',
    });
  }
  const result = await fetchFareCalendar({ originIata, destIata, month });
  return NextResponse.json(result, { headers: { 'Cache-Control': 'private, max-age=300' } });
}
