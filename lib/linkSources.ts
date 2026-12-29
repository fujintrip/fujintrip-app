import { OMIO_LINK } from './partnerCatalog';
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

export type LinkCategory =
  | 'flights'
  | 'hotels'
  | 'activities'
  | 'food'
  | 'ground'
  | 'cruises'
  | 'insurance'
  | 'extras'
  | 'experience';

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
  /** Live through built-in links already; the slot only adds one more
   * link, so an empty slot does not turn the source off (Vrbo). */
  slotOptional?: boolean;
  /** Data sources that work only once a key / endpoint is configured
   * (Muse supplies it). Unset → the source is off, never faked. */
  keyEnv?: string;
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
    env: ['BOOKING_AFFILIATE_ID'], via: 'Booking.com affiliate ID (planner link only)', plainLinkWhilePending: true,
    note: 'The planner\'s own Booking.com search link: plain, disclosed as earning nothing, until BOOKING_AFFILIATE_ID is set. The tracked CJ link on search pages already earns (row "Booking.com (CJ)").',
  },
  {
    id: 'bookingcj', name: 'Booking.com (CJ)', category: 'hotels', status: 'live',
    role: 'Booking.com cards on search pages (tracked CJ link)', env: [], via: 'CJ (lib/partnerCatalog.ts)',
    note: 'Tracked CJ link built in, used as given. Status corrected Dec 29, 2026.',
  },
  // ---- activities ----
  {
    id: 'viator', name: 'Viator', category: 'activities', status: 'live',
    role: 'Tours & tickets search', env: [], via: 'Viator Partner Programme (PID P00333805)',
    note: 'PID built in.',
  },
  {
    id: 'getyourguide', name: 'GetYourGuide', category: 'activities', status: 'live',
    role: 'Tours & activities', env: [], via: 'GetYourGuide partner portal (OAG9JIZ)',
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
    id: 'fareharbor', name: 'FareHarbor', category: 'activities', status: 'pending',
    role: 'Local operators', env: ['FAREHARBOR_AFFILIATE_LINK'], slotEnv: 'FAREHARBOR_AFFILIATE_LINK', via: 'FareHarbor Distribution (pending)',
    note: 'Not shown to travellers until approved.',
  },
  // ---- activities: Tiqets ----
  {
    id: 'tiqets', name: 'Tiqets', category: 'activities', status: 'live',
    role: 'Museum & attraction tickets (partner=car_source_llc-192442)', env: ['TIQETS_AFFILIATE_LINK'], via: 'Tiqets partner programme',
    note: 'Partner id built in; the partner= value of TIQETS_AFFILIATE_LINK overrides it. Links are Tiqets searches (verified Dec 18, 2026 to keep partner= through the redirect). No Tiqets prices are fetched.',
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
    id: 'omio', name: 'Omio', category: 'ground', status: 'live',
    role: 'Trains & buses between cities', env: [], slotEnv: 'OMIO_AFFILIATE_LINK', via: 'Impact',
    note: 'Approved (Dec 16, 2026). Dec 26, 2026: the owner-given tracked link https://omio.sjv.io/Agb55R is built in (an OMIO_AFFILIATE_LINK value, if set, wins). No route parameters are added to it.',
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
    id: 'cruisebound', name: 'Cruisebound', category: 'cruises', status: 'live',
    role: 'Cruises (cruise choice cards and the Cruises tab)', env: [], via: 'Impact',
    note: 'Tracked Impact link built in: https://cruisebound.sjv.io/VOGqAM, used exactly as given (no cruise search parameters added). CRUISEBOUND_AFFILIATE_LINK no longer changes it. No cruise prices are fetched: cruise cards show planning estimates only.',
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

  // ---- sign-up checklist, Dec 16, 2026 (docs/supplier-signups-checklist-2026-12-16.md) ----
  // Pending: no link and no claim until Muse pastes the approved
  // tracked link / ID into the slot env var. Dec 29, 2026: Aviasales,
  // Kiwi.com, Trip.com, Agoda and Vrbo were already wired through
  // lib/partnerCatalog.ts (Stay22, Trip.com) and Travelpayouts, so they
  // are live here; this list had not been updated.
  {
    id: 'aviasales', name: 'Aviasales (Travelpayouts)', category: 'flights', status: 'live',
    role: 'Flight search with commission', env: ['TRAVELPAYOUTS_MARKER', 'TRAVELPAYOUTS_PROGRAM_AVIASALES', 'AVIASALES_LINK_TEMPLATE'], via: 'Travelpayouts',
    note: 'Tracked when TRAVELPAYOUTS_MARKER and AVIASALES_LINK_TEMPLATE are set (lib/bookLinks.ts). Status corrected Dec 29, 2026.',
  },
  {
    id: 'kiwi', name: 'Kiwi.com (Stay22)', category: 'flights', status: 'live',
    role: 'Flights incl. virtual interlining (flight search and the planner flight step)', env: [], via: 'Stay22 Allez (aid fujintrip, lib/partnerCatalog.ts)',
    note: 'Built-in Stay22 link. Status corrected Dec 29, 2026.',
  },
  {
    id: 'tripcom', name: 'Trip.com', category: 'flights', status: 'live',
    role: 'Flights, hotels and trains (Asia strength)', env: [], via: 'Trip.com affiliate (lib/partnerCatalog.ts)',
    note: 'Tracked Trip.com links built in, used as given. Status corrected Dec 29, 2026.',
  },
  {
    id: 'agoda', name: 'Agoda (Stay22)', category: 'hotels', status: 'live',
    role: 'Hotels (Asia strength): hotel search and the planner stay step', env: [], via: 'Stay22 Allez (aid fujintrip, lib/partnerCatalog.ts)',
    note: 'Built-in Stay22 link. Status corrected Dec 29, 2026.',
  },
  {
    id: 'hostelworld', name: 'Hostelworld', category: 'hotels', status: 'pending',
    role: 'Hostels (budget travellers)', env: [], slotEnv: 'HOSTELWORLD_AFFILIATE_LINK', via: 'Hostelworld affiliate',
    note: 'No link until approved.',
  },
  {
    id: 'vrbo', name: 'Vrbo', category: 'hotels', status: 'live', slotOptional: true,
    role: 'Holiday homes (families, groups)', env: [], slotEnv: 'VRBO_AFFILIATE_LINK', via: 'Stay22 Allez (built in) + Expedia Group link (slot)',
    note: 'Stay22 cards earn without the slot; VRBO_AFFILIATE_LINK adds the planner\'s whole-home link. Status corrected Dec 29, 2026.',
  },
  {
    id: 'thefork', name: 'TheFork', category: 'food', status: 'pending',
    role: 'Restaurant bookings (Europe)', env: [], slotEnv: 'THEFORK_AFFILIATE_LINK', via: 'TheFork affiliate',
    note: 'No link until approved.',
  },
  {
    id: 'opentable', name: 'OpenTable', category: 'food', status: 'pending',
    role: 'Restaurant bookings (US/UK)', env: [], slotEnv: 'OPENTABLE_AFFILIATE_LINK', via: 'OpenTable affiliate',
    note: 'No link until approved.',
  },
  {
    id: 'eatwith', name: 'Eatwith', category: 'food', status: 'pending',
    role: 'Dinners in locals’ homes, food experiences', env: [], slotEnv: 'EATWITH_AFFILIATE_LINK', via: 'Eatwith affiliate',
    note: 'No link until approved.',
  },
  {
    id: 'cookly', name: 'Cookly', category: 'food', status: 'pending',
    role: 'Cooking classes', env: [], slotEnv: 'COOKLY_AFFILIATE_LINK', via: 'Cookly affiliate',
    note: 'No link until approved.',
  },
  {
    id: 'ferryhopper', name: 'Ferryhopper', category: 'ground', status: 'pending',
    role: 'Ferries (Greek islands, Mediterranean)', env: [], slotEnv: 'FERRYHOPPER_AFFILIATE_LINK', via: 'Ferryhopper affiliate',
    note: 'No link until approved.',
  },
  {
    id: '12go', name: '12Go', category: 'ground', status: 'pending',
    role: 'Trains, buses, ferries in Asia', env: [], slotEnv: 'TWELVEGO_AFFILIATE_LINK', via: '12Go affiliate / Travelpayouts',
    note: 'No link until approved.',
  },
  {
    id: 'safetywing', name: 'SafetyWing', category: 'insurance', status: 'pending',
    role: 'Travel medical insurance', env: [], slotEnv: 'SAFETYWING_AFFILIATE_LINK', via: 'SafetyWing ambassador program',
    note: 'No link until approved; insurance copy must never give advice.',
  },
  {
    id: 'visitorscoverage', name: 'VisitorsCoverage', category: 'insurance', status: 'pending',
    role: 'Travel insurance comparison', env: [], slotEnv: 'VISITORSCOVERAGE_AFFILIATE_LINK', via: 'VisitorsCoverage affiliate',
    note: 'No link until approved.',
  },
  {
    id: 'ekta', name: 'EKTA', category: 'insurance', status: 'pending',
    role: 'Travel insurance', env: [], slotEnv: 'EKTA_AFFILIATE_LINK', via: 'Travelpayouts (program join)',
    note: 'No link until approved.',
  },
  {
    id: 'bounce', name: 'Bounce', category: 'extras', status: 'live',
    role: 'Luggage storage', env: [], via: 'Bounce affiliate (commission confirmed by the owner, Dec 24, 2026)',
    note: 'Built-in tracked link https://go.bounce.com/FUJINTRIP85682564936. Opens Bounce, not a search: no price is shown.',
  },
  {
    id: 'kiwitaxi', name: 'Kiwitaxi / GetTransfer', category: 'ground', status: 'live',
    role: 'Airport and city transfers (planner arrival step, transfers shelf)', env: [], via: 'Travelpayouts (lib/partnerLinks.ts)',
    note: 'Tracked Travelpayouts short links built in. Added to this list Dec 29, 2026.',
  },
  {
    id: 'tppartners', name: 'Travelpayouts partners', category: 'extras', status: 'live',
    role: 'eSIMs (Yesim, Saily), city passes (Go City), luggage (Radical Storage), tours (KKday, WeGoTrip), flight-delay claims (AirHelp, Compensair), cars (Economybookings, AutoEurope, QEEQ, Localrent), bikes (BikesBooking)', env: [], via: 'Travelpayouts (lib/partnerLinks.ts)',
    note: 'Tracked Travelpayouts short links built in. Added to this list Dec 29, 2026.',
  },
  {
    id: 'cjpartners', name: 'CJ partners', category: 'extras', status: 'live',
    role: 'Expedia (CJ), Alternative Airlines, Iberia, CityPASS, Carla, VIPCars', env: [], via: 'CJ / Awin (lib/partnerCatalog.ts)',
    note: 'Tracked links built in, used as given. Added to this list Dec 29, 2026.',
  },
  {
    id: 'stay22', name: 'Stay22 (other sites)', category: 'hotels', status: 'live',
    role: 'Booking.com, Hotels.com, Expedia, Klook, GetYourGuide, Viator, Omio and Airalo cards on search pages', env: [], via: 'Stay22 Allez (aid fujintrip, lib/partnerCatalog.ts)',
    note: 'Built-in Stay22 links. Added to this list Dec 29, 2026.',
  },
  {
    id: 'sherpa', name: 'Sherpa', category: 'extras', status: 'pending',
    role: 'Visa / entry requirements', env: [], slotEnv: 'SHERPA_AFFILIATE_LINK', via: 'Sherpa affiliate / API',
    note: 'No link until approved; entry rules always say "check official sources".',
  },

  // ---- local depth (Dec 16, 2026): data sources, no commission ----
  {
    id: 'wikipedia', name: 'Wikipedia / Wikimedia Commons', category: 'experience', status: 'live',
    role: 'Landmark descriptions, nearby landmarks, CC photos with author + licence', env: [], via: 'No key (descriptive User-Agent)',
    note: 'CC BY-SA text; photos shown only with author and licence from Commons.',
  },
  {
    id: 'weatherapi', name: 'WeatherAPI.com', category: 'experience', status: 'live',
    role: 'Weather forecast for trip dates (free plan: next 3 days; used before Open-Meteo)', env: [], keyEnv: 'WEATHERAPI_API_KEY', via: 'weatherapi.com',
    note: 'Free plan allows commercial use; credit "Powered by WeatherAPI.com" (required) and its disclaimer line are shown; forecasts cached ≤ 24 h (we keep 3 h). Dates past the returned range say when the forecast opens.',
  },
  {
    id: 'tripadvisor', name: 'Tripadvisor', category: 'experience', status: 'live',
    role: 'Rating, review count, up to 5 reviews and photos for a restaurant, sight or hotel — only when the traveler opens its "Tripadvisor reviews" fold-out', env: [], keyEnv: 'TRIPADVISOR_API_KEY', via: 'Tripadvisor Terra Discover (terra.tripadvisor.com; a Terra key — legacy Content API keys stopped Aug 31, 2026)',
    note: 'Server-side only. Billed per entity (every entity treated as paid, list $0.015). A fold-out costs at most 3 entities and is refused before any call past the 1,000 free lookups (paid use only when TRIPADVISOR_PAID_MONTHLY_ENTITIES is set), TRIPADVISOR_DAILY_ENTITY_CAP (default 60) or TRIPADVISOR_PLAN_ENTITY_CAP (default 30). OFF unless TRIPADVISOR_FOLDOUT=on: Terra terms 3.4.5 bar showing it beside other reviews or ratings (owner decision pending), so preview debugging only. Never on chat messages, never in the PDF. Only location IDs are cached (Terra policy); content shown as returned, marked and linked back to Tripadvisor.',
  },
  {
    id: 'geoapify', name: 'Geoapify', category: 'experience', status: 'live',
    role: 'Nearby restaurants & cafés, real walking / transit times between stops', env: [], keyEnv: 'GEOAPIFY_API_KEY', via: 'geoapify.com (free plan, 3,000 credits/day)',
    note: 'Attribution "Powered by Geoapify" + © OpenStreetMap contributors shown. Capped at GEOAPIFY_DAILY_CAP (default 2500) calls/day; places cached 24 h.',
  },
  {
    id: 'openmeteo', name: 'Open-Meteo', category: 'experience', status: 'live',
    role: 'Weather forecast for trip dates (16 days ahead)', env: [], keyEnv: 'OPEN_METEO_API_KEY', via: 'open-meteo.com/en/pricing (commercial plan)',
    note: 'Free API is non-commercial only (their terms) — Fujin earns commission, so a paid key is needed. CC BY 4.0, attribution "Weather data by Open-Meteo.com".',
  },
  {
    id: 'ticketmaster', name: 'Ticketmaster Discovery', category: 'experience', status: 'live',
    role: 'Events on the trip dates near each city', env: [], keyEnv: 'TICKETMASTER_API_KEY', via: 'developer.ticketmaster.com',
    note: 'Muse: confirm commercial use is allowed (terms item 11) — the Ticketmaster affiliate program may be the route.',
  },
  {
    id: 'foursquare', name: 'Foursquare Places', category: 'experience', status: 'live',
    role: 'Nearby restaurants and cafés (name, category, distance)', env: [], keyEnv: 'FOURSQUARE_API_KEY', via: 'foursquare.com/developers (service key)',
    note: 'Pro fields only; rating/price are Premium (not requested). Storage terms to confirm at sign-up — cached in memory only.',
  },
  {
    id: 'overpass', name: 'OpenStreetMap (Overpass)', category: 'experience', status: 'live',
    role: 'Opening hours, official websites, nearby restaurants & markets', env: [], keyEnv: 'OVERPASS_URL', via: 'Self-hosted or paid Overpass endpoint',
    note: 'The public overpass-api.de server forbids commercial use — set OVERPASS_URL to an own/paid endpoint. © OpenStreetMap contributors (ODbL).',
  },
  {
    id: 'reddit', name: 'Reddit Data API', category: 'experience', status: 'pending',
    role: 'Traveller threads in local tips', env: ['REDDIT_TIPS_ENABLED'], via: 'Reddit Data API commercial application',
    note: 'OFF unless REDDIT_TIPS_ENABLED=true — set only after commercial approval.',
  },
  {
    id: 'socialembeds', name: 'TikTok / Instagram (curated)', category: 'experience', status: 'live',
    role: 'Hand-picked videos/posts per city, by URL only', env: [], via: 'lib/socialEmbeds.ts (no search, no scraping)',
    note: 'TikTok via its official player embed; Instagram as a link card (its oEmbed needs a Meta token).',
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
  if (/^https:\/\/[^\s]+$/i.test(v)) return v;
  // Omio: the owner gave the tracked Impact link on Dec 26, 2026; it is the
  // built-in link when the slot is empty.
  return id === 'omio' ? OMIO_LINK : null;
}

/** May the traveller see a link for this source right now? */
export function linkAllowed(id: string, env: Record<string, string | undefined> = {}): boolean {
  const src = linkSource(id);
  if (!src) return false;
  // A live source whose link comes only from a slot (Omio): no slot, no link.
  if (src.status === 'live') return src.slotEnv && !src.keyEnv && !src.slotOptional ? slotLink(id, env) !== null : true;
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
    const envList = [...s.env, ...(s.keyEnv ? [s.keyEnv] : [])];
    const envText = s.slotEnv && !s.env.includes(s.slotEnv) ? [...envList, `${s.slotEnv} (slot)`].join(', ') : envList.join(', ') || '— (in code)';
    let state: SourceStatusRow['state'];
    let detail: string;
    if (s.keyEnv) {
      const set = has(s.keyEnv);
      state = set ? 'ok' : s.status === 'pending' ? 'pending' : 'missing';
      detail = set ? `${s.keyEnv} set` : `Off until ${s.keyEnv} is set (${s.via})`;
    } else if (s.status === 'live' && s.slotEnv) {
      const link = slotLink(s.id, env);
      state = link || s.slotOptional ? 'ok' : 'missing';
      detail = link
        ? `${s.slotEnv} set — tracked link shown`
        : s.slotOptional
          ? `Built in · ${s.slotEnv} not set (optional extra link)`
          : `Off until ${s.slotEnv} holds the tracked https link (${s.via})`;
    } else if (s.id === 'reddit') {
      const on = (env.REDDIT_TIPS_ENABLED ?? '').trim().toLowerCase() === 'true';
      state = on ? 'test' : 'pending';
      detail = on ? 'ON — confirm the commercial approval exists' : 'Off (REDDIT_TIPS_ENABLED not true)';
    } else if (s.status === 'pending' && s.plainLinkWhilePending) {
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
