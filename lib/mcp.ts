// Fujin MCP — Dec 6 weekly learning #3 (picked by the user Dec 9,
// 2026): a plan made inside ChatGPT/Claude (or any MCP client) lands
// in Fujin. The endpoint is plan-first, like Etraveli's Flight
// MCP is search-first: tools are read-only, nothing books or takes
// payment here — the traveller ends up on fujintrip.com with the plan
// seeded, where the resources list and the provider book links live.
//
// Hand-rolled JSON-RPC 2.0 over Streamable HTTP (stateless: no
// session, no SSE stream — GET/DELETE answer 405 in the route).
// Protocol versions negotiated: 2025-06-18, 2025-03-26, 2024-11-05.
//
// Honesty rules, same as the site: every price is labeled live /
// planning estimate with its source; plan totals come from
// buildPlan + displayTotals so they match the site exactly; a
// destination the planner does not price gets no invented total;
// live fares are Ignav's, labeled with the checked time, booked on
// the provider's site, and Fujin earns nothing on Ignav links.
// Duffel test fares never appear here.

import { fareWord } from './fareFreshness';
import { resolveAirportCode } from './airportCodes';
import { displayTotals } from './displayTotals';
import {
  fetchIgnavBookingLinks,
  ignavBookingContext,
  ignavSourceTag,
  searchIgnavFares,
  type IgnavBookingLinksResult,
  type IgnavSearchInput,
  type IgnavSearchResult,
} from './ignav';
import { allPackages, PACKAGE_ESTIMATE_LABEL } from './packages';
import {
  buildPlan,
  COUNTRY_ROUTES,
  countryRouteKeyForCity,
  KNOWN_DESTINATIONS,
  MONTH_NAMES,
  routeKeyForDestination,
  stopsForRoute,
} from './planner';
import { buildTripCard } from './tripCard';
import { whatsCoveredLines } from './whatsCovered';

export const MCP_SERVER_NAME = 'FujinTrip';
export const MCP_SERVER_VERSION = '1.0.0';
export const MCP_PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'] as const;
export const MCP_LATEST_PROTOCOL = MCP_PROTOCOL_VERSIONS[0];

const SITE = 'https://fujintrip.com';

// Injectable supplier calls so tests never make a live (billable)
// Ignav request. Production defaults are the real functions; the
// search itself is cached 10 minutes inside lib/ignav.ts, so repeat
// identical tool calls inside that window cost nothing.
export type McpDeps = {
  searchFares: (input: IgnavSearchInput) => Promise<IgnavSearchResult>;
  fetchBookingLinks: typeof fetchIgnavBookingLinks;
};

const defaultDeps: McpDeps = {
  searchFares: searchIgnavFares,
  fetchBookingLinks: fetchIgnavBookingLinks,
};

// --- Auth -----------------------------------------------------------
// Read-only planning tools may run open. When FUJIN_MCP_TOKEN is set
// in the environment, every request must carry it as a bearer token;
// when unset, the endpoint is open (rate-limited in the route).
export function mcpAuthorized(authorization: string | null, envToken: string | undefined): boolean {
  const token = (envToken ?? '').trim();
  if (!token) return true;
  if (!authorization) return false;
  const m = authorization.match(/^Bearer\s+(.+)$/i);
  if (!m) return false;
  const given = m[1].trim();
  // Length-checked constant-work compare — a token check, not a
  // password store, but no early-exit timing signal either.
  if (given.length !== token.length) return false;
  let diff = 0;
  for (let i = 0; i < token.length; i++) diff |= given.charCodeAt(i) ^ token.charCodeAt(i);
  return diff === 0;
}

// --- Tool definitions ------------------------------------------------

const TIER_NAMES = ['Cheapest', 'Best value', 'Premium'] as const;
const TIER_KEYS = ['cheapest', 'best_value', 'premium'] as const;

export const MCP_TOOLS = [
  {
    name: 'plan_trip',
    title: 'Plan a trip with Fujin',
    description:
      'Build a Fujin plan (Cheapest / Best value / Premium all-in totals, planning estimates) and return a link that opens the plan in the Fujin chat, where flights, stay, activities and car resources carry book-on-provider links. Read-only: nothing is booked or paid here.',
    inputSchema: {
      type: 'object',
      properties: {
        destination: {
          type: 'string',
          description:
            'Destination or route, e.g. "France", "Paris", "Japan", "Kyoto", "Central Europe". A city on a Fujin route plans that route.',
        },
        origin: { type: 'string', description: 'Departure city, e.g. "New York". Optional.' },
        nights: { type: 'integer', minimum: 1, maximum: 29, description: 'Trip length in nights. Optional; default 6.' },
        start_date: { type: 'string', description: 'Start date YYYY-MM-DD. Optional; with end_date it sets the length.' },
        end_date: { type: 'string', description: 'End date YYYY-MM-DD. Optional.' },
        travelers: { type: 'integer', minimum: 1, maximum: 9, description: 'Number of travelers. Default 2.' },
        tier: {
          type: 'string',
          enum: [...TIER_KEYS],
          description: 'Which tier to headline. Default best_value. All three totals are always returned.',
        },
      },
      required: ['destination'],
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'search_flights',
    title: 'Search live flight fares',
    description:
      'Search live flight fares via Ignav for a route and dates. Every fare is labeled with its source and checked time; booking happens on the airline/OTA site via the returned link, and Fujin earns nothing on Ignav links. Read-only: no booking or payment here.',
    inputSchema: {
      type: 'object',
      properties: {
        origin: { type: 'string', description: 'Departure city or IATA code, e.g. "New York" or "JFK".' },
        destination: { type: 'string', description: 'Arrival city or IATA code, e.g. "Paris" or "CDG".' },
        depart_date: { type: 'string', description: 'Departure date YYYY-MM-DD.' },
        return_date: { type: 'string', description: 'Return date YYYY-MM-DD. Omit for one-way.' },
        travelers: { type: 'integer', minimum: 1, maximum: 9, description: 'Number of travelers. Default 2.' },
      },
      required: ['origin', 'destination', 'depart_date'],
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: 'list_packages',
    title: 'List Fujin ready-made trips',
    description:
      'List Fujin ready-made trips: route, nights, and per-traveler Cheapest / Best value / Premium totals (planning estimates), each with a link that opens the trip in the Fujin chat.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
] as const;

export type McpToolName = (typeof MCP_TOOLS)[number]['name'];

// --- Small helpers ---------------------------------------------------

type Json = Record<string, unknown>;

const isObj = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const money = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;

function intIn(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function validIsoDate(v: string): boolean {
  const m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

function tierIndex(v: unknown): number {
  const key = str(v).toLowerCase().replace(/[\s-]+/g, '_');
  const i = (TIER_KEYS as readonly string[]).indexOf(key);
  return i >= 0 ? i : 1;
}

// The deep link that seeds the chat with this trip. /?plan=<dest> is
// the existing shared-link mechanism (destination only); the extra
// params extend it — old links keep working untouched.
export function planDeepLink(opts: {
  destination: string;
  origin?: string;
  travelers?: number;
  days?: number;
  month?: number;
  tier?: number;
}): string {
  const q = new URLSearchParams({ plan: opts.destination });
  if (opts.origin) q.set('from', opts.origin);
  if (opts.travelers && opts.travelers !== 2) q.set('travelers', String(opts.travelers));
  if (opts.days) q.set('days', String(opts.days));
  if (opts.month && opts.month >= 1 && opts.month <= 12) q.set('month', String(opts.month));
  if (typeof opts.tier === 'number' && opts.tier !== 1) q.set('tier', String(opts.tier));
  return `${SITE}/?${q.toString()}`;
}

// Resolve what the traveller named to what the planner prices: a
// known destination/route as itself; a city on a route to that route
// (Paris → France, the same basis the chat prices); anything else is
// honestly unpriced — buildPlan's default base is a guess and the
// MCP never shows it.
export function resolvePlanDestination(
  input: string
): { destination: string; requestedCity?: string } | null {
  const name = input.trim();
  if (!name) return null;
  const lower = name.toLowerCase();
  const known = KNOWN_DESTINATIONS.find((d) => d.toLowerCase() === lower);
  if (known) return { destination: known };
  const route = Object.values(COUNTRY_ROUTES).find((r) => r.display.toLowerCase() === lower);
  if (route) return { destination: route.display };
  const cityRouteKey = countryRouteKeyForCity(name);
  if (cityRouteKey && COUNTRY_ROUTES[cityRouteKey]) {
    return { destination: COUNTRY_ROUTES[cityRouteKey].display, requestedCity: name };
  }
  return null;
}

type ToolResult = {
  content: Array<{ type: 'text'; text: string }>;
  structuredContent?: Json;
  isError?: boolean;
};

const textResult = (text: string, structuredContent?: Json, isError = false): ToolResult => ({
  content: [{ type: 'text', text }],
  ...(structuredContent ? { structuredContent } : {}),
  ...(isError ? { isError: true } : {}),
});

// --- plan_trip -------------------------------------------------------

function planTrip(args: Json): ToolResult {
  const requested = str(args.destination);
  if (!requested) {
    return textResult('plan_trip needs a destination, e.g. "France" or "Kyoto".', undefined, true);
  }
  const resolved = resolvePlanDestination(requested);
  if (!resolved) {
    const known = [...KNOWN_DESTINATIONS].sort().join(', ');
    return textResult(
      `Fujin does not price "${requested}" yet, so no total is quoted for it — an invented price would not be honest. ` +
        `Priced destinations and routes: ${known}. ` +
        `You can still open it in the Fujin chat and plan it there: ${planDeepLink({ destination: requested })}`,
      { destination: requested, priced: false, link: planDeepLink({ destination: requested }) },
      true
    );
  }
  const { destination, requestedCity } = resolved;
  const origin = str(args.origin);
  const travelers = intIn(args.travelers, 1, 9, 2);
  const tier = tierIndex(args.tier);

  const startDate = str(args.start_date);
  const endDate = str(args.end_date);
  let nights = intIn(args.nights, 1, 29, 6);
  let month = 0;
  if (validIsoDate(startDate)) {
    month = Number(startDate.slice(5, 7));
    if (validIsoDate(endDate)) {
      const diff = Math.round(
        (Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86400000
      );
      if (diff >= 1) nights = Math.min(29, diff);
    }
  }
  const days = nights + 1;

  // The site's own arithmetic: buildPlan for the tiers, buildTripCard
  // + displayTotals for the one all-in total per tier (flight + fee +
  // stay + car + activities). No live fare is fetched here, so every
  // leg is a labeled planning estimate — the chat re-checks live
  // fares when the traveller opens the link.
  const plan = buildPlan(destination, travelers, days);
  const card = buildTripCard({
    destination,
    travelers,
    days,
    month: month || new Date().getMonth() + 1,
    origin,
    tier,
  });
  if (!card) {
    return textResult(
      `Fujin could not build a plan card for "${destination}" just now. Open it in the chat instead: ${planDeepLink({ destination })}`,
      undefined,
      true
    );
  }
  const totals = displayTotals(plan, card, tier);
  const routeKey = routeKeyForDestination(destination);
  const stops = routeKey ? stopsForRoute(routeKey).map((s) => s.city) : [destination];
  const link = planDeepLink({ destination, origin, travelers, days, month, tier });
  const covered = whatsCoveredLines({
    flightLive: false,
    hasStays: totals.chosen.hotel > 0,
    hasCar: totals.chosen.car > 0,
    hasActivities: totals.chosen.activities > 0,
  });

  const tierLines = totals.tiers.map(
    (t, i) =>
      `- ${t.name}: ${money(t.total)} all-in for ${travelers} traveler${travelers > 1 ? 's' : ''} ` +
      `(flights ${money(t.flight)} + service fee ${money(t.serviceFee)} + stay ${money(t.hotel)} + car ${money(t.car)} + activities ${money(t.activities)})` +
      `${i === tier ? ' ← selected' : ''}`
  );
  const when = month
    ? `, starting ${startDate && validIsoDate(startDate) ? startDate : MONTH_NAMES[month - 1]}`
    : '';
  const text = [
    `${destination}${requestedCity ? ` (route for ${requestedCity})` : ''}: ${stops.join(' → ')} — ${nights} night${nights > 1 ? 's' : ''}, ${travelers} traveler${travelers > 1 ? 's' : ''}${origin ? `, from ${origin}` : ''}${when}.`,
    '',
    `All-in totals (planning estimates — the chat re-checks live flight fares when you open the plan):`,
    ...tierLines,
    '',
    `What's covered (${TIER_NAMES[tier]}):`,
    ...covered.map((l) => `- ${l}`),
    '',
    `Open this plan in Fujin — resources with book-on-provider links, day by day, and live fare checks live there. Nothing is booked or paid through this tool:`,
    link,
  ].join('\n');

  return textResult(text, {
    destination,
    ...(requestedCity ? { requestedCity } : {}),
    stops,
    origin: origin || null,
    nights,
    days,
    travelers,
    ...(month ? { month } : {}),
    priceKind: 'planning estimate',
    tiers: totals.tiers.map((t, i) => ({
      tier: TIER_KEYS[i],
      name: t.name,
      total: t.total,
      currency: 'USD',
      flight: t.flight,
      serviceFee: t.serviceFee,
      stay: t.hotel,
      car: t.car,
      activities: t.activities,
    })),
    selectedTier: TIER_KEYS[tier],
    selectedTotal: totals.chosenTotal,
    whatsCovered: covered,
    link,
  });
}

// --- search_flights ----------------------------------------------------

const PUBLIC_REASON: Record<string, string> = {
  no_key: 'Live fares aren’t available on Fujin right now, so no fare was checked.',
  no_airport_code: 'Fujin has no airport code for one of those places, so no live fare was checked. Try a nearby city or its IATA code.',
  no_offers: 'Ignav found no live fares for these dates.',
  rate_limited: 'The fare source is busy right now — try again shortly.',
  upstream_unavailable: 'The fare source did not answer — try again shortly.',
  missing_slots: 'A departure city, a destination and a departure date are needed — nothing was looked up.',
};

async function searchFlights(args: Json, deps: McpDeps): Promise<ToolResult> {
  const originName = str(args.origin);
  const destinationName = str(args.destination);
  const depart = str(args.depart_date);
  const ret = str(args.return_date);
  const travelers = intIn(args.travelers, 1, 9, 2);

  if (!originName || !destinationName || !validIsoDate(depart) || (ret && !validIsoDate(ret))) {
    return textResult(
      'search_flights needs origin, destination and depart_date (YYYY-MM-DD); return_date is optional for round trips.',
      undefined,
      true
    );
  }
  if (ret && ret < depart) {
    return textResult('return_date is before depart_date — check the dates and try again.', undefined, true);
  }
  const originCode = resolveAirportCode(originName, /^[A-Za-z]{3}$/.test(originName) ? originName : null);
  const destinationCode = resolveAirportCode(
    destinationName,
    /^[A-Za-z]{3}$/.test(destinationName) ? destinationName : null
  );
  const chatLink = planDeepLink({ destination: destinationName, origin: originName, travelers });
  if (!originCode || !destinationCode) {
    return textResult(
      `${PUBLIC_REASON.no_airport_code} Plan it in the Fujin chat instead: ${chatLink}`,
      { live: false, reason: 'no_airport_code', link: chatLink },
      true
    );
  }

  const result = await deps
    .searchFares({
      tripType: ret ? 'roundtrip' : 'oneway',
      origin: originCode,
      destination: destinationCode,
      departDate: depart,
      ...(ret ? { returnDate: ret } : {}),
      travelers,
    })
    .catch(() => null);

  if (!result || !result.live || !result.itineraries.length) {
    const reason = result?.reason ?? 'error';
    const message = PUBLIC_REASON[reason] ?? 'Live fares could not be checked right now.';
    return textResult(
      `${message} No fare is quoted rather than an invented one. Plan the trip in the Fujin chat: ${chatLink}`,
      { live: false, reason, origin: originCode, destination: destinationCode, link: chatLink },
      true
    );
  }

  // Booking links are fetched for the fares shown (the traveller
  // asked for this search — the same "on tap" discipline as the
  // site). A failed lookup degrades to the Fujin link, never a
  // guessed provider URL.
  const shown = [...result.itineraries].sort((a, b) => a.price - b.price).slice(0, 3);
  const fares = await Promise.all(
    shown.map(async (it) => {
      const ctx = ignavBookingContext(it);
      let bookingUrl: string | null = null;
      let providerName: string | null = null;
      if (ctx.ignavId) {
        const links: IgnavBookingLinksResult | null = await deps
          .fetchBookingLinks({ ...ctx, ignavId: ctx.ignavId, adults: travelers })
          .catch(() => null);
        const first = links?.links?.[0];
        if (first?.url) {
          bookingUrl = first.url;
          providerName = first.providerName || null;
        }
      }
      const out = it.legs[0];
      const back = it.legs[1];
      const legLine = (leg: typeof out, label: string) =>
        leg
          ? `${label}: ${leg.airline || 'Airline not named by the source'}${leg.departTime ? `, departs ${leg.departTime}` : ''}${leg.arriveTime ? `, arrives ${leg.arriveTime}` : ''}, ${leg.stops === 0 ? 'nonstop' : `${leg.stops} stop${leg.stops > 1 ? 's' : ''}`}${leg.duration ? `, ${leg.duration}` : ''}`
          : null;
      return {
        price: it.price,
        currency: it.currency || 'USD',
        airline: out?.airline || null,
        stops: out?.stops ?? null,
        bags: it.bags ?? out?.bags ?? null,
        bookingUrl,
        providerName,
        lines: [legLine(out, 'Out'), back ? legLine(back, 'Back') : null].filter(Boolean) as string[],
      };
    })
  );

  const tag = ignavSourceTag(result.observedAt);
  const word = fareWord(result.observedAt); // live or cached by the check time (P0, Jan 2 2027)
  const text = [
    `${word === 'live' ? 'Live fares' : word === 'cached' ? 'Cached fares' : 'Fares'} ${originCode} → ${destinationCode}, ${depart}${ret ? ` – ${ret}` : ' (one-way)'}, ${travelers} traveler${travelers > 1 ? 's' : ''} — ${tag}. Prices are party totals, approximate until confirmed at booking.`,
    '',
    ...fares.flatMap((f, i) => [
      `${i + 1}. from ${money(f.price)} ${f.currency} total — ${tag}`,
      ...f.lines.map((l) => `   ${l}`),
      `   Bags: ${f.bags ?? 'not quoted by the source — confirmed at booking'}. Cancellation terms: not provided by this source.`,
      f.bookingUrl
        ? `   Book on the provider's site${f.providerName ? ` (${f.providerName})` : ''}: ${f.bookingUrl}`
        : `   Book via Fujin (provider link fetched there): ${chatLink}`,
    ]),
    '',
    'Fujin earns nothing on Ignav links — you book and pay on the provider\'s site. Nothing is booked or paid through this tool.',
  ].join('\n');

  return textResult(text, {
    live: true,
    source: 'ignav',
    checkedAt: result.observedAt,
    origin: originCode,
    destination: destinationCode,
    departDate: depart,
    returnDate: ret || null,
    travelers,
    priceKind: 'live fare, party total, approximate until confirmed at booking',
    commission: 'Fujin earns nothing on Ignav links',
    fares: fares.map((f) => ({
      price: f.price,
      currency: f.currency,
      airline: f.airline,
      stops: f.stops,
      bags: f.bags,
      bookingUrl: f.bookingUrl,
      providerName: f.providerName,
    })),
    link: chatLink,
  });
}

// --- list_packages -----------------------------------------------------

function listPackages(): ToolResult {
  const packages = allPackages();
  const lines = packages.map((p) => {
    const link = planDeepLink({ destination: p.destination, days: p.days });
    return (
      `- ${p.destination} — ${p.stops.join(' → ')}, ${p.nights} nights. ` +
      `Per traveler (${PACKAGE_ESTIMATE_LABEL}): Cheapest ${money(p.tiers[0].perTraveler)} · Best value ${money(p.tiers[1].perTraveler)} · Premium ${money(p.tiers[2].perTraveler)}. ${link}`
    );
  });
  const text = [
    `Fujin ready-made trips (${packages.length}) — per-traveler totals are ${PACKAGE_ESTIMATE_LABEL}s; open one in the chat for the full plan, resources and book-on-provider links. Nothing is booked or paid through this tool.`,
    '',
    ...lines,
  ].join('\n');
  return textResult(text, {
    priceKind: PACKAGE_ESTIMATE_LABEL,
    packages: packages.map((p) => ({
      destination: p.destination,
      stops: p.stops,
      nights: p.nights,
      days: p.days,
      perTraveler: {
        cheapest: p.tiers[0].perTraveler,
        best_value: p.tiers[1].perTraveler,
        premium: p.tiers[2].perTraveler,
      },
      currency: 'USD',
      link: planDeepLink({ destination: p.destination, days: p.days }),
    })),
  });
}

// --- JSON-RPC dispatch -------------------------------------------------

export type McpResponse = { status: number; body: Json | Json[] | null };

const rpcError = (id: unknown, code: number, message: string): Json => ({
  jsonrpc: '2.0',
  id: id ?? null,
  error: { code, message },
});
const rpcResult = (id: unknown, result: unknown): Json => ({ jsonrpc: '2.0', id: id ?? null, result });

async function handleOne(msg: unknown, deps: McpDeps): Promise<Json | null> {
  if (!isObj(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return rpcError(isObj(msg) ? msg.id : null, -32600, 'Invalid Request');
  }
  const isNotification = !('id' in msg) || msg.id === undefined;
  const id = msg.id;
  const params = isObj(msg.params) ? msg.params : {};

  switch (msg.method) {
    case 'initialize': {
      const asked = str(params.protocolVersion);
      const protocolVersion = (MCP_PROTOCOL_VERSIONS as readonly string[]).includes(asked)
        ? asked
        : MCP_LATEST_PROTOCOL;
      return rpcResult(id, {
        protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION },
        instructions:
          'Fujin planning tools: plan_trip builds a Cheapest / Best value / Premium plan and returns a link that opens it in the Fujin chat; search_flights returns live Ignav fares booked on the provider site (Fujin earns nothing on those links); list_packages lists ready-made trips. Prices are labeled live or planning estimate. Nothing is booked or paid through these tools.',
      });
    }
    case 'ping':
      return rpcResult(id, {});
    case 'tools/list':
      return rpcResult(id, { tools: MCP_TOOLS });
    case 'tools/call': {
      const name = str(params.name);
      const args = isObj(params.arguments) ? params.arguments : {};
      let result: ToolResult;
      if (name === 'plan_trip') result = planTrip(args);
      else if (name === 'search_flights') result = await searchFlights(args, deps);
      else if (name === 'list_packages') result = listPackages();
      else return rpcError(id, -32602, `Unknown tool: ${name || '(none)'}`);
      return rpcResult(id, result);
    }
    default:
      // Notifications (notifications/initialized, notifications/cancelled,
      // …) get no response; unknown requests get method-not-found.
      if (isNotification || msg.method.startsWith('notifications/')) return null;
      return rpcError(id, -32601, `Method not found: ${msg.method}`);
  }
}

// One POST body in, one HTTP response out. A single message answers
// with a single object; a batch (older protocol versions) answers
// with an array; notifications only answer 202 with no body.
export async function handleMcpMessage(body: unknown, deps: McpDeps = defaultDeps): Promise<McpResponse> {
  if (Array.isArray(body)) {
    if (!body.length) return { status: 400, body: rpcError(null, -32600, 'Invalid Request') };
    const out: Json[] = [];
    for (const msg of body) {
      const r = await handleOne(msg, deps);
      if (r) out.push(r);
    }
    return out.length ? { status: 200, body: out } : { status: 202, body: null };
  }
  const r = await handleOne(body, deps);
  return r ? { status: 200, body: r } : { status: 202, body: null };
}
