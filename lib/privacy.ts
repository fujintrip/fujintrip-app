// What a public plan may say. Plans are PRIVATE unless their owner shares
// them (owner, Dec 27, 2026; replaces the Dec 20 hybrid publishing). A
// shared plan goes to the public trip library without anything that
// points at its traveler: no names, contact details, home city or
// address, account ids, booking or payment references, passport or visa
// numbers, health or diet notes, children's names. The stored plan keeps
// everything for its owner; every public copy passes through here, on
// the server, before it is shown, listed, indexed, reused or printed.
import type { ChosenItem, TripActivity, TripDay, TripPlan } from './tripPlan';
import { maskPlanForPublic } from './planPrivacy';

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
// 7+ digits, with the usual separators: phone, card, passport and account numbers.
const LONG_NUMBER = /\+?\d[\d\s().-]{5,}\d/g;
const ACCOUNT_ID = /\b(user_[A-Za-z0-9]{6,}|anon:[A-Za-z0-9_-]{6,}|cus_[A-Za-z0-9]{6,}|pi_[A-Za-z0-9]{6,})\b/g;
// "booking ref ABC123", "confirmation number: XJ7Q2P", "PNR K3LM9Q", "passport no. X1234567"
const REFERENCE = /\b(booking|confirmation|reservation|order|ticket|pnr|record locator|passport|visa|card|account|membership|loyalty|frequent flyer)\s*(ref(erence)?|code|number|no\.?|#|id)?\s*[:#]?\s*(?=[A-Z0-9-]*\d)[A-Z0-9][A-Z0-9-]{4,}\b/gi;
// "12 Elm Street", "450 W 33rd St", "Apt 4B"
const ADDRESS = /\b\d{1,5}\s+(?:[A-Z][a-z]+\.?\s+|[NSEW]\.?\s+|\d+(?:st|nd|rd|th)\s+){1,3}(?:[Ss]treet|St|[Aa]venue|Ave|[Rr]oad|Rd|[Bb]oulevard|Blvd|[Ll]ane|Ln|[Dd]rive|Dr|[Cc]ourt|Ct|[Tt]errace)\b\.?|\b(?:[Aa]pt|[Aa]partment|[Ss]uite|[Uu]nit|[Ff]lat)\s*#?\s*\d+[A-Z]?\b/g;
// A relative or friend followed by a name: "my son Tom", "our daughter Lily Rose", "with my wife, Anna".
const KIN = '(?:son|daughter|kid|child|boy|girl|baby|toddler|teen|wife|husband|partner|fianc[eé]e?|spouse|boyfriend|girlfriend|mom|mum|mother|dad|father|parents?|brother|sister|grand(?:ma|pa|mother|father|son|daughter)|aunt|uncle|cousin|niece|nephew|friend|colleague)';
const KIN_NAME = new RegExp(`\\b(${KIN}s?)(,?\\s+(?:named|called)?\\s*)([A-Z][a-z]+(?:\\s+[A-Z][a-z]+)?)\\b`, 'g');
const SELF_NAME = /\b([Mm]y name is|[Mm]y name's|[Cc]all me|[Ii]'m called)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\b/g;
// Possessive first names before family words: "Tom's birthday", "Lily's school trip".
const OWN_EVENT = /\b([A-Z][a-z]+)'s\s+(birthday|anniversary|graduation|honeymoon|wedding|retirement|school|class)\b/g;
// Sentences about someone's health or diet are personal, whatever else they say.
const HEALTH = /\b(allerg\w*|diabet\w*|insulin|asthma|epilep\w*|celiac|coeliac|gluten[- ]free|lactose|nut[- ]free|vegan|vegetarian|pescatarian|kosher|halal|wheelchair|mobility|disab\w*|pregnan\w*|medicat\w*|medical|surgery|chemo\w*|dialysis|autis\w*|adhd|anxiety|depress\w*|hearing aid|blind)\b/i;
const CONTACT = /\b(call|text|whatsapp|phone|email|e-mail|message|reach|contact) (me|us)\b/i;
const PERSONAL = /\b(i|i'm|my|me|we|we're|our|us|you|your|his|her|their|the kids?|the children|son|daughter|wife|husband|partner)\b/i;

export type ScrubContext = { home: string[] };

/** One piece of text, safe to show in public. Returns '' when nothing is left. */
export function scrubText(text: string | null | undefined, ctx: ScrubContext): string {
  if (!text) return '';
  // Health and diet: drop the personal sentences, keep the itinerary ones.
  let t = text
    .split(/(?<=[.!?])\s+/)
    .filter((s) => !(HEALTH.test(s) && PERSONAL.test(s)))
    // "Email me at … or call …": the whole sentence is about reaching them.
    .filter((s) => !(new RegExp(EMAIL.source, 'i').test(s) || CONTACT.test(s)))
    .join(' ');
  t = t
    .replace(EMAIL, '')
    .replace(ACCOUNT_ID, '')
    .replace(REFERENCE, (_m, what: string) => what)
    .replace(LONG_NUMBER, (m) => (/^\d{4}-\d{2}-\d{2}$/.test(m.trim()) || /^\d{1,2}[.:]\d{2}\s*[-–]\s*\d{1,2}[.:]\d{2}$/.test(m.trim()) || m.replace(/\D/g, '').length < 7 ? m : ''))
    .replace(ADDRESS, '')
    .replace(KIN_NAME, (_m, kin: string) => kin)
    .replace(SELF_NAME, '')
    .replace(OWN_EVENT, (_m, _name: string, what: string) => `a ${what}`);
  // Where they live: their home city and airport become "home".
  for (const h of ctx.home) {
    if (h.length < 3) continue;
    t = t.replace(new RegExp(`\\b${h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi'), 'home');
  }
  return t
    .replace(/\bhome (?:to|back to) home\b/gi, 'home')
    .replace(/\bhome \(home\)/gi, 'home')
    .replace(/\(\s*\)/g, '')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/,\s*,/g, ',')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** The traveler's home, in every form it can take in a plan. */
export function homeOf(plan: TripPlan): string[] {
  const out = new Set<string>();
  const o = (plan.origin ?? '').trim();
  if (o) {
    out.add(o);
    // "New York (JFK)" → "New York" and "JFK"; "Boston, MA" → "Boston"
    const m = /^(.*?)\s*\(([^)]+)\)\s*$/.exec(o);
    if (m) {
      out.add(m[1]);
      out.add(m[2]);
    }
    // Every part of "Brooklyn, New York": the borough, the city, the state.
    for (const part of (m ? m[1] : o).split(',')) out.add(part.trim());
  }
  if (plan.airports?.from) out.add(plan.airports.from);
  // A trip to the traveler's own city keeps its name: that is the destination.
  const there = new Set([...plan.stops.flatMap((s) => [s.city.toLowerCase(), (s.country ?? '').toLowerCase()]), ...plan.days.map((d) => d.city.toLowerCase())]);
  return [...out].filter((x) => x && !there.has(x.toLowerCase())).sort((a, b) => b.length - a.length);
}

const keep = <T,>(v: T | undefined, f: (x: T) => T): T | undefined => (v === undefined ? undefined : f(v));

function scrubActivity(a: TripActivity, ctx: ScrubContext): TripActivity {
  return { ...a, title: scrubText(a.title, ctx) || a.place || 'Free time', place: scrubText(a.place, ctx), description: scrubText(a.description, ctx) };
}
function scrubDay(d: TripDay, ctx: ScrubContext): TripDay {
  return { ...d, title: scrubText(d.title, ctx), summary: scrubText(d.summary, ctx), activities: d.activities.map((a) => scrubActivity(a, ctx)) };
}
function scrubChoice(c: ChosenItem, ctx: ScrubContext): ChosenItem {
  const out: ChosenItem = {
    ...c,
    label: scrubText(c.label, ctx) || (c.step === 'flights' ? 'Round trip flights' : c.place || c.step),
    place: c.place ? scrubText(c.place, ctx) || null : null,
    why: keep(c.why, (x) => scrubText(x, ctx)),
    terms: keep(c.terms, (x) => scrubText(x, ctx)),
    facts: keep(c.facts, (x) => x.map((f) => scrubText(f, ctx)).filter(Boolean)),
  };
  // A fare's own link carries the traveler's airports and dates; the page
  // builds the tracked search link again from the public plan instead.
  if (c.step === 'flights') out.bookUrl = null;
  return out;
}

const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * First pass of the public copy: the Fujin-specific rules. Home city and
 * airport (in every form, homeOf) become "home"; sentences about health,
 * diet or how to reach the traveller go; flight links (their airports and
 * dates) go. scrubPlan then runs the general masking over the result.
 */
export function prescrubPlan(plan: TripPlan): TripPlan {
  const ctx: ScrubContext = { home: homeOf(plan) };
  const { dietary: _diet, budgetUsd: _budget, airports, ownerPrivate: _private, ...rest } = plan;
  return {
    ...rest,
    origin: null,
    ...(airports?.to ? { airports: { from: null, to: airports.to } } : {}),
    title: capital(scrubText(plan.title, ctx)) || `${plan.stops.map((s) => s.city).join(' & ')} in ${plan.days.length} days`,
    summary: scrubText(plan.summary, ctx),
    stops: plan.stops.map((s) => ({ ...s, stayArea: scrubText(s.stayArea, ctx) })),
    days: plan.days.map((d) => scrubDay(d, ctx)),
    tiers: plan.tiers.map((t) => ({ ...t, note: scrubText(t.note, ctx) })),
    tips: plan.tips.map((t) => scrubText(t, ctx)).filter(Boolean),
    food: plan.food.map((f) => ({
      ...f,
      dishes: f.dishes.map((d) => ({ ...d, note: scrubText(d.note, ctx) })),
      restaurants: f.restaurants.map((r) => ({ ...r, area: scrubText(r.area, ctx), dish: scrubText(r.dish, ctx) })),
    })),
    ...(plan.chosen ? { chosen: plan.chosen.map((c) => scrubChoice(c, ctx)) } : {}),
  };
}

/**
 * The public copy of a plan (private-by-default build, Dec 27, 2026): ONE
 * masking path. Every public read (trip page, API, library cards, home,
 * PDF, reuse, sitemap, the planner's community evidence) comes here,
 * directly or through planForViewer. The Fujin rules run first
 * (prescrubPlan), then maskPlanForPublic (lib/planPrivacy.ts) removes
 * exact dates (kept as travelMonth + lengthDays), child ages, notes,
 * contact details and references. Export name kept for existing callers.
 */
export function scrubPlan(plan: TripPlan): TripPlan {
  return maskPlanForPublic(prescrubPlan(plan)).plan;
}

/** Anything personal left in a public plan, for tests and a last check before publishing. */
export function personalLeft(text: string): string[] {
  return [EMAIL, ACCOUNT_ID, REFERENCE, ADDRESS, KIN_NAME, SELF_NAME].flatMap((re) => text.match(new RegExp(re.source, re.flags)) ?? []);
}
