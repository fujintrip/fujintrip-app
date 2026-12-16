import { NextRequest, NextResponse } from 'next/server';
import { clientIp, rateLimitOk } from '../../../lib/serverStore';
import { tripWeather, OPEN_METEO_ATTRIBUTION, type WeatherResult } from '../../../lib/weather';
import { eventsNear, type EventsResult } from '../../../lib/ticketmaster';
import { foursquareFoodNear, type NearbyResult } from '../../../lib/foursquare';
import { matchOsm, osmAround, OSM_ATTRIBUTION } from '../../../lib/overpass';
import { landmarkInfo, type WikiLandmark } from '../../../lib/wikipedia';
import { viatorSearchUrl } from '../../../lib/bookLinks';

/**
 * POST /api/day-guide — live extras for one plan day (Dec 16, 2026).
 * Body: { city, date: "YYYY-MM-DD" | null, lat, lng,
 *         parts: [{ part, landmark: { name, lat, lng } | null, anchor: { lat, lng } | null }] }
 * Returns weather for the date, events that date, and per part: the
 * landmark's Wikipedia text/photo (author + licence), OSM opening hours /
 * website, a Viator tickets search link, and restaurants near it —
 * every block with its source and checked time, or an honest
 * not_configured / unavailable state. Nothing is invented.
 */
export const dynamic = 'force-dynamic';

type PartIn = { part: string; landmark: { name: string; lat: number | null; lng: number | null } | null; anchor: { lat: number; lng: number } | null };

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const text = (v: unknown, max = 120) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export async function POST(req: NextRequest) {
  if (!rateLimitOk(`dayguide:${clientIp(req)}`, 120, 60 * 60 * 1000)) {
    return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
  }
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const city = text(body.city, 80);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(text(body.date)) ? text(body.date) : null;
  const lat = num(body.lat);
  const lng = num(body.lng);
  const parts: PartIn[] = (Array.isArray(body.parts) ? body.parts : []).slice(0, 3).map((raw) => {
    const p = (raw ?? {}) as Record<string, unknown>;
    const lm = (p.landmark ?? null) as Record<string, unknown> | null;
    const an = (p.anchor ?? null) as Record<string, unknown> | null;
    return {
      part: ['morning', 'afternoon', 'evening'].includes(text(p.part)) ? text(p.part) : 'morning',
      landmark: lm && text(lm.name) ? { name: text(lm.name), lat: num(lm.lat), lng: num(lm.lng) } : null,
      anchor: an && num(an.lat) !== null && num(an.lng) !== null ? { lat: num(an.lat)!, lng: num(an.lng)! } : null,
    };
  });

  const weatherP: Promise<WeatherResult | null> =
    date && lat !== null && lng !== null ? tripWeather({ lat, lng, startDate: date, endDate: date }) : Promise.resolve(null);
  const eventsP: Promise<EventsResult | null> =
    date && lat !== null && lng !== null ? eventsNear({ lat, lng, startDate: date, endDate: date }) : Promise.resolve(null);

  const partResults = await Promise.all(
    parts.map(async (p) => {
      const anchor = p.anchor;
      const [wiki, osm, fsq] = await Promise.all([
        p.landmark ? landmarkInfo(p.landmark.name).catch(() => null) : Promise.resolve(null as WikiLandmark | null),
        anchor ? osmAround(anchor.lat, anchor.lng, 600) : Promise.resolve({ configured: false, places: [], checkedAt: null }),
        anchor ? foursquareFoodNear(anchor.lat, anchor.lng) : Promise.resolve({ state: 'unavailable', reason: 'No map position.' } as NearbyResult),
      ]);
      const osmMatch = p.landmark ? matchOsm(p.landmark.name, osm.places) : null;
      let nearbyFood: NearbyResult = fsq;
      if (fsq.state !== 'ok' && osm.configured && osm.checkedAt) {
        const food = osm.places
          .filter((x) => x.kind === 'restaurant' || x.kind === 'cafe' || x.kind === 'marketplace')
          .slice(0, 5)
          .map((x) => ({ id: x.id, name: x.name, category: x.cuisine ? `${x.kind} · ${x.cuisine}` : x.kind, address: null, distanceM: null, lat: x.lat, lng: x.lng }));
        nearbyFood = { state: 'ok', source: 'OpenStreetMap', places: food, checkedAt: osm.checkedAt };
      }
      return {
        part: p.part,
        landmark: p.landmark
          ? {
              name: p.landmark.name,
              wiki,
              osm: osmMatch ? { openingHours: osmMatch.openingHours, website: osmMatch.website, checkedAt: osm.checkedAt } : null,
              ticketsUrl: viatorSearchUrl(city ? `${p.landmark.name} ${city}` : p.landmark.name),
            }
          : null,
        nearbyFood,
      };
    })
  );

  const [weather, events] = await Promise.all([weatherP, eventsP]);
  return NextResponse.json({
    city,
    date,
    weather,
    events: events && events.state === 'ok' ? { ...events, events: events.events.filter((e) => e.date === date).slice(0, 5) } : events,
    parts: partResults,
    attributions: { weather: OPEN_METEO_ATTRIBUTION, osm: OSM_ATTRIBUTION },
  });
}
