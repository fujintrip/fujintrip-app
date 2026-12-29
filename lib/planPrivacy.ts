// lib/planPrivacy.ts
// New file. Pure functions, no database or framework imports, so it is safe to drop in.
// 1) decideVisibility: plans are PRIVATE unless the owner explicitly chose public.
// 2) maskPlanForPublic: the copy anyone else sees when a plan is public.
//
// Fujin adaptations (Dec 27, 2026), checked against a real TripPlan; the
// owner's 7 tests pass unchanged:
//  - the key rule removes "notes", not "note": tier notes and dish notes
//    are itinerary text, not private notes;
//  - an address needs a real address shape: "12 Rua Augusta" and
//    "221B Baker Street" go, "tram 28 via Graça" and "all the way" stay;
//    "Apt 4B" goes, "room for dessert" and "flat fare" stay;
//  - checkedAt / createdAt / updatedAt are machine timestamps (when a price
//    was seen), kept as they are so the "checked on" labels still work;
//  - a photo's creditUrl is a link, kept like the other links;
//  - a link that carries an exact date (2027-05-03) is dropped: the page
//    rebuilds the tracked partner link from the public plan, without dates.

export type Visibility = 'private' | 'public';

export interface VisibilityInput {
  /** What the owner asked for in THIS request. undefined = no explicit choice (auto-save). */
  requested?: Visibility;
  /** Visibility already stored for this trip, if it exists. */
  current?: Visibility;
  /** true when this trip is a copy of someone else's plan (forked_from is set). */
  isFork?: boolean;
  /** true when every step and every day is decided. */
  finished?: boolean;
}

export interface VisibilityResult {
  visibility: Visibility;
  /** Why, for logs and the UI. */
  reason: 'owner_private' | 'owner_public' | 'default_private' | 'kept_current' | 'fork_private' | 'not_finished';
}

/**
 * Private by default. Only the owner's explicit choice makes a plan public.
 * Auto-save (requested === undefined) never changes visibility; it keeps what is stored,
 * and a brand-new trip starts private.
 */
export function decideVisibility(input: VisibilityInput): VisibilityResult {
  const { requested, current, isFork, finished } = input;

  if (requested === 'private') return { visibility: 'private', reason: 'owner_private' };

  if (requested === 'public') {
    if (isFork) return { visibility: 'private', reason: 'fork_private' };
    if (!finished) return { visibility: 'private', reason: 'not_finished' };
    return { visibility: 'public', reason: 'owner_public' };
  }

  if (current) return { visibility: current, reason: 'kept_current' };
  return { visibility: 'private', reason: 'default_private' };
}

// ---------------------------------------------------------------------------
// Masking
// ---------------------------------------------------------------------------

/** Keys removed anywhere in the plan object, at any depth (case-insensitive match). */
const SENSITIVE_KEY =
  /^(origin|home|homeCity|airportFrom|startDate|endDate|date|dates|childAges|dietary|diet|health|medical|allergies|accessibility|occasion|avoid|rooms|budgetUsd|ownerPrivate|notes|privateNotes?|travell?ers?|passengers?|guests?|travell?erNames?|firstName|lastName|fullName|email|phone|mobile|address|street|postcode|zip|passport|dob|birth(date|day)?|bookingRef|bookingReference|booking_ref|confirmation(Code|Number)?|pnr|orderId|order_id|orderRef|ticketNumber|eticket|voucher|reservation(Id|Number)?|loyalty|membership|cardLast4|paymentId|stripe\w*|duffel(Order)?Id)$/i;

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
// Phone-like runs: digits with spaces, dots, dashes or brackets; masked when they hold 7+ digits
const PHONE = /\+?\(?\d[\d\s().-]{5,}\d/g;
// Not a phone: a range of decimal numbers, such as opening hours "09.00 - 17.30"
// or a price "120.00 - 180.00". Every part needs two decimals, so "555-0199" is still a phone.
const DECIMAL_RANGE = /^\d{1,6}[.,]\d{2}(\s*[-–]\s*\d{1,6}[.,]\d{2})+$/;
// Booking refs / PNRs / passport-like tokens: 6-10 chars, upper letters + digits, at least one digit
const REF_CODE = /\b(?=[A-Z0-9]{6,10}\b)(?=[A-Z0-9]*\d)[A-Z0-9]{6,10}\b/g;
// Labelled codes: "booking ref ABC123", "confirmation #12345", "PNR: X1Y2Z3", "passport 123..."
const LABELLED_CODE =
  /\b(booking\s*(ref(erence)?|no\.?|number|code)|confirmation(\s*(no\.?|number|code))?|conf\.?|pnr|order\s*(id|no\.?|number)|ticket\s*(no\.?|number)|passport(\s*(no\.?|number))?|reservation(\s*(no\.?|number|id))?)\s*[:#]?\s*[A-Z0-9-]{4,}/gi;
// Street addresses: "12 Rua Augusta", "221B Baker Street", "Apt 4, ..."
// Number + capitalised name + street word ("221B Baker Street", "450 W 33rd St"),
// or number + street word + capitalised name ("12 Rua Augusta", "8 Via Roma").
const STREET =
  /\b\d{1,5}[A-Z]?\s+(?:(?:[A-ZÀ-Ý0-9][A-Za-zÀ-ÿ'.-]*\s){1,3}(?:Street|St\.?|Road|Rd\.?|Avenue|Ave\.?|Boulevard|Blvd\.?|Lane|Ln\.?|Drive|Dr\.?|Strasse|Straße|Platz|Way|Court|Ct\.?)\b|(?:Rua|Calle|Via|Rue|Avenida|Largo|Praça)\s+[A-ZÀ-Ý])[^,.\n]*/g;
// A unit needs a number in it: "Apt 4B", "Room 312" (not "room for dessert", "flat fare").
const UNIT = /\b(apt|apartment|unit|flat|suite|room)\s*#?\s*(?=[A-Z-]*\d)[A-Z0-9-]+\b/gi;
// Exact dates inside a link (?checkin=2027-05-03): the link is dropped.
const LINK_DATE = /(19|20)\d{2}-\d{2}-\d{2}/;
/** Machine values kept exactly as they are. */
const KEEP_AS_IS = /^(checkedAt|createdAt|updatedAt)$/;
// Exact dates: 2027-05-03, 03/05/2027, May 3 2027, 3 May 2027, May 3rd
const ISO_DATE = /\b(19|20)\d{2}-\d{2}-\d{2}\b/g;
const SLASH_DATE = /\b\d{1,2}[/.-]\d{1,2}[/.-](19|20)?\d{2}\b/g;
const MONTHS = '(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|jun(e)?|jul(y)?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)';
const WORD_DATE_A = new RegExp(`\\b${MONTHS}\\s+\\d{1,2}(st|nd|rd|th)?(,?\\s*(19|20)\\d{2})?\\b`, 'gi');
const WORD_DATE_B = new RegExp(`\\b\\d{1,2}(st|nd|rd|th)?\\s+${MONTHS}(,?\\s*(19|20)\\d{2})?\\b`, 'gi');
// Personal phrases: "my wife Sara", "with John", "for Ahmed's birthday"
const PERSONAL =
  /\b(my|our)\s+(wife|husband|partner|son|daughter|kid|kids|child|children|mom|mother|dad|father|friend|boss|sister|brother)\s+[A-Z][a-zà-ÿ]+\b/g;
const POSSESSIVE_NAME = /\b[A-Z][a-zà-ÿ]+'s\s+(birthday|anniversary|honeymoon|graduation)\b/g;
// URLs that carry tokens or personal params
const TOKEN_URL = /https?:\/\/\S*[?&](token|session|sid|auth|key|code|email|ref|booking|order)=\S*/gi;

/** Mask personal details inside one string. */
export function maskText(input: string, extraNames: string[] = [], homePlaces: string[] = []): string {
  if (!input) return input;
  let s = input;
  s = s.replace(TOKEN_URL, '[link removed]');
  s = s.replace(EMAIL, '[email removed]');
  s = s.replace(LABELLED_CODE, '[booking ref removed]');
  s = s.replace(ISO_DATE, '[date]');
  s = s.replace(SLASH_DATE, '[date]');
  s = s.replace(WORD_DATE_A, '[date]');
  s = s.replace(WORD_DATE_B, '[date]');
  s = s.replace(PHONE, (m) => (m.replace(/\D/g, '').length >= 7 && !DECIMAL_RANGE.test(m.trim()) ? '[phone removed]' : m));
  s = s.replace(STREET, '[address removed]');
  s = s.replace(UNIT, '[address removed]');
  s = s.replace(PERSONAL, (_m, my, rel) => `${my} ${rel}`);
  s = s.replace(POSSESSIVE_NAME, (_m, occasion) => `a ${occasion}`);
  s = s.replace(REF_CODE, '[code removed]');
  for (const name of extraNames) {
    const n = name.trim();
    if (n.length < 2) continue;
    const esc = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    s = s.replace(new RegExp(`\\b${esc}\\b`, 'gi'), 'a traveller');
  }
  for (const place of homePlaces) {
    const p = place.trim();
    if (p.length < 2) continue;
    const esc = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    s = s.replace(new RegExp(`\\b${esc}\\b`, 'gi'), 'home');
  }
  return s.replace(/\s{2,}/g, ' ').trim();
}

/** "2027-05-03" -> "May 2027". Returns undefined when not a date. */
export function monthLabel(date?: string | null): string | undefined {
  if (!date) return undefined;
  const m = /^(\d{4})-(\d{2})/.exec(date);
  if (!m) return undefined;
  const names = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const idx = Number(m[2]) - 1;
  return idx >= 0 && idx < 12 ? `${names[idx]} ${m[1]}` : undefined;
}

/** Whole days between two ISO dates, plus one (a 4-night trip = 5 days). */
export function tripLengthDays(start?: string | null, end?: string | null): number | undefined {
  if (!start || !end) return undefined;
  const a = Date.parse(start.slice(0, 10));
  const b = Date.parse(end.slice(0, 10));
  if (Number.isNaN(a) || Number.isNaN(b) || b < a) return undefined;
  return Math.round((b - a) / 86_400_000) + 1;
}

function budgetBand(usd?: number | null): 'budget' | 'mid-range' | 'luxury' | undefined {
  if (typeof usd !== 'number' || !Number.isFinite(usd)) return undefined;
  if (usd < 1500) return 'budget';
  if (usd < 6000) return 'mid-range';
  return 'luxury';
}

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

function deepMask(value: unknown, names: string[], home: string[]): Json {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return maskText(value, names, home);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.map((v) => deepMask(v, names, home));
  if (typeof value === 'object') {
    const out: { [k: string]: Json } = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY.test(k)) continue;
      if (KEEP_AS_IS.test(k) && (typeof v === 'string' || v === null)) { out[k] = (v ?? null) as Json; continue; }
      // Keep partner booking links (they carry Fujin's affiliate id, not the traveller's data),
      // but drop any URL that carries a token or personal parameter.
      if (/^(url|href|link|bookUrl|bookingUrl|deepLink|creditUrl)$/i.test(k) && typeof v === 'string') {
        if (TOKEN_URL.test(v) || LINK_DATE.test(v)) { TOKEN_URL.lastIndex = 0; out[k] = null; continue; }
        TOKEN_URL.lastIndex = 0;
        out[k] = v;
        continue;
      }
      out[k] = deepMask(v, names, home);
    }
    return out;
  }
  return null;
}

export interface MaskOptions {
  /** Owner's display name and any names we know (Clerk first/last name, author_name). Replaced in text. */
  knownNames?: string[];
  /** Owner allowed their display name on the public copy. Default false. */
  showAuthor?: boolean;
  authorName?: string | null;
}

export interface PublicPlanEnvelope<T> {
  plan: T;
  authorName: string;
  travelMonth?: string;
  lengthDays?: number;
  budgetBand?: 'budget' | 'mid-range' | 'luxury';
}

/**
 * The copy shown to anyone who is not the owner.
 * Removes: names, emails, phones, exact dates (kept as month + length), addresses, booking refs,
 * order / PNR / ticket / passport numbers, notes, home city and departure airport, child ages,
 * diet and health notes, exact budget, ownerPrivate, and any token-carrying links.
 * Keeps: title, summary, stops, day-by-day places and timings, tips, food, price labels,
 * partner booking links, traveller counts and budget band.
 * Never mutates the input.
 */
export function maskPlanForPublic<T extends Record<string, any>>(
  plan: T,
  opts: MaskOptions = {},
): PublicPlanEnvelope<T> {
  const names = (opts.knownNames ?? []).filter(Boolean) as string[];
  if (opts.authorName) names.push(opts.authorName);

  const travelMonth = monthLabel(plan?.startDate);
  const lengthDays = tripLengthDays(plan?.startDate, plan?.endDate) ?? (Array.isArray(plan?.days) ? plan.days.length : undefined);
  const band = (plan?.budget as any) ?? budgetBand(plan?.budgetUsd);

  // The home city and departure airport are private; replace them wherever they appear in text.
  const home = [plan?.origin, plan?.airports?.from].filter((x): x is string => typeof x === 'string');
  const masked = deepMask(plan, names, home) as Record<string, Json>;

  // Days: keep the order and the day number, drop any per-day date.
  if (Array.isArray(masked.days)) {
    masked.days = (masked.days as Json[]).map((d, i) =>
      d && typeof d === 'object' && !Array.isArray(d) ? { ...(d as Record<string, Json>), dayNumber: i + 1 } : d,
    );
  }
  // Airports: keep only the arrival side.
  if (plan?.airports && typeof plan.airports === 'object') {
    masked.airports = plan.airports.to ? { to: String(plan.airports.to) } : null;
  }
  if (travelMonth) masked.travelMonth = travelMonth;
  if (lengthDays) masked.lengthDays = lengthDays;
  if (band) masked.budget = band as Json;

  return {
    plan: masked as unknown as T,
    authorName: opts.showAuthor && opts.authorName ? maskText(opts.authorName) : 'A Fujin traveller',
    travelMonth,
    lengthDays,
    budgetBand: band,
  };
}

/** Use on every read path: the owner gets the full plan, everyone else the masked one. */
export function planForViewer<T extends Record<string, any>>(
  trip: { plan: T; owner_id: string; visibility: Visibility; author_name?: string | null },
  viewerOwnerId: string | null | undefined,
  opts: Omit<MaskOptions, 'authorName'> = {},
): { plan: T; authorName: string; isOwner: boolean } | null {
  const isOwner = !!viewerOwnerId && viewerOwnerId === trip.owner_id;
  if (isOwner) return { plan: trip.plan, authorName: trip.author_name ?? 'You', isOwner: true };
  if (trip.visibility !== 'public') return null; // private: 404 for everyone else
  const env = maskPlanForPublic(trip.plan, { ...opts, authorName: trip.author_name ?? null });
  return { plan: env.plan, authorName: env.authorName, isOwner: false };
}
