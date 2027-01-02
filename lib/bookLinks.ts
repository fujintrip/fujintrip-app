// Book links + commission disclosure — chat column rebuild (Dec 9, 2026),
// extended by the connect-sources build (Dec 9, 2026).
//
// Every resource in the plan carries a real outbound book link. The
// disclosure is PER SOURCE and only claims what is verified:
//
//  - Ignav: booking URLs earn NO commission (verified Nov 2026,
//    lib/ignav.ts) — the old blanket "Fujin earns a commission"
//    label overclaimed for Ignav and is gone.
//  - LetsFG: commission UNVERIFIED (no facts on file) — no claim
//    either way, just where the traveler books and pays.
//  - Viator: Affiliate program active (PID P00333805, 8% confirmed
//    Nov 24, 2026) but the portal API setup is still pending and the
//    MCID that completes link tracking is not on file — disclose
//    with "may earn" until tracking is verified end to end.
//  - Booking.com: affiliate needs the Awin signup (not done) — no
//    commission claim.
//  - Omio: partner/affiliate application pending (form submitted
//    Nov 19, 2026, no affiliate ID yet) — plain link to omio.com,
//    no commission claim. No deep-link pattern is invented; the
//    traveler enters the route and dates on Omio.
//  - DiscoverCars: affiliate approved Dec 15, 2026 (affiliate ID
//    fujintrip, built in; DISCOVERCARS_AFFILIATE_ID env overrides).
//    Verified from the approval email: tracked link is
//    https://www.discovercars.com/?a_aid=fujintrip, and a_aid may be
//    appended to real discovercars.com destination pages (their
//    landing-page generator). Commission is a share of DiscoverCars'
//    profit, so copy says "may earn" and never promises a %. No
//    destination slug is ever guessed — without a verified page the
//    link is the tracked homepage.
//
// Connect-sources additions (Dec 9, 2026) — every one is wired
// behind an env var the user sets in DigitalOcean after creating
// the free account (files/connect-sources-user-steps.md). The IDs
// are public (they ride in the links themselves), so the server
// hands them to the client via GET /api/sources-config; no secret
// ever reaches the browser. Until an ID is configured the link is
// plain and the disclosure says Fujin earns nothing:
//
//  - Expedia (Travel Creator, up to 4%): affiliate wrapper link
//    verified in Creator Toolbox after signup, Dec 12, 2026:
//    expedia.com/affiliate?siteid=1&landingPage=<encoded
//    Hotel-Search>&camref=<EXPEDIA_AFFILIATE_ID>&creativeref=<
//    EXPEDIA_CREATIVE_REF>. camref and creativeref are constant
//    per account; adref is per generated link and omitted.
//  - FareHarbor Distribution (15%) / Walks-Devour food tours (15%):
//    tracked links are generated in their dashboards, so the env
//    value may be a full link template with {city} where the city
//    goes. A bare ID cannot be turned into a tracked link without
//    inventing parameters, so it stays a plain link earning
//    nothing until a template is pasted in.
//  - Civitatis (8–10%): affiliate links carry ?aid=<id>; confirm
//    in the dashboard after signup.
//  - Klook: affiliate account active Dec 14, 2026 (AID 148236,
//    public ID built in like Viator's PID; KLOOK_AFFILIATE_ID env
//    overrides). Verified in the affiliate dashboard Link
//    Converter: append aid=<id> to any www.klook.com link — deep
//    links to activity pages track; s.klook.com short links do
//    not. No city search pattern is on file, so the link is the
//    tracked homepage, never a guessed search URL.
//  - GetYourGuide: partner account active Dec 14, 2026 (partner ID
//    OAG9JIZ — letter O; built in, nothing overrides it). Minimum 8% commission, paid monthly. Verified in
//    the portal link builder: append
//    ?partner_id=<id>&utm_medium=online_publisher to any
//    getyourguide.com city/activity URL. City pages need
//    GetYourGuide's own location id (e.g. new-york-l59), so a city
//    name alone gives the tracked homepage, never a guessed URL.
//  - Travelpayouts bundle (Airalo eSIM, Welcome Pickups taxi,
//    Priority Pass lounge): tp.media/r?marker=<id>&u=<encoded
//    target> — pattern from Travelpayouts' own help center, Dec 9,
//    2026. Per-brand program ids (p=) from the dashboard can be set
//    via TRAVELPAYOUTS_PROGRAM_<BRAND> to complete attribution.
//
// Search URLs are built deterministically from the traveler's own
// destination / dates / party — never invented parameters. Viator
// and Booking.com search patterns verified Dec 9, 2026.

import { TP_PARTNERS, TP_PARTNER_IDS, isTpShortLink, type TpPartner } from './partnerLinks';

export type BookSource =
  | 'ignav'
  | 'letsfg'
  | 'viator'
  | 'booking'
  | 'discovercars'
  | 'omio'
  | 'expedia'
  | 'fareharbor'
  | 'civitatis'
  | 'klook'
  | 'getyourguide'
  | 'walksdevour'
  | 'airalo'
  | 'welcomepickups'
  | 'prioritypass'
  | 'aviasales'
  | 'tiqets'
  | 'cruisebound'
  | 'safetywing'
  | 'vrbo'
  | 'bounce'
  | 'alternativeairlines' // Awin fixed link (lib/partnerCatalog.ts)
  | 'rail' // a railway's own site: no commission
  | 'tourradar' // curated Share links only (lib/tourRadarLinks.ts)
  | 'tripcom' // Trip.com Allianceid links (lib/partnerCatalog.ts)
  | 'bookingcj' // Booking.com through CJ (lib/partnerCatalog.ts)
  | 'kiwi' // Kiwi.com through Stay22 (lib/partnerCatalog.ts)
  | 'carla' // Carla Car Rental, CJ fixed link (lib/partnerCatalog.ts)
  | 'vipcars' // VIP Cars, CJ fixed link (lib/partnerCatalog.ts)
  | 'citypass' // CityPASS, CJ fixed link, its cities only (lib/partnerCatalog.ts)
  | TpPartner; // Travelpayouts short links (lib/partnerLinks.ts)

export const VIATOR_AFFILIATE_PID = 'P00333805';

export const KLOOK_AFFILIATE_ID = '148236';

export const GETYOURGUIDE_PARTNER_ID = 'OAG9JIZ'; // letter O, not zero

export const DISCOVERCARS_AFFILIATE_ID = 'fujintrip';

// Tiqets partner id (owner, Dec 18, 2026). A partner param on a Tiqets
// search link survives its redirect to the city page (checked Dec 18:
// /en/search?q=Lisbon&partner=… → /en/lisbon-attractions-c76528/?partner=…).
export const TIQETS_PARTNER_ID = 'car_source_llc-192442';

export const BOOK_SOURCE_NAMES: Record<BookSource, string> = {
  ignav: 'Ignav',
  letsfg: 'LetsFG',
  viator: 'Viator',
  booking: 'Booking.com',
  discovercars: 'DiscoverCars',
  omio: 'Omio',
  expedia: 'Expedia',
  fareharbor: 'FareHarbor',
  civitatis: 'Civitatis',
  klook: 'Klook',
  getyourguide: 'GetYourGuide',
  walksdevour: 'Walks & Devour',
  airalo: 'Airalo',
  welcomepickups: 'Welcome Pickups',
  prioritypass: 'Priority Pass',
  aviasales: 'Aviasales',
  tiqets: 'Tiqets',
  cruisebound: 'Cruisebound',
  safetywing: 'SafetyWing',
  vrbo: 'Vrbo',
  bounce: 'Bounce',
  alternativeairlines: 'Alternative Airlines',
  rail: 'the railway',
  tourradar: 'TourRadar',
  tripcom: 'Trip.com',
  bookingcj: 'Booking.com',
  kiwi: 'Kiwi.com',
  carla: 'Carla Car Rental',
  vipcars: 'VIP Cars',
  citypass: 'CityPASS',
  ...(Object.fromEntries(TP_PARTNER_IDS.map((id) => [id, TP_PARTNERS[id].name])) as Record<TpPartner, string>),
};

// Public affiliate configuration. Every field is optional; unset
// means "account not created yet" and the link/disclosure stay in
// the earns-nothing state. Served by GET /api/sources-config from
// env vars; never contains a secret.
export type AffiliateConfig = {
  bookingAid?: string; // Booking.com Affiliate Partner ID (aid)
  expediaId?: string; // Travel Creator camref
  expediaCreativeRef?: string; // Travel Creator creativeref
  fareHarborLink?: string; // dashboard link template, may contain {city}
  civitatisId?: string;
  klookId?: string; // overrides built-in KLOOK_AFFILIATE_ID
  discovercarsId?: string; // overrides built-in DISCOVERCARS_AFFILIATE_ID
  walksDevourLink?: string; // dashboard link template, may contain {city}
  travelpayoutsMarker?: string;
  travelpayoutsPrograms?: Partial<Record<'airalo' | 'welcomepickups' | 'prioritypass' | 'aviasales', string>>;
  // Optional: a tracked Aviasales search link copied from the
  // Travelpayouts dashboard, with {origin} {destination} {depart_ddmm}
  // {return_ddmm} {adults} where those go. Without it, the tracked
  // Aviasales homepage (no search parameters are guessed).
  aviasalesTemplate?: string;
  // Pending-source slots (lib/linkSources.ts): env var → tracked link
  // pasted from the partner dashboard after approval. Empty until then,
  // and a pending source shows no link while its slot is empty.
  slots?: Record<string, string | undefined>;
  // Omio FIRSTTRIP10 promo switch (lib/omioPromo.ts); off unless set.
  omioPromo?: boolean;
  // Tiqets: the tracked link from the Tiqets partner dashboard
  // (TIQETS_AFFILIATE_LINK). Its partner= value, when present, overrides
  // the built-in TIQETS_PARTNER_ID.
  tiqetsLink?: string;
  // Cruisebound: read from CRUISEBOUND_AFFILIATE_LINK for the status
  // page only. Since Dec 25, 2026 the card always uses the built-in
  // CRUISEBOUND_LINK, whatever this holds.
  cruiseboundLink?: string;
};

export const EMPTY_AFFILIATES: AffiliateConfig = {};

const clean = (v: string | undefined) => {
  const t = (v ?? '').trim();
  return t ? t : undefined;
};

// True when the link for this source actually carries tracking
// under the given config — the only state in which commission may
// be claimed in copy.
export function linkCarriesTracking(source: BookSource, config: AffiliateConfig = EMPTY_AFFILIATES): boolean {
  switch (source) {
    case 'viator':
      return true; // program active; disclosed with "may" (MCID pending)
    case 'expedia':
      return Boolean(clean(config.expediaId));
    case 'booking':
      return Boolean(clean(config.bookingAid));
    case 'civitatis':
      return Boolean(clean(config.civitatisId));
    case 'klook':
      return true; // account active, AID built in (env may override)
    case 'getyourguide':
      return true; // partner account active, ID built in
    case 'discovercars':
      return true; // affiliate approved, a_aid built in (env may override)
    case 'fareharbor':
      return isLinkTemplate(config.fareHarborLink);
    case 'omio':
      // Approved via Impact; the owner's tracked link is built in since Dec 26, 2026 (lib/partnerCatalog OMIO_LINK).
      return true;
    // Pending programs: a link exists only once the owner pastes the tracked one.
    case 'safetywing':
      return isLinkTemplate(config.slots?.SAFETYWING_AFFILIATE_LINK);
    case 'vrbo':
      return isLinkTemplate(config.slots?.VRBO_AFFILIATE_LINK);
    case 'bounce':
    case 'alternativeairlines': // Awin, joined Dec 22, 2026; tracked link built in
      return true; // commission confirmed Dec 24, 2026; tracked link built in (lib/partnerCatalog.ts)
    case 'walksdevour':
      return isLinkTemplate(config.walksDevourLink);
    case 'tiqets':
      return Boolean(tiqetsPartner(config));
    case 'cruisebound':
      return true; // tracked Impact link built in (CRUISEBOUND_LINK), Dec 25, 2026
    case 'airalo':
    case 'welcomepickups':
    case 'prioritypass':
    case 'aviasales':
      return Boolean(clean(config.travelpayoutsMarker)) || (source === 'aviasales' && isLinkTemplate(config.aviasalesTemplate));
    case 'tourradar':
      return true; // curated Share links only, each with the partner utm_source
    // Built-in tracked links, live since Dec 29, 2026 (lib/linkSources.ts):
    // Trip.com's Allianceid links, Booking.com's CJ link and Kiwi.com
    // through Stay22's aid (lib/partnerCatalog.ts).
    case 'tripcom':
    case 'bookingcj':
    case 'kiwi':
      return true;
    // CJ fixed links already on the car and tours search results (owner, Dec 24 2026),
    // offered in the planner since the partner wiring of Jan 2, 2027.
    case 'carla':
    case 'vipcars':
    case 'citypass':
      return true;
    default:
      // The Travelpayouts short links carry their tracking in the link itself.
      return (TP_PARTNER_IDS as string[]).includes(source) && isTpShortLink(TP_PARTNERS[source as TpPartner].url);
  }
}

function isLinkTemplate(value: string | undefined): boolean {
  const t = clean(value);
  return Boolean(t && /^https:\/\//i.test(t));
}

// The disclosure line under every book link. Never a blanket claim:
// commission is claimed only where a program is verified active or
// the configured link actually carries tracking.
export function commissionDisclosure(source: BookSource, config: AffiliateConfig = EMPTY_AFFILIATES): string {
  const name = BOOK_SOURCE_NAMES[source];
  if (source === 'ignav') {
    return 'You book and pay on the provider’s site. Fujin earns nothing on this fare.';
  }
  if (source === 'letsfg') {
    return 'You book and pay on LetsFG’s site. Fujin earns nothing on this fare.';
  }
  // TourRadar credit is unconfirmed (no cbpid in the Share links): no
  // earning claim until verified (owner, Dec 25 2026). The link is unchanged.
  if (source === 'tourradar') return 'You book and pay on TourRadar, with the tour operator.';
  if (linkCarriesTracking(source, config)) {
    return `You book and pay on ${name}. Fujin may earn a commission if you book through this link — it costs you nothing extra.`;
  }
  return `You book and pay on ${name} — Fujin earns nothing on this link.`;
}

// True only where commission may be claimed in copy.
export function earnsCommission(source: BookSource, config: AffiliateConfig = EMPTY_AFFILIATES): boolean {
  if (source === 'tourradar') return false; // unconfirmed credit, see commissionDisclosure
  return linkCarriesTracking(source, config);
}

export function bookLinkLabel(source: BookSource, place?: string): string {
  const name = BOOK_SOURCE_NAMES[source];
  if (source === 'discovercars') return `Rental cars on ${name} ↗`;
  if (source === 'fareharbor') return place ? `More experiences in ${place} on ${name} ↗` : `Experiences on ${name} ↗`;
  if (source === 'civitatis') return place ? `Tours in ${place} on ${name} ↗` : `Tours on ${name} ↗`;
  if (source === 'klook') return `Activities on ${name} ↗`;
  if (source === 'getyourguide') return `Activities on ${name} ↗`;
  if (source === 'walksdevour') return place ? `Food tours in ${place} on ${name} ↗` : `Food tours on ${name} ↗`;
  if (source === 'airalo') return `Travel eSIM on ${name} ↗`;
  if (source === 'welcomepickups') return place ? `Airport taxi in ${place} on ${name} ↗` : `Airport taxi on ${name} ↗`;
  if (source === 'prioritypass') return `Airport lounge access on ${name} ↗`;
  return place ? `Book in ${place} on ${name} ↗` : `Book on ${name} ↗`;
}

// Viator activity search for one city, carrying the Affiliate PID.
// Pattern verified Dec 9, 2026 (viator.com/searchResults/all?text=…).
// The MCID that completes tracking is set in the Viator portal and is
// not on file yet — hence the cautious "may earn" disclosure above.
export function viatorSearchUrl(city: string): string {
  const params = new URLSearchParams({
    text: city,
    pid: VIATOR_AFFILIATE_PID,
    medium: 'link',
  });
  return `https://www.viator.com/searchResults/all?${params.toString()}`;
}

// Booking.com stay search for one stop: city, the plan's suggested
// check-in/check-out dates, and the party. Pattern verified Dec 9,
// 2026. ss is free text — Booking.com resolves the place itself.
export function bookingSearchUrl(input: {
  city: string;
  checkin: string; // YYYY-MM-DD
  checkout: string; // YYYY-MM-DD
  adults: number;
  childrenAges?: number[];
}, config: AffiliateConfig = EMPTY_AFFILIATES): string {
  const params = new URLSearchParams({
    ss: input.city,
    checkin: input.checkin,
    checkout: input.checkout,
    group_adults: String(Math.max(1, input.adults)),
    no_rooms: '1',
    selected_currency: 'USD',
    lang: 'en-us',
  });
  const ages = (input.childrenAges ?? []).filter((a) => a >= 0 && a <= 17).slice(0, 6);
  if (ages.length) {
    params.set('group_children', String(ages.length));
    for (const age of ages) params.append('age', String(age));
  }
  // Booking.com affiliate links carry the partner id as aid=<id>.
  const aid = clean(config.bookingAid);
  if (aid) params.set('aid', aid);
  return `https://www.booking.com/searchresults.html?${params.toString()}`;
}

// Expedia stay search for one stop. Plain: Hotel-Search deep link
// (destination / startDate / endDate / sort). With the Travel
// Creator camref configured, the search URL rides inside the
// affiliate wrapper verified in Creator Toolbox on Dec 12, 2026:
// expedia.com/affiliate?siteid=1&landingPage=<encoded search>
// &camref=<id>&creativeref=<ref>. adref is per generated link in
// the Toolbox and is omitted rather than invented.
export function expediaSearchUrl(
  input: { city: string; checkin: string; checkout: string },
  config: AffiliateConfig = EMPTY_AFFILIATES
): string {
  const params = new URLSearchParams({
    destination: input.city,
    startDate: input.checkin,
    endDate: input.checkout,
    sort: 'RECOMMENDED',
  });
  const search = `https://www.expedia.com/Hotel-Search?${params.toString()}`;
  const id = clean(config.expediaId);
  if (!id) return search;
  const wrapper = new URLSearchParams({
    siteid: '1',
    landingPage: search,
    camref: id,
  });
  const creativeRef = clean(config.expediaCreativeRef);
  if (creativeRef) wrapper.set('creativeref', creativeRef);
  return `https://www.expedia.com/affiliate?${wrapper.toString()}`;
}

// Expedia home, for "Search on Expedia" (flights: no verified Expedia
// flight-search deep link is on file, so the traveller searches there).
// Same Creator Toolbox wrapper as the stay search when a camref is set.
export function expediaHomeUrl(config: AffiliateConfig = EMPTY_AFFILIATES): string {
  const home = 'https://www.expedia.com/';
  const id = clean(config.expediaId);
  if (!id) return home;
  const wrapper = new URLSearchParams({ siteid: '1', landingPage: home, camref: id });
  const creativeRef = clean(config.expediaCreativeRef);
  if (creativeRef) wrapper.set('creativeref', creativeRef);
  return `https://www.expedia.com/affiliate?${wrapper.toString()}`;
}

// Dashboard-template links (FareHarbor, Walks & Devour): the env
// value is a tracked link copied from the partner dashboard, with
// {city} where the city belongs. Without a template the link is
// the plain homepage and earns nothing — parameters are never
// invented to fake tracking.
function templateUrl(template: string | undefined, city: string, fallback: string): string {
  if (!isLinkTemplate(template)) return fallback;
  return (template as string).split('{city}').join(encodeURIComponent(city));
}

export function fareHarborUrl(city: string, config: AffiliateConfig = EMPTY_AFFILIATES): string {
  return templateUrl(config.fareHarborLink, city, 'https://fareharbor.com/');
}

export function walksDevourUrl(city: string, config: AffiliateConfig = EMPTY_AFFILIATES): string {
  return templateUrl(config.walksDevourLink, city, 'https://www.walksdevour.com/');
}

// Civitatis tours. Affiliate links carry ?aid=<id> (confirm in the
// dashboard after signup); without an ID, plain homepage.
export function civitatisUrl(city: string, config: AffiliateConfig = EMPTY_AFFILIATES): string {
  const id = clean(config.civitatisId);
  const base = 'https://www.civitatis.com/en/';
  void city; // city deep links come from the dashboard; never guessed
  return id ? `${base}?aid=${encodeURIComponent(id)}` : base;
}

// Klook activities. Account active Dec 14, 2026 (AID 148236).
// Verified pattern: aid=<id> appended to any www.klook.com link
// tracks, including activity deep links. No verified city search
// pattern is on file, so this is the tracked homepage — the
// traveler searches their city on Klook. Never guess parameters.
export function klookUrl(config: AffiliateConfig = EMPTY_AFFILIATES): string {
  const id = clean(config.klookId) ?? KLOOK_AFFILIATE_ID;
  return `https://www.klook.com/?aid=${encodeURIComponent(id)}`;
}

// GetYourGuide. Partner account active Dec 14, 2026 (OAG9JIZ).
// Verified pattern (portal link builder): any getyourguide.com
// city/activity URL + partner_id=<id>&utm_medium=online_publisher.
// getyourguideTrack() adds that to a real GetYourGuide URL (e.g. a
// city page like /new-york-l59/ taken from the site); anything that
// isn't a getyourguide.com https URL falls back to the homepage.
export function getyourguideTrack(target: string, config: AffiliateConfig = EMPTY_AFFILIATES): string {
  void config; // the verified id is the only one ever sent (owner, Dec 18, 2026)
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    url = new URL('https://www.getyourguide.com/');
  }
  if (url.protocol !== 'https:' || !/(^|\.)getyourguide\.com$/i.test(url.hostname)) {
    url = new URL('https://www.getyourguide.com/');
  }
  url.searchParams.set('partner_id', GETYOURGUIDE_PARTNER_ID);
  url.searchParams.set('utm_medium', 'online_publisher');
  return url.toString();
}

// The activities link for a trip. City pages need GetYourGuide's own
// location id, which a city name doesn't give us, so this is the
// tracked homepage (the traveler searches their city there) — never a
// guessed search URL. city is accepted for the call shape only.
export function getyourguideUrl(city?: string, config: AffiliateConfig = EMPTY_AFFILIATES): string {
  void city;
  return getyourguideTrack('https://www.getyourguide.com/', config);
}

// Travelpayouts bundle: one marker wraps any brand target in the
// tp.media redirect (pattern from Travelpayouts' help center).
// Without a marker the link goes straight to the brand and earns
// nothing. A per-brand program id (p=) from the dashboard, when
// configured, completes attribution.
const TRAVELPAYOUTS_TARGETS: Record<'airalo' | 'welcomepickups' | 'prioritypass' | 'aviasales', string> = {
  airalo: 'https://www.airalo.com/',
  welcomepickups: 'https://www.welcomepickups.com/',
  prioritypass: 'https://www.prioritypass.com/',
  aviasales: 'https://www.aviasales.com/',
};

export function travelpayoutsUrl(
  brand: 'airalo' | 'welcomepickups' | 'prioritypass' | 'aviasales',
  config: AffiliateConfig = EMPTY_AFFILIATES
): string {
  const target = TRAVELPAYOUTS_TARGETS[brand];
  const marker = clean(config.travelpayoutsMarker);
  if (!marker) return target;
  const params = new URLSearchParams({ marker });
  const program = clean(config.travelpayoutsPrograms?.[brand]);
  if (program) params.set('p', program);
  params.set('u', target);
  return `https://tp.media/r?${params.toString()}`;
}

// DiscoverCars. Affiliate approved Dec 15, 2026 (ID fujintrip).
// Verified pattern (approval email): a_aid=<id> on any real
// discovercars.com page — the homepage or a destination page made
// with their landing-page generator. discovercarsTrack() adds it to
// a real DiscoverCars https URL; anything else falls back to the
// homepage. Search itself needs DiscoverCars' numeric location IDs,
// so the traveler enters pickup city and dates there.
export function discovercarsTrack(target: string, config: AffiliateConfig = EMPTY_AFFILIATES): string {
  const id = clean(config.discovercarsId) ?? DISCOVERCARS_AFFILIATE_ID;
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    url = new URL('https://www.discovercars.com/');
  }
  if (url.protocol !== 'https:' || !/(^|\.)discovercars\.com$/i.test(url.hostname)) {
    url = new URL('https://www.discovercars.com/');
  }
  url.searchParams.set('a_aid', id);
  return url.toString();
}

// The rental-car link for a trip: the tracked homepage. No verified
// destination page is on file, and slugs are never guessed.
export function discovercarsUrl(config: AffiliateConfig = EMPTY_AFFILIATES): string {
  return discovercarsTrack('https://www.discovercars.com/', config);
}

// Older name kept for existing callers.
export const discoverCarsUrl = discovercarsUrl;

// True when the plan itself involves driving: a transport item that
// mentions a car, a drive or a road trip. Only then does the AI
// planner show a rental-car link — never on a city break by metro.
const CAR_WORDS = /\b(car|cars|rental car|car rental|car hire|hire car|rent a car|drive|driving|road ?trip|self-drive)\b/i;
export function tripInvolvesDriving(plan: {
  title?: string;
  summary?: string;
  days?: { activities?: { kind?: string; title?: string; description?: string }[] }[];
}): boolean {
  if (/\b(road ?trip|self-drive)\b/i.test(`${plan.title ?? ''} ${plan.summary ?? ''}`)) return true;
  // Rail and cable "cars" are not rental cars.
  const NOT_RENTAL = /\b(cable|tram|sleeper|dining|street|funicular|train|railway|buffet) ?cars?\b/gi;
  return (plan.days ?? []).some((d) =>
    (d.activities ?? []).some(
      (a) => a.kind === 'transport' && CAR_WORDS.test(`${a.title ?? ''} ${a.description ?? ''}`.replace(NOT_RENTAL, ''))
    )
  );
}

// Omio train/bus search. No affiliate ID yet (application pending)
// and no verified deep-link pattern on file, so this is the plain
// homepage — the card tells the traveler to enter the route and
// dates there. Never guess parameters.
export function omioUrl(): string {
  return 'https://www.omio.com/';
}

// Aviasales flights (Travelpayouts, Dec 16, 2026). The tracked link is
// the Travelpayouts redirect around aviasales.com (same verified tp.media
// pattern as the rest of the bundle). A search deep link is built ONLY
// from a template the owner copies from the Travelpayouts dashboard
// (AVIASALES_LINK_TEMPLATE) — the search URL format was not verifiable
// from public docs, so it is never assembled from a guessed pattern.
export function aviasalesUrl(
  input: { origin: string | null; destination: string | null; depart: string | null; ret: string | null; adults: number },
  config: AffiliateConfig = EMPTY_AFFILIATES
): { url: string; deep: boolean } {
  const tpl = clean(config.aviasalesTemplate);
  const ddmm = (iso: string | null) => (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}${iso.slice(5, 7)}` : '');
  if (tpl && isLinkTemplate(tpl) && input.origin && input.destination && ddmm(input.depart)) {
    const fill = (t: string) =>
      t
        .split('{origin}').join(encodeURIComponent(input.origin as string))
        .split('{destination}').join(encodeURIComponent(input.destination as string))
        .split('{depart_ddmm}').join(ddmm(input.depart))
        .split('{return_ddmm}').join(ddmm(input.ret))
        .split('{adults}').join(String(Math.max(1, input.adults)));
    return { url: fill(tpl), deep: true };
  }
  return { url: travelpayoutsUrl('aviasales', config), deep: false };
}

/** The Tiqets partner id: the dashboard link's partner= value, else the built-in id. */
export function tiqetsPartner(config: AffiliateConfig = EMPTY_AFFILIATES): string | null {
  const link = clean(config.tiqetsLink);
  if (link) {
    try {
      const u = new URL(link);
      const p = (u.searchParams.get('partner') ?? '').trim();
      if (/tiqets\.com$/i.test(u.hostname) && /^[A-Za-z0-9_-]{3,80}$/.test(p)) return p;
    } catch {
      /* not a URL: fall back to the built-in id */
    }
  }
  return TIQETS_PARTNER_ID;
}

// Tiqets ticket search for a city or a sight, carrying our partner id.
export function tiqetsSearchUrl(query: string, config: AffiliateConfig = EMPTY_AFFILIATES): string {
  const params = new URLSearchParams({ q: query, partner: tiqetsPartner(config) ?? TIQETS_PARTNER_ID });
  return `https://www.tiqets.com/en/search?${params.toString()}`;
}

/** Cruisebound's tracked Impact link, owner-given Dec 25, 2026. Used exactly
 *  as given: no search parameters are added. */
export const CRUISEBOUND_LINK = 'https://cruisebound.sjv.io/VOGqAM';

/** Cruisebound: always the built-in tracked link (the env value no longer
 *  changes it, so a stale or placeholder env link can't replace it). */
export function cruiseboundUrl(_config: AffiliateConfig = EMPTY_AFFILIATES): string {
  return CRUISEBOUND_LINK;
}

// Klook search for a city, tracked. Verified Dec 16, 2026: the page
// https://www.klook.com/search/result/?query=<city> exists ("Results for
// <city>"), and aid=<id> on any www.klook.com link tracks (dashboard
// Link Converter, Dec 14, 2026).
export function klookSearchUrl(city: string, config: AffiliateConfig = EMPTY_AFFILIATES): string {
  const id = clean(config.klookId) ?? KLOOK_AFFILIATE_ID;
  const params = new URLSearchParams({ query: city, aid: id });
  return `https://www.klook.com/search/result/?${params.toString()}`;
}
