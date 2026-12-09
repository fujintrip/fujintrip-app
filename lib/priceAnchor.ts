// Fujin AI 2.0 — live-price anchoring (Nov 30, 2026).
//
// The Kayak rule, as a module: every price the AI shows in the chat
// must have been re-checked live immediately before display. This
// module builds one PriceAnchor per chat turn — a fresh check of
// every flight source for this trip — and the reply path (the model
// prompt, the built-in fallback, and the plan artefact) all read
// from the same anchor, so the live model and the fallback can never
// disagree about what a fare is.
//
// Sources, in the order they are ranked for the card:
//   Ignav / LetsFG — real, bookable fares (referral: the traveler
//     books on the seller's site; Ignav earns FujinTrip nothing and
//     LetsFG commission is unverified — disclosure is per source,
//     lib/bookLinks.ts).
//   Duffel — test fares in test mode. Never a market price, never
//     compared with a live fare as if it were. Only the headline
//     when no real fare exists at all.
// A source whose fresh check fails does not vanish: its last
// checked price is shown with its real checked time and the status
// 'stale', and the reply says the re-check failed. A price with no
// checked time is never shown as fresh.
//
// LetsFG is cache-only on purpose: a LetsFG search polls for ~60s,
// so the chat never starts one — it shows a LetsFG price only when
// a flight search already fetched one (fresh inside 5 minutes,
// stale after that, always with its checked time).
//
// What no source provides: cancellation terms and bag fees are not
// in any parsed offer (Duffel raw may carry conditions; Ignav and
// LetsFG do not parse them). The explainer says so honestly on
// every fare — never an invented term or fee. Fare brand (Basic
// Economy vs Main Cabin) is likewise not supplier data: the
// explainer names the cabin class that was requested, not a brand.

import type { DuffelFareOffer, DuffelMode, LiveFares } from './duffel';
import { duffelCachedFares, fetchLiveFares } from './duffel';
import type { IgnavItinerary, IgnavSearchInput, IgnavSearchResult } from './ignav';
import { cachedIgnavFares, searchIgnavFares } from './ignav';
import type { LetsfgItinerary, LetsfgSearchInput, LetsfgSearchResult } from './letsfg';
import { cachedLetsfgFares } from './letsfg';

export type AnchorSourceId = 'duffel' | 'ignav' | 'letsfg';
export type AnchorStatus = 'live' | 'stale' | 'failed' | 'unavailable';

// One source's anchoring for this turn. `out` / `back` are the
// cheapest offers for that direction; for Ignav and LetsFG the
// itinerary price is the whole round trip, stamped on every leg by
// the parsers — out.price + back.price is NEVER the trip price for
// them, and the picker (pickAnchoredFlight) knows that.
export type AnchoredSource = {
  source: AnchorSourceId;
  status: AnchorStatus;
  // Real time the fares were observed (the API's own observed_at, or
  // the cache timestamp for Duffel). Null when no price was ever
  // observed — and then no price is shown for this source.
  observedAt: string | null;
  reason?: string;
  mode?: DuffelMode;
  out: DuffelFareOffer[];
  back: DuffelFareOffer[];
  itinerary?: IgnavItinerary | LetsfgItinerary;
  cabin?: string;
  bags?: string;
  bookingUrl?: string;
};

export type PriceAnchor = {
  checkedAt: string;
  origin: string;
  destCity: string;
  departDate: string;
  returnDate: string;
  travelers: number;
  attempted: boolean;
  // True when any source that had fares failed its re-check (a stale
  // price is being shown) or failed with nothing to show.
  recheckFailed: boolean;
  sources: AnchoredSource[];
};

export type PriceAnchorInput = {
  origin: string;
  destCity: string;
  departDate: string;
  returnDate: string;
  travelers: number;
  originIata?: string;
  destIata?: string;
};

// --- Labels ---------------------------------------------------------

// "9:41 PM" in the given zone (America/New_York on the server, the
// viewer's own zone in the browser when no zone is passed). A missing
// or invalid time is never faked — it reads as unrecorded.
export function formatCheckedAt(iso: string | null, timeZone?: string): string {
  if (!iso) return 'time not recorded';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'time not recorded';
  return d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    ...(timeZone ? { timeZone } : {}),
  });
}

export function anchorSourceLabel(source: AnchorSourceId, mode?: DuffelMode): string {
  if (source === 'ignav') return 'Ignav · live fare';
  if (source === 'letsfg') return 'LetsFG · live fare';
  return mode === 'live' ? 'Duffel · live fare' : 'Duffel · test fare';
}

function reasonText(reason?: string): string {
  switch (reason) {
    case 'no_key':
      return 'not connected';
    case 'no_airport_code':
      return 'no airport code for this place';
    case 'no_offers':
      return 'no fares found';
    case 'not_checked':
      return 'not re-checked this turn';
    case 'rate_limited':
      return 'the supplier rate-limited the check';
    case 'unauthorized':
      return 'the supplier rejected the key';
    case 'payment_required':
      return 'the supplier account needs payment';
    case 'upstream_unavailable':
      return 'the supplier was unavailable';
    case 'bad_response':
      return 'the supplier answered in an unknown shape';
    case 'error':
      return 'the check errored';
    default:
      return 'could not be checked';
  }
}

// One line per source for the model prompt and the fallback reply.
// A stale line always carries the last-checked time; a failed line
// never carries a price.
export function anchorStatusLine(s: AnchoredSource): string {
  const label = anchorSourceLabel(s.source, s.mode);
  if (s.status === 'live') return `${label} — checked ${formatCheckedAt(s.observedAt, 'America/New_York')}`;
  if (s.status === 'stale')
    return `${label} — live re-check failed; last checked ${formatCheckedAt(s.observedAt, 'America/New_York')}`;
  if (s.status === 'failed') return `${label} — live re-check failed, no price to show`;
  return `${label} — ${reasonText(s.reason)}`;
}

// --- The anchor build ------------------------------------------------

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
  ]);
}

function cheapestOffer(offers: DuffelFareOffer[]): DuffelFareOffer | null {
  const valid = offers.filter(
    (o) => o && typeof o.airline === 'string' && o.airline.length > 0 && typeof o.price === 'number' && Number.isFinite(o.price) && o.price > 0,
  );
  if (!valid.length) return null;
  return [...valid].sort((a, b) => a.price - b.price)[0];
}

function cheapestItinerary<T extends { price: number }>(list: T[]): T | null {
  if (!list.length) return null;
  return [...list].sort((a, b) => a.price - b.price)[0];
}

function ignavToSource(result: IgnavSearchResult, status: 'live' | 'stale', reason?: string): AnchoredSource {
  const cheapest = cheapestItinerary(result.itineraries);
  const out = cheapest?.legs?.[0] ?? null;
  const back = cheapest?.legs?.[1] ?? null;
  return {
    source: 'ignav',
    status,
    observedAt: result.observedAt,
    ...(reason ? { reason } : {}),
    out: out ? [out] : [],
    back: back ? [back] : [],
    ...(cheapest ? { itinerary: cheapest } : {}),
    ...(cheapest?.cabin ? { cabin: cheapest.cabin } : {}),
    ...(cheapest?.bags ? { bags: cheapest.bags } : {}),
  };
}

function letsfgToSource(result: LetsfgSearchResult, status: 'live' | 'stale'): AnchoredSource {
  const cheapest = cheapestItinerary(result.itineraries);
  const out = cheapest?.legs?.[0] ?? null;
  const back = cheapest?.legs?.[1] ?? null;
  return {
    source: 'letsfg',
    status,
    observedAt: result.observedAt,
    out: out ? [out] : [],
    back: back ? [back] : [],
    ...(cheapest ? { itinerary: cheapest } : {}),
    ...(cheapest?.bookingUrl ? { bookingUrl: cheapest.bookingUrl } : {}),
  };
}

async function anchorDuffel(input: PriceAnchorInput): Promise<AnchoredSource> {
  const opts = {
    origin: input.origin,
    destCity: input.destCity,
    departDate: input.departDate,
    returnDate: input.returnDate,
    travelers: input.travelers,
    ...(input.originIata ? { originIata: input.originIata } : {}),
    ...(input.destIata ? { destIata: input.destIata } : {}),
  };
  const staleFromCache = (): AnchoredSource | null => {
    const cached = duffelCachedFares(opts);
    if (!cached) return null;
    return {
      source: 'duffel',
      status: 'stale',
      observedAt: cached.observedAt,
      mode: cached.fares.mode,
      out: cached.fares.out,
      back: cached.fares.back,
      reason: 'error',
    };
  };
  try {
    const fares = await fetchLiveFares(opts);
    if (fares.live) {
      // The fetch just cached the result, so the cache timestamp IS
      // the observation time — a cache hit keeps its original time.
      const cached = duffelCachedFares(opts);
      return {
        source: 'duffel',
        status: 'live',
        observedAt: cached?.observedAt ?? new Date().toISOString(),
        mode: fares.mode,
        out: fares.out,
        back: fares.back,
      };
    }
    const stale = staleFromCache();
    if (stale) return { ...stale, reason: fares.reason ?? 'error' };
    return {
      source: 'duffel',
      status: fares.reason === 'no_key' || fares.reason === 'no_airport_code' ? 'unavailable' : 'failed',
      observedAt: null,
      mode: fares.mode,
      out: [],
      back: [],
      reason: fares.reason,
    };
  } catch {
    const stale = staleFromCache();
    if (stale) return stale;
    return { source: 'duffel', status: 'failed', observedAt: null, out: [], back: [], reason: 'error' };
  }
}

async function anchorIgnav(input: PriceAnchorInput): Promise<AnchoredSource> {
  const searchInput: IgnavSearchInput = {
    tripType: 'roundtrip',
    origin: input.originIata ?? input.origin,
    destination: input.destIata ?? input.destCity,
    departDate: input.departDate,
    returnDate: input.returnDate,
    travelers: input.travelers,
  };
  const staleFromCache = (reason?: string): AnchoredSource | null => {
    const cached = cachedIgnavFares(searchInput);
    if (!cached || !cached.live || !cached.itineraries.length) return null;
    return ignavToSource(cached, 'stale', reason);
  };
  try {
    // A chat turn never waits on a slow Ignav call: 12s, then the
    // last checked price (or nothing) — the search keeps running in
    // the background and its result lands in the cache for next turn.
    const result = await withTimeout(searchIgnavFares(searchInput), 12000);
    if (result.live && result.itineraries.length) return ignavToSource(result, 'live');
    const stale = staleFromCache(result.reason);
    if (stale) return stale;
    return {
      source: 'ignav',
      status: result.reason === 'no_key' ? 'unavailable' : 'failed',
      observedAt: null,
      out: [],
      back: [],
      reason: result.reason,
    };
  } catch {
    const stale = staleFromCache('error');
    if (stale) return stale;
    return { source: 'ignav', status: 'failed', observedAt: null, out: [], back: [], reason: 'error' };
  }
}

// Cache-only: the chat never starts a LetsFG search (the poll takes
// ~60s). A cached result inside the 5-minute window is live; older
// is stale, always with its checked time.
function anchorLetsfg(input: PriceAnchorInput): AnchoredSource {
  const searchInput: LetsfgSearchInput = {
    tripType: 'roundtrip',
    origin: input.originIata ?? input.origin,
    destination: input.destIata ?? input.destCity,
    departDate: input.departDate,
    returnDate: input.returnDate,
    travelers: input.travelers,
  };
  const cached = cachedLetsfgFares(searchInput);
  if (!cached || !cached.live || !cached.itineraries.length) {
    return {
      source: 'letsfg',
      status: 'unavailable',
      observedAt: cached?.observedAt ?? null,
      out: [],
      back: [],
      reason: cached ? 'no_offers' : 'not_checked',
    };
  }
  const ageMs = cached.observedAt ? Date.now() - new Date(cached.observedAt).getTime() : Number.POSITIVE_INFINITY;
  return letsfgToSource(cached, ageMs < 5 * 60 * 1000 ? 'live' : 'stale');
}

// One anchor for this turn: Duffel + Ignav re-checked live in
// parallel, LetsFG from its cache. The caller passes the trip the
// chat already knows (origin, first city, dates, party).
export async function buildPriceAnchor(input: PriceAnchorInput): Promise<PriceAnchor> {
  const checkedAt = new Date().toISOString();
  const [ignav, duffel] = await Promise.all([anchorIgnav(input), anchorDuffel(input)]);
  const letsfg = anchorLetsfg(input);
  const sources: AnchoredSource[] = [ignav, letsfg, duffel];
  return {
    checkedAt,
    origin: input.origin,
    destCity: input.destCity,
    departDate: input.departDate,
    returnDate: input.returnDate,
    travelers: input.travelers,
    attempted: true,
    recheckFailed: sources.some((s) => s.status === 'stale' || s.status === 'failed'),
    sources,
  };
}

// The Duffel fares inside an anchor, for callers that still read the
// old LiveFares shape (the fallback's price check, the client's
// keepFares path). Only a FRESH Duffel check counts as live here — a
// stale Duffel price is carried by the anchor, never re-labelled
// live by the old shape.
export function anchorDuffelLiveFares(anchor: PriceAnchor): LiveFares {
  const duffel = anchor.sources.find((s) => s.source === 'duffel');
  const base: LiveFares = {
    live: false,
    mode: duffel?.mode ?? 'test',
    origin: anchor.origin,
    destCity: anchor.destCity,
    departDate: anchor.departDate,
    returnDate: anchor.returnDate,
    travelers: anchor.travelers,
    out: [],
    back: [],
  };
  if (!duffel || duffel.status !== 'live') return { ...base, reason: duffel?.reason ?? 'no_offers' };
  return { ...base, live: true, out: duffel.out, back: duffel.back };
}

// --- The pick: one headline fare for the card ------------------------

// The one fare the plan artefact shows. A real live fare always
// beats a Duffel test fare, whatever the numbers say — a test fare
// is not a market price and is never compared with a live one. A
// stale real fare (labelled with its checked time) beats a live
// test fare too. Within a class, the cheapest all-in total wins.
export type AnchoredFlightPick = {
  source: AnchorSourceId;
  status: 'live' | 'stale';
  observedAt: string | null;
  // Whole-trip party total for the picked fare.
  tripPrice: number;
  // True when the source prices the whole round trip as one number
  // (Ignav/LetsFG stamp the itinerary price on every leg) — the
  // back leg then carries no separate price and must never be summed
  // with the out leg.
  itineraryPriced: boolean;
  out: DuffelFareOffer;
  back: DuffelFareOffer | null;
  cabin?: string;
  bags?: string;
  bookingUrl?: string;
  // Duffel only: the mode of the key that fetched the fares ('test'
  // unless the key was live) — the card labels the fare from it.
  mode?: DuffelMode;
};

export function pickAnchoredFlight(anchor: PriceAnchor): AnchoredFlightPick | null {
  type Candidate = { pick: AnchoredFlightPick; rank: number };
  const candidates: Candidate[] = [];
  for (const s of anchor.sources) {
    if (s.status !== 'live' && s.status !== 'stale') continue;
    if (s.source === 'duffel') {
      const out = cheapestOffer(s.out);
      const back = cheapestOffer(s.back);
      if (!out || !back) continue;
      const fare = out.price + back.price;
      candidates.push({
        rank: 2, // live test fare — last resort, never a market price
        pick: {
          source: 'duffel',
          status: s.status,
          observedAt: s.observedAt,
          tripPrice: fare,
          itineraryPriced: false,
          out,
          back,
          cabin: 'economy',
          bags: out.bags ?? back.bags,
          mode: s.mode ?? 'test',
        },
      });
      continue;
    }
    const itinerary = s.itinerary;
    const out = cheapestOffer(s.out);
    const back = cheapestOffer(s.back);
    // A round-trip itinerary with no return leg is not a round trip
    // — skip it rather than show a phantom return.
    if (!itinerary || !out || !back) continue;
    candidates.push({
      // A live real fare outranks a stale real fare; both outrank test.
      rank: s.status === 'live' ? 0 : 1,
      pick: {
        source: s.source,
        status: s.status,
        observedAt: s.observedAt,
        tripPrice: itinerary.price,
        itineraryPriced: true,
        out,
        back,
        ...(s.cabin ? { cabin: s.cabin } : { cabin: 'economy' }),
        ...(s.bags ?? out.bags ? { bags: s.bags ?? out.bags } : {}),
        ...(s.bookingUrl ? { bookingUrl: s.bookingUrl } : {}),
      },
    });
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => a.rank - b.rank || a.pick.tripPrice - b.pick.tripPrice);
  return candidates[0].pick;
}

// --- Fare explainer ---------------------------------------------------

export type FareExplainer = {
  cabin: string;
  bags: string;
  aircraft: string;
  fareBrand: string;
  cancellation: string;
};

// Per fare, for the specific fare shown. Everything here comes from
// the offer or the request — nothing is invented. Cancellation terms
// and bag fees are not provided by any source, so the explainer says
// so instead of guessing. Fare brand (Basic Economy vs Main Cabin)
// is not supplier data either: the line names the cabin class that
// was requested, and says the brand was not provided.
export function explainFare(offer: DuffelFareOffer, cabin?: string, bags?: string): FareExplainer {
  const aircraft = offer.segments?.[0]?.aircraft ?? '';
  const bagsLine = bags ?? offer.bags;
  return {
    cabin: cabin ? `Cabin: ${cabin}` : 'Cabin: Economy (as requested)',
    bags: bagsLine ? `Bags: ${bagsLine}` : 'Bags: not stated by this source — check bag allowance at booking.',
    aircraft: aircraft ? `Aircraft: ${aircraft}` : 'Aircraft: not stated by this source.',
    fareBrand:
      'Fare brand: not provided by this source — the fare shown is the cheapest for the cabin class requested, not necessarily Basic Economy or Main Cabin.',
    cancellation:
      'Cancellation: terms not provided by this source — check the cancellation and change terms on the provider’s site before booking.',
  };
}

export function fareExplainerLines(offer: DuffelFareOffer, cabin?: string, bags?: string): string[] {
  const e = explainFare(offer, cabin, bags);
  return [e.cabin, e.bags, e.aircraft, e.fareBrand, e.cancellation];
}

// --- Prompt block + fallback line -------------------------------------

// The instruction block for the live model. The three tiers are the
// ranked options the traveler picks from — Cheapest (cheap), Best
// value (good value), Premium (luxury) — and every price the model
// quotes belongs to one of them, with its source and checked time.
export function priceAnchorPromptBlock(anchor: PriceAnchor): string {
  const lines: string[] = [
    `PRICE ANCHOR — fares re-checked live just now (${formatCheckedAt(anchor.checkedAt, 'America/New_York')}).`,
    'The three tiers are the ranked options the traveler picks from — Cheapest (cheap), Best value (good value), Premium (luxury). Every price you quote belongs to one of them: say which option it is for, with its source and checked time.',
  ];
  for (const s of anchor.sources) {
    const label = anchorStatusLine(s);
    if (s.status === 'live' || s.status === 'stale') {
      if (s.source === 'duffel') {
        const out = cheapestOffer(s.out);
        const back = cheapestOffer(s.back);
        if (out && back) {
          lines.push(
            `- Duffel ${s.mode === 'live' ? 'live' : 'TEST'} fares: ${out.airline} $${out.price.toLocaleString()} out, ${back.airline} $${back.price.toLocaleString()} back, party total $${(out.price + back.price).toLocaleString()} (${label}).` +
              (s.mode === 'test'
                ? ' TEST MODE — never call these live or bookable, and never compare a test fare with a live fare as if both were market prices.'
                : ''),
          );
        } else {
          lines.push(`- ${label}, but no usable fare for this trip.`);
        }
      } else {
        const it = s.itinerary;
        if (it) {
          const out = cheapestOffer(s.out);
          lines.push(
            `- ${s.source === 'ignav' ? 'Ignav' : 'LetsFG'} live fare: ${out?.airline ?? '—'} $${it.price.toLocaleString()} round trip for ${anchor.travelers} traveler(s)${s.cabin ? `, ${s.cabin}` : ''}${s.bags ? `, bags: ${s.bags}` : ''} (${label}).`,
          );
        } else {
          lines.push(`- ${label}, but no usable fare for this trip.`);
        }
      }
    } else {
      lines.push(`- ${label} — say you could not check it; never invent a fare for it.`);
    }
  }
  lines.push(
    'Rules: never quote a price without its source and checked time. Never present a last-checked price as freshly checked. Never present a cached or planning-estimate price as live. If no live fare exists for a leg, say the plan total is a planning estimate.',
    'One total: the plan card below the chat shows the single all-in total per tier with these fares inside it. Quote the fares above; do not compose your own trip total from parts — point to the plan card for the all-in total so the chat and the card never disagree.',
  );
  return lines.join('\n');
}

// One or two sentences for the built-in fallback reply, carrying the
// same anchor the model gets — with the fail notice when a re-check
// failed, so the offline answer is as honest as the live one.
export function priceAnchorSummaryLine(anchor: PriceAnchor): string {
  const priced = anchor.sources.filter((s) => (s.status === 'live' || s.status === 'stale') && (s.itinerary || (s.out.length && s.back.length)));
  if (!priced.length) {
    return 'I could not re-check live fares for this trip just now — the totals below are planning estimates, not live prices.';
  }
  const parts: string[] = [];
  for (const s of priced) {
    if (s.source === 'duffel') {
      const out = cheapestOffer(s.out);
      const back = cheapestOffer(s.back);
      if (!out || !back) continue;
      parts.push(
        `Duffel ${s.mode === 'live' ? 'live' : 'test'} fares $${(out.price + back.price).toLocaleString()} round trip (${anchorStatusLine(s)})`,
      );
    } else if (s.itinerary) {
      parts.push(
        `${s.source === 'ignav' ? 'Ignav' : 'LetsFG'} live fare $${s.itinerary.price.toLocaleString()} round trip (${anchorStatusLine(s)})`,
      );
    }
  }
  const failed = anchor.sources.filter((s) => s.status === 'failed');
  const failNote =
    failed.length > 0
      ? ` The live re-check failed for ${failed.map((s) => anchorSourceLabel(s.source, s.mode)).join(', ')} — no price shown for ${failed.length === 1 ? 'it' : 'them'}.`
      : '';
  const staleNote = anchor.sources.some((s) => s.status === 'stale')
    ? ' A price marked “last checked” is the last price observed, not a fresh check.'
    : '';
  return `Fares re-checked just now: ${parts.join('; ')}.${failNote}${staleNote}`;
}

// --- Client-side validation -------------------------------------------

function isValidOffer(o: unknown): o is DuffelFareOffer {
  return (
    !!o &&
    typeof o === 'object' &&
    typeof (o as DuffelFareOffer).airline === 'string' &&
    (o as DuffelFareOffer).airline.length > 0 &&
    typeof (o as DuffelFareOffer).price === 'number' &&
    Number.isFinite((o as DuffelFareOffer).price) &&
    (o as DuffelFareOffer).price > 0
  );
}

// Validate an anchor that arrived with the API response. A bad
// source is dropped, never trusted; an anchor with no usable source
// is null, and the card falls back to the estimate.
export function parsePriceAnchor(value: unknown): PriceAnchor | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (typeof v.checkedAt !== 'string' || !v.checkedAt) return null;
  if (!Array.isArray(v.sources)) return null;
  const sources: AnchoredSource[] = [];
  for (const raw of v.sources as unknown[]) {
    if (!raw || typeof raw !== 'object') continue;
    const s = raw as Record<string, unknown>;
    if (s.source !== 'duffel' && s.source !== 'ignav' && s.source !== 'letsfg') continue;
    if (s.status !== 'live' && s.status !== 'stale' && s.status !== 'failed' && s.status !== 'unavailable') continue;
    const out = Array.isArray(s.out) ? (s.out as unknown[]).filter(isValidOffer) : [];
    const back = Array.isArray(s.back) ? (s.back as unknown[]).filter(isValidOffer) : [];
    const itinerary =
      s.itinerary && typeof s.itinerary === 'object' && typeof (s.itinerary as { price?: unknown }).price === 'number'
        ? (s.itinerary as IgnavItinerary | LetsfgItinerary)
        : undefined;
    sources.push({
      source: s.source,
      status: s.status,
      observedAt: typeof s.observedAt === 'string' ? s.observedAt : null,
      ...(typeof s.reason === 'string' ? { reason: s.reason } : {}),
      ...(s.mode === 'live' || s.mode === 'test' ? { mode: s.mode } : {}),
      out,
      back,
      ...(itinerary ? { itinerary } : {}),
      ...(typeof s.cabin === 'string' ? { cabin: s.cabin } : {}),
      ...(typeof s.bags === 'string' ? { bags: s.bags } : {}),
      ...(typeof s.bookingUrl === 'string' ? { bookingUrl: s.bookingUrl } : {}),
    });
  }
  if (!sources.length) return null;
  return {
    checkedAt: v.checkedAt,
    origin: typeof v.origin === 'string' ? v.origin : '',
    destCity: typeof v.destCity === 'string' ? v.destCity : '',
    departDate: typeof v.departDate === 'string' ? v.departDate : '',
    returnDate: typeof v.returnDate === 'string' ? v.returnDate : '',
    travelers: typeof v.travelers === 'number' ? v.travelers : 2,
    attempted: v.attempted === true,
    recheckFailed: v.recheckFailed === true,
    sources,
  };
}
