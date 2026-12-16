// Events on the trip dates — Ticketmaster Discovery API v2 (Dec 16, 2026).
//
// Request shape from developer.ticketmaster.com (read Dec 16, 2026):
// GET https://app.ticketmaster.com/discovery/v2/events.json?apikey=…
// with geoPoint (a geohash — latlong is deprecated), radius, unit=km,
// startDateTime/endDateTime, size, sort=date,asc. Response:
// _embedded.events[].{name, url, dates.start.localDate/localTime,
// _embedded.venues[].name, classifications[].segment.name}.
// Default quota 5,000 calls/day, 5/s. Terms: cache event content only
// "for reasonable periods" (6 h here) and remove on request.
//
// Key TICKETMASTER_API_KEY (Muse supplies; also confirm commercial use
// is allowed — terms item 11). No key → no events, never invented.

const ENDPOINT = 'https://app.ticketmaster.com/discovery/v2/events.json';
const CACHE_MS = 6 * 60 * 60 * 1000;

export type TravelEvent = { name: string; url: string; date: string; time: string | null; venue: string | null; kind: string | null };
export type EventsResult =
  | { state: 'ok'; source: 'Ticketmaster'; events: TravelEvent[]; checkedAt: string }
  | { state: 'not_configured' | 'unavailable'; reason: string };

export function ticketmasterConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean((env.TICKETMASTER_API_KEY ?? '').trim());
}

// Standard geohash encoding (public algorithm), precision 7 ≈ 150 m.
export function geohash(lat: number, lng: number, precision = 7): string {
  const chars = '0123456789bcdefghjkmnpqrstuvwxyz';
  let latR = [-90, 90];
  let lngR = [-180, 180];
  let hash = '';
  let bit = 0;
  let ch = 0;
  let even = true;
  while (hash.length < precision) {
    const r = even ? lngR : latR;
    const v = even ? lng : lat;
    const mid = (r[0] + r[1]) / 2;
    if (v >= mid) {
      ch = (ch << 1) | 1;
      if (even) lngR = [mid, r[1]];
      else latR = [mid, r[1]];
    } else {
      ch = ch << 1;
      if (even) lngR = [r[0], mid];
      else latR = [r[0], mid];
    }
    even = !even;
    if (++bit === 5) {
      hash += chars[ch];
      bit = 0;
      ch = 0;
    }
  }
  return hash;
}

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown) => (typeof v === 'string' ? v : '');

export function parseEvents(payload: unknown): TravelEvent[] {
  const list = rec(rec(payload)._embedded).events;
  if (!Array.isArray(list)) return [];
  const out: TravelEvent[] = [];
  for (const raw of list) {
    const e = rec(raw);
    const start = rec(rec(e.dates).start);
    const name = str(e.name).slice(0, 140);
    const url = str(e.url);
    const date = str(start.localDate);
    if (!name || !/^https?:\/\//.test(url) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const venues = rec(e._embedded).venues;
    const cls = Array.isArray(e.classifications) ? rec(e.classifications[0]) : {};
    out.push({
      name,
      url: url.replace(/^http:/, 'https:'),
      date,
      time: /^\d{2}:\d{2}/.test(str(start.localTime)) ? str(start.localTime).slice(0, 5) : null,
      venue: Array.isArray(venues) ? str(rec(venues[0]).name) || null : null,
      kind: str(rec(cls.segment).name) || null,
    });
  }
  return out;
}

const cache = new Map<string, { at: number; value: EventsResult }>();

export async function eventsNear(
  input: { lat: number; lng: number; startDate: string; endDate: string },
  fetchImpl: typeof fetch = fetch
): Promise<EventsResult> {
  if (!ticketmasterConfigured()) return { state: 'not_configured', reason: 'Events are not connected yet.' };
  if (!Number.isFinite(input.lat) || !Number.isFinite(input.lng)) return { state: 'unavailable', reason: 'No coordinates.' };
  const key = `${geohash(input.lat, input.lng, 5)}|${input.startDate}|${input.endDate}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  const params = new URLSearchParams({
    apikey: (process.env.TICKETMASTER_API_KEY ?? '').trim(),
    geoPoint: geohash(input.lat, input.lng, 7),
    radius: '15',
    unit: 'km',
    startDateTime: `${input.startDate}T00:00:00Z`,
    endDateTime: `${input.endDate}T23:59:59Z`,
    size: '20',
    sort: 'date,asc',
  });
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetchImpl(`${ENDPOINT}?${params}`, { signal: controller.signal }).finally(() => clearTimeout(timer));
    if (!res.ok) return { state: 'unavailable', reason: `Ticketmaster answered ${res.status}` };
    const events = parseEvents(await res.json().catch(() => null));
    const value: EventsResult = { state: 'ok', source: 'Ticketmaster', events, checkedAt: new Date().toISOString() };
    cache.set(key, { at: Date.now(), value });
    return value;
  } catch {
    return { state: 'unavailable', reason: 'Event lookup failed.' };
  }
}
