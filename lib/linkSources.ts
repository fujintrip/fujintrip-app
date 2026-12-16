// Link sources — one list of every outbound source the traveller can
// meet in a plan (Dec 15, 2026). It drives three things so they can
// never disagree:
//   1. /status rows (what is wired, what each one needs),
//   2. whether a link may be shown at all (pending = no link),
//   3. whether copy may claim commission (only `earns: true` + tracked).
//
// Muse (the owner's assistant) manages supplier accounts, keys and
// approvals; this file only records the state they reported. Changing
// a source from pending to live is a one-line change here plus its ID
// in DigitalOcean — never a guessed link.
//
// Pure: env is passed in, so tests and the browser can call it.

export type LinkCategory = 'flights' | 'hotels' | 'activities' | 'ground' | 'cruises' | 'experience';

export type LinkStatus =
  | 'live' // approved; links shown
  | 'fare_source' // data only (prices), never a commission link
  | 'pending' // applied / awaiting approval — no link, no claim
  | 'not_approved'; // not approved for links (data/test only)

export type LinkSource = {
  id: string;
  name: string;
  category: LinkCategory;
  status: LinkStatus;
  /** Shown in /status: what it does for the traveller. */
  role: string;
  /** Env vars it reads (none = built into code). */
  env: string[];
  /** For pending sources: the env var that will hold the tracked link
   * or ID once approval arrives (config-only slot). */
  slotEnv?: string;
  /** Who approves / where it comes from (no secrets). */
  via: string;
  note: string;
  /** Pending, but a plain (untracked) link is still useful to the
   * traveller and is disclosed as earning nothing. */
  plainLinkWhilePending?: boolean;
};

export const LINK_SOURCES: LinkSource[] = [
  // ---- flights ----
  {
    id: 'letsfg', name: 'LetsFG', category: 'flights', status: 'live',
    role: 'Primary flight source — live fares with a booking link per offer',
    env: ['LETSFG_API_KEY'], via: 'letsfg.co developer dashboard',
    note: 'Primary earning flight source (owner). Commission terms are not on file in code, so traveller copy makes no commission claim.',
  },
  {
    id: 'ignav', name: 'Ignav', category: 'flights', status: 'fare_source',
    role: 'Fare data fallback when LetsFG has no result',
    env: ['IGNAV_API_KEY'], via: 'ignav.com/api',
    note: 'Fare source only — no commission (verified Nov 2026). Kept pending owner decision; never shown as an earning link.',
  },
  {
    id: 'duffel', name: 'Duffel', category: 'flights', status: 'not_approved',
    role: 'Test fares only',
    env: ['DUFFEL_API_KEY'], via: 'duffel.com',
    note: 'No Duffel booking links until approved; test fares are labelled test data.',
  },
  {
    id: 'etraveli', name: 'Etraveli', category: 'flights', status: 'pending',
    role: 'Flight booking links (future)',
    env: [], slotEnv: 'ETRAVELI_AFFILIATE_LINK', via: 'Etraveli partner programme',
    note: 'No links until approved.',
  },
  // ---- hotels ----
  {
    id: 'liteapi', name: 'LiteAPI', category: 'hotels', status: 'live',
    role: 'Live hotel rates (sandbox keys = test data, labelled)',
    env: ['LITEAPI_API_KEY', 'LITEAPI_ENV', 'LITEAPI_MARGIN_PERCENT'], via: 'liteapi.travel dashboard',
    note: 'Sandbox rates are always labelled test data.',
  },
  {
    id: 'expedia', name: 'Expedia', category: 'hotels', status: 'live',
    role: 'Hotel search link (Travel Creator wrapper when camref set)',
    env: ['EXPEDIA_AFFILIATE_ID', 'EXPEDIA_CREATIVE_REF'], via: 'Expedia Travel Creator',
    note: 'Earns only when EXPEDIA_AFFILIATE_ID is set; otherwise the link says it earns nothing.',
  },
  {
    id: 'booking', name: 'Booking.com', category: 'hotels', status: 'pending',
    role: 'Hotel search link',
    env: ['BOOKING_AFFILIATE_ID'], via: 'Booking.com via CJ (pending)', plainLinkWhilePending: true,
    note: 'Plain search link, disclosed as earning nothing, until the CJ approval gives an aid.',
  },
  // ---- activities ----
  {
    id: 'viator', name: 'Viator', category: 'activities', status: 'live',
    role: 'Tours & tickets search', env: [], via: 'Viator Partner Programme (PID P00333805)',
    note: 'PID built in.',
  },
  {
    id: 'getyourguide', name: 'GetYourGuide', category: 'activities', status: 'live',
    role: 'Tours & activities', env: ['GETYOURGUIDE_PARTNER_ID'], via: 'GetYourGuide partner portal (OAG9JIZ)',
    note: 'Partner ID built in; env overrides.',
  },
  {
    id: 'klook', name: 'Klook', category: 'activities', status: 'live',
    role: 'Activities (APAC depth)', env: ['KLOOK_AFFILIATE_ID'], via: 'Klook affiliate (AID 148236)',
    note: 'AID built in; env overrides.',
  },
  {
    id: 'tourradar', name: 'TourRadar', category: 'activities', status: 'live',
    role: 'Multi-day tours — curated Share links only', env: [], via: 'TourRadar agent dashboard',
    note: 'Only dashboard-generated Share Adventure links from lib/tourRadarLinks.ts; no generic link.',
  },
  {
    id: 'civitatis', name: 'Civitatis', category: 'activities', status: 'pending',
    role: 'Tours', env: ['CIVITATIS_AFFILIATE_ID'], via: 'Civitatis affiliate (pending)',
    note: 'Not shown to travellers until approved.',
  },
  {
    id: 'walksdevour', name: 'Walks & Devour', category: 'activities', status: 'pending',
    role: 'Food & walking tours', env: ['WALKS_DEVOUR_AFFILIATE_LINK'], slotEnv: 'WALKS_DEVOUR_AFFILIATE_LINK', via: 'Walks/Devour affiliate (pending)',
    note: 'Not shown to travellers until approved.',
  },
  {
    id: 'tiqets', name: 'Tiqets', category: 'activities', status: 'pending',
    role: 'Museum & attraction tickets', env: [], slotEnv: 'TIQETS_AFFILIATE_LINK', via: 'Tiqets affiliate (pending)',
    note: 'Not shown to travellers until approved.',
  },
  {
    id: 'fareharbor', name: 'FareHarbor', category: 'activities', status: 'pending',
    role: 'Local operators', env: ['FAREHARBOR_AFFILIATE_LINK'], slotEnv: 'FAREHARBOR_AFFILIATE_LINK', via: 'FareHarbor Distribution (pending)',
    note: 'Not shown to travellers until approved.',
  },
  // ---- ground ----
  {
    id: 'discovercars', name: 'DiscoverCars', category: 'ground', status: 'live',
    role: 'Rental cars (a_aid=fujintrip)', env: ['DISCOVERCARS_AFFILIATE_ID'], via: 'DiscoverCars affiliate',
    note: 'ID built in; env overrides.',
  },
  {
    id: 'welcomepickups', name: 'Welcome Pickups', category: 'ground', status: 'live',
    role: 'Airport taxi (via Travelpayouts)', env: ['TRAVELPAYOUTS_MARKER', 'TRAVELPAYOUTS_PROGRAM_WELCOMEPICKUPS'], via: 'Travelpayouts',
    note: 'Tracked only when TRAVELPAYOUTS_MARKER is set; otherwise disclosed as earning nothing.',
  },
  {
    id: 'omio', name: 'Omio', category: 'ground', status: 'pending',
    role: 'Trains & buses', env: [], slotEnv: 'OMIO_AFFILIATE_LINK', via: 'Impact (pending approval)',
    note: 'No link until Impact approval — the tracked link from Impact goes in OMIO_AFFILIATE_LINK.',
  },
  {
    id: 'mozio', name: 'Mozio', category: 'ground', status: 'pending',
    role: 'Airport transfers', env: [], slotEnv: 'MOZIO_AFFILIATE_LINK', via: 'Mozio affiliate (pending)',
    note: 'No link until approved.',
  },
  {
    id: 'raileurope', name: 'Rail Europe', category: 'ground', status: 'pending',
    role: 'Europe trains', env: [], slotEnv: 'RAIL_EUROPE_AFFILIATE_LINK', via: 'Travelpayouts (pending)',
    note: 'No link until the Travelpayouts program is approved.',
  },
  // ---- cruises ----
  {
    id: 'cruisebound', name: 'Cruisebound', category: 'cruises', status: 'pending',
    role: 'Cruises', env: [], slotEnv: 'CRUISEBOUND_AFFILIATE_LINK', via: 'Impact (pending approval)',
    note: 'No link until Impact approval.',
  },
  // ---- traveller experience (data, no commission) ----
  {
    id: 'googleplaces', name: 'Google Places', category: 'experience', status: 'live',
    role: 'Rating + review count, fetched fresh, never stored', env: ['GOOGLE_PLACES_API_KEY'], via: 'Google Cloud',
    note: 'Google terms: ratings are not stored server-side.',
  },
  {
    id: 'youtube', name: 'YouTube', category: 'experience', status: 'live',
    role: 'Recent traveller videos', env: ['YOUTUBE_API_KEY'], via: 'Google Cloud',
    note: 'Search results cached 6 hours.',
  },
  {
    id: 'wikivoyage', name: 'Wikivoyage', category: 'experience', status: 'live',
    role: 'Local tips (CC BY-SA)', env: [], via: 'No key',
    note: 'Free, no account.',
  },
];

export function linkSource(id: string): LinkSource | undefined {
  return LINK_SOURCES.find((s) => s.id === id);
}

// A pending source may show a link only once its slot holds a real
// https link (pasted from the partner dashboard after approval). A bare
// ID or anything else stays "no link" — parameters are never invented.
export function slotLink(id: string, env: Record<string, string | undefined>): string | null {
  const src = linkSource(id);
  if (!src?.slotEnv) return null;
  const v = (env[src.slotEnv] ?? '').trim();
  return /^https:\/\/[^\s]+$/i.test(v) ? v : null;
}

/** May the traveller see a link for this source right now? */
export function linkAllowed(id: string, env: Record<string, string | undefined> = {}): boolean {
  const src = linkSource(id);
  if (!src) return false;
  if (src.status === 'live') return true;
  if (src.status === 'pending') return Boolean(src.plainLinkWhilePending) || slotLink(id, env) !== null;
  return false; // fare_source / not_approved: never a booking link
}

export type SourceStatusRow = {
  name: string;
  category: LinkCategory;
  state: 'ok' | 'test' | 'missing' | 'pending' | 'info';
  detail: string;
  env: string;
};

// /status rows for every link source (keyed live checks for LiteAPI,
// Places and YouTube live on the status page itself).
export function sourceStatusRows(env: Record<string, string | undefined>): SourceStatusRow[] {
  const has = (k: string) => Boolean((env[k] ?? '').trim());
  return LINK_SOURCES.map((s) => {
    const envText = s.slotEnv && !s.env.includes(s.slotEnv) ? [...s.env, `${s.slotEnv} (slot)`].join(', ') : s.env.join(', ') || '— (in code)';
    let state: SourceStatusRow['state'];
    let detail: string;
    if (s.status === 'pending' && s.plainLinkWhilePending) {
      const tracked = s.env.some(has);
      state = tracked ? 'test' : 'pending';
      detail = tracked ? `${s.env.find(has)} set — confirm approval. ${s.via}` : `Awaiting approval · ${s.via} · plain link shown, disclosed as earning nothing`;
    } else if (s.status === 'pending') {
      const link = slotLink(s.id, env);
      state = link ? 'test' : 'pending';
      detail = link ? `Slot filled — link shown; confirm approval. ${s.via}` : `Awaiting approval · ${s.via} · no link shown`;
    } else if (s.status === 'fare_source') {
      state = has(s.env[0]) ? 'info' : 'missing';
      detail = `${has(s.env[0]) ? 'Key set' : 'Key not set'} · fare data only, no commission`;
    } else if (s.status === 'not_approved') {
      state = has(s.env[0]) ? 'test' : 'missing';
      detail = `${has(s.env[0]) ? 'Key set (test data)' : 'Not set'} · no booking links until approved`;
    } else {
      const required = s.env.filter((k) => !/OVERRIDE|_ENV$|MARGIN|CREATIVE_REF|PROGRAM_/.test(k));
      const keyed = required.length > 0 && !['getyourguide', 'klook', 'discovercars'].includes(s.id);
      if (keyed && !has(required[0])) {
        state = 'missing';
        detail = `${required[0]} not set`;
      } else {
        state = 'ok';
        detail = keyed ? `${required[0]} set` : 'Built in';
      }
    }
    return { name: s.name, category: s.category, state, detail: `${detail} — ${s.note}`, env: envText };
  });
}
