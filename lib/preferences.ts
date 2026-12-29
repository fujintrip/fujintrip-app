/**
 * Traveler preference profile (round 3 #2, competitor learning §3 —
 * Mindtrip's core idea): seat, direct-vs-cheap, food style, pace,
 * "local gems only", dietary — stated by the traveler, carried across
 * trips on this device (localStorage, no accounts).
 *
 * Hard rule: a profile holds ONLY what the traveler stated or picked.
 * An empty profile says nothing, and the summary never invents a
 * preference — every phrase below comes from a field that is set.
 */

export type Dietary = 'none' | 'vegetarian' | 'vegan' | 'halal' | 'gluten-free' | 'other';

export const DIETARY_OPTIONS: Array<{ value: Dietary; label: string }> = [
  { value: 'none', label: 'No dietary needs' },
  { value: 'vegetarian', label: 'Vegetarian' },
  { value: 'vegan', label: 'Vegan' },
  { value: 'halal', label: 'Halal' },
  { value: 'gluten-free', label: 'Gluten-free' },
  { value: 'other', label: 'Other' },
];

export const DIETARY_LABELS: Record<Dietary, string> = {
  none: 'no dietary needs',
  vegetarian: 'vegetarian',
  vegan: 'vegan',
  halal: 'halal',
  'gluten-free': 'gluten-free',
  other: 'other dietary needs',
};

export type TravelerProfile = {
  flightStyle?: 'direct' | 'cheapest';
  seat?: 'window' | 'aisle';
  foodStyle?: 'street' | 'fine' | 'local';
  pace?: 'slow' | 'relaxed' | 'fast';
  localGemsOnly?: boolean;
  dietary?: Dietary;
  // Pace guard (round 4 #1): the energy slots. latestStart is the
  // earliest the traveler starts the day, 'HH:MM' 24-hour; maxSightsPerDay
  // (1–10) overrides the pace default; napWindow protects a rest block
  // after lunch for families with a child under 5.
  latestStart?: string;
  maxSightsPerDay?: number;
  napWindow?: boolean;
  // Fujin AI 2.0 (Dec 1, 2026): morning departures, budget band, and
  // remembered kids' ages (pre-fill only — never silently applied).
  // departureTime is a preference to confirm, NOT a filter the chat can
  // apply to live fares (no source carries departure times to filter on).
  departureTime?: 'morning' | 'any';
  budgetBand?: 'budget' | 'mid' | 'premium';
  lastKidsAges?: number[];
};

// Dietary needs, from the traveler's own words. 'none' is a real
// answer (no restrictions) — it is set, never assumed. 'other' is only
// ever set by the chip, never guessed from text.
export function parseDietary(text: string): Dietary | null {
  const lower = (text ?? '').toLowerCase();
  if (/\bvegan\b/.test(lower)) return 'vegan';
  if (/\bvegetarian\b|\bveggie\b/.test(lower)) return 'vegetarian';
  if (/\bhalal\b/.test(lower)) return 'halal';
  if (/gluten[-\s]?free|\bceliac\b|\bcoeliac\b/.test(lower)) return 'gluten-free';
  if (/\bno dietary (needs|restrictions)\b|\bno food restrictions\b|\beat everything\b|\bno allergies\b/.test(lower)) return 'none';
  return null;
}

// Preference signals, from the traveler's own words — the same
// vocabulary the profile editor offers, so a typed sentence and a chip
// tap land in the same fields.
export function parsePreferenceSignals(text: string): Partial<TravelerProfile> {
  const lower = (text ?? '').toLowerCase();
  const out: Partial<TravelerProfile> = {};
  if (/\bdirect flights?\b|\bnonstop\b|\bnon-stop\b/.test(lower)) out.flightStyle = 'direct';
  else if (/\bcheapest flights?\b|\blowest fare\b|\bbudget flights?\b/.test(lower)) out.flightStyle = 'cheapest';
  if (/\bwindow seat\b/.test(lower)) out.seat = 'window';
  else if (/\baisle seat\b/.test(lower)) out.seat = 'aisle';
  if (/\bstreet food\b/.test(lower)) out.foodStyle = 'street';
  else if (/\bfine dining\b/.test(lower)) out.foodStyle = 'fine';
  else if (/\blocal (food|spots|places|eats)\b|\beat like a local\b|\bwhere locals eat\b/.test(lower)) out.foodStyle = 'local';
  if (/\bslow (pace|travel|trip)\b|\btake it slow\b/.test(lower)) out.pace = 'slow';
  else if (/\brelaxed\b|\blaid[- ]back\b|\beasygoing\b/.test(lower)) out.pace = 'relaxed';
  else if (/\bfast[- ]paced\b|\bsee as much as possible\b|\bpacked (days|itinerary)\b/.test(lower)) out.pace = 'fast';
  if (/\blocal gems only\b|\bhidden gems\b|\boff the beaten (path|track)\b|\bavoid tourist traps\b/.test(lower)) out.localGemsOnly = true;
  const dietary = parseDietary(lower);
  if (dietary) out.dietary = dietary;
  // Pace guard (round 4 #1): the energy slots, from the traveler's own
  // words — "don't start before 10", "at most 3 sights a day", "nap
  // after lunch". Times are 24-hour 'HH:MM'; a bare hour without am/pm
  // is a morning hour (a day never starts at 10pm). Clamped to sane
  // ranges, never guessed past the words.
  const startMatch = lower.match(/(?:start(?:ing)?|begin)(?: no earlier than| after| at| from)?\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?|don'?t start before\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?|no earlier than\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/);
  if (startMatch) {
    const hour = Number(startMatch[1] ?? startMatch[4] ?? startMatch[7] ?? 0);
    const mins = Number(startMatch[2] ?? startMatch[5] ?? startMatch[8] ?? 0);
    const meridiem = startMatch[3] ?? startMatch[6] ?? startMatch[9];
    if (hour >= 1 && hour <= 12 && mins >= 0 && mins <= 59) {
      let h24 = hour % 12;
      if (meridiem === 'pm') h24 += 12;
      // A bare "start at 10" is 10am; "start at 2" without am/pm is
      // 2pm only when the traveler says so — otherwise it is 2am and
      // out of range, so it is dropped below by the clamp.
      if (h24 >= 5 && h24 <= 12) {
        out.latestStart = `${String(h24).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
      }
    }
  }
  const sightsMatch = lower.match(/(?:at most|max|no more than)\s+(\d{1,2})\s+(?:main\s+)?(?:sights?|attractions?|activities?)\s+(?:a|per|each)\s+day/);
  if (sightsMatch) {
    const n = Number(sightsMatch[1]);
    if (n >= 1 && n <= 10) out.maxSightsPerDay = n;
  }
  if (/\bnap\b/.test(lower) && /(?:after lunch|window|protect|nap time)/.test(lower)) out.napWindow = true;
  // Fujin AI 2.0 (Dec 1, 2026): morning departures and budget band.
  // "morning departures" / "early flights" / "fly in the morning" is a
  // preference to confirm, never a fare filter (no source carries times).
  if (/\bmorning (flights?|departures?)\b|\bearly (flights?|departures?)\b|\bfly in the morning\b/.test(lower)) out.departureTime = 'morning';
  else if (/\bany time\b|\bany departure\b/.test(lower)) out.departureTime = 'any';
  // A stated dollar budget ("my budget is $2000") is a revision, NOT a
  // band — it must not set budgetBand, so any dollar amount in the
  // message suppresses the band parse.
  const hasDollarAmount = /\$\s?\d/.test(lower) || /\bbudget\s+(?:is\s+)?(?:of\s+|at\s+|to\s+)?\$?\s?\d{3,}/.test(lower);
  if (!hasDollarAmount) {
    if (/\bbudget\b|\bcheap\b|\baffordable\b|\blow cost\b/.test(lower)) out.budgetBand = 'budget';
    else if (/\bmid[- ]range\b|\bmoderate\b/.test(lower)) out.budgetBand = 'mid';
    else if (/\bluxury\b|\bpremium\b|\bhigh[- ]end\b/.test(lower)) out.budgetBand = 'premium';
  }
  return out;
}

export function mergeProfile(base: TravelerProfile, update: Partial<TravelerProfile>): TravelerProfile {
  return { ...base, ...update };
}

// Validate an unknown value (localStorage, server tripState) into a
// profile — unknown keys and values are dropped, never kept.
export function parseProfile(value: unknown): TravelerProfile {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const o = value as Record<string, unknown>;
  const out: TravelerProfile = {};
  if (o.flightStyle === 'direct' || o.flightStyle === 'cheapest') out.flightStyle = o.flightStyle;
  if (o.seat === 'window' || o.seat === 'aisle') out.seat = o.seat;
  if (o.foodStyle === 'street' || o.foodStyle === 'fine' || o.foodStyle === 'local') out.foodStyle = o.foodStyle;
  if (o.pace === 'slow' || o.pace === 'relaxed' || o.pace === 'fast') out.pace = o.pace;
  if (o.localGemsOnly === true) out.localGemsOnly = true;
  if (typeof o.dietary === 'string' && (DIETARY_OPTIONS as Array<{ value: string }>).some((d) => d.value === o.dietary)) {
    out.dietary = o.dietary as Dietary;
  }
  // Pace guard (round 4 #1): the energy slots, validated like the rest
  // — a malformed time or an out-of-range count is dropped, never kept.
  if (typeof o.latestStart === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(o.latestStart)) out.latestStart = o.latestStart;
  if (typeof o.maxSightsPerDay === 'number' && Number.isInteger(o.maxSightsPerDay) && o.maxSightsPerDay >= 1 && o.maxSightsPerDay <= 10) {
    out.maxSightsPerDay = o.maxSightsPerDay;
  }
  if (o.napWindow === true) out.napWindow = true;
  // Fujin AI 2.0 (Dec 1, 2026): the new fields, validated like the rest
  // — unknown values are dropped, never kept.
  if (o.departureTime === 'morning' || o.departureTime === 'any') out.departureTime = o.departureTime;
  if (o.budgetBand === 'budget' || o.budgetBand === 'mid' || o.budgetBand === 'premium') out.budgetBand = o.budgetBand;
  if (Array.isArray(o.lastKidsAges)) {
    const ages = (o.lastKidsAges as unknown[])
      .filter((a): a is number => typeof a === 'number' && Number.isInteger(a) && a >= 0 && a <= 17)
      .slice(0, 6);
    if (ages.length) out.lastKidsAges = ages;
  }
  return out;
}

// The human-readable summary — ONLY the fields that are set, in a
// fixed order. Empty profile → empty string (the profile says nothing).
export function profileSummary(profile: TravelerProfile): string {
  const bits: string[] = [];
  if (profile.flightStyle === 'direct') bits.push('direct flights');
  else if (profile.flightStyle === 'cheapest') bits.push('cheapest flights');
  if (profile.seat === 'window') bits.push('window seat');
  else if (profile.seat === 'aisle') bits.push('aisle seat');
  if (profile.foodStyle === 'street') bits.push('street food over fine dining');
  else if (profile.foodStyle === 'fine') bits.push('fine dining');
  else if (profile.foodStyle === 'local') bits.push('local spots over tourist traps');
  if (profile.pace === 'slow') bits.push('slow pace');
  else if (profile.pace === 'relaxed') bits.push('relaxed pace');
  else if (profile.pace === 'fast') bits.push('fast pace');
  if (profile.localGemsOnly) bits.push('local gems only');
  if (profile.dietary && profile.dietary !== 'none') bits.push(DIETARY_LABELS[profile.dietary]);
  // Pace guard (round 4 #1): only the slots that are set.
  if (profile.latestStart) bits.push(`starts no earlier than ${profile.latestStart}`);
  if (profile.maxSightsPerDay) bits.push(`max ${profile.maxSightsPerDay} sights a day`);
  if (profile.napWindow) bits.push('nap window after lunch');
  // Fujin AI 2.0 (Dec 1, 2026): fixed order continues — morning
  // departures, budget band, last kids' ages.
  if (profile.departureTime === 'morning') bits.push('morning departures');
  if (profile.budgetBand === 'budget') bits.push('budget band: budget');
  else if (profile.budgetBand === 'mid') bits.push('budget band: mid-range');
  else if (profile.budgetBand === 'premium') bits.push('budget band: premium');
  if (profile.lastKidsAges?.length) bits.push(`kids were ${profile.lastKidsAges.join(' and ')} last time`);
  return bits.join(', ');
}

// One chip per set profile field, for the remembered-preferences row.
// The field key is what a delete removes; the label is what the
// traveler reads. A tier pick is a choice, never a preference, so no
// chip ever comes from it.
export type PreferenceChip = { field: keyof TravelerProfile; label: string };

export function preferenceChips(profile: TravelerProfile): PreferenceChip[] {
  const chips: PreferenceChip[] = [];
  if (profile.flightStyle === 'direct') chips.push({ field: 'flightStyle', label: 'Direct flights' });
  else if (profile.flightStyle === 'cheapest') chips.push({ field: 'flightStyle', label: 'Cheapest flights' });
  if (profile.seat === 'window') chips.push({ field: 'seat', label: 'Window seat' });
  else if (profile.seat === 'aisle') chips.push({ field: 'seat', label: 'Aisle seat' });
  if (profile.foodStyle === 'street') chips.push({ field: 'foodStyle', label: 'Street food' });
  else if (profile.foodStyle === 'fine') chips.push({ field: 'foodStyle', label: 'Fine dining' });
  else if (profile.foodStyle === 'local') chips.push({ field: 'foodStyle', label: 'Local food' });
  if (profile.pace === 'slow') chips.push({ field: 'pace', label: 'Slow pace' });
  else if (profile.pace === 'relaxed') chips.push({ field: 'pace', label: 'Relaxed pace' });
  else if (profile.pace === 'fast') chips.push({ field: 'pace', label: 'Fast pace' });
  if (profile.dietary && profile.dietary !== 'none') {
    chips.push({
      field: 'dietary',
      label: profile.dietary === 'gluten-free' ? 'Gluten-free' : profile.dietary[0].toUpperCase() + profile.dietary.slice(1),
    });
  }
  if (profile.localGemsOnly) chips.push({ field: 'localGemsOnly', label: 'Local gems only' });
  if (profile.departureTime === 'morning') chips.push({ field: 'departureTime', label: 'Morning departures' });
  if (profile.budgetBand === 'budget') chips.push({ field: 'budgetBand', label: 'Budget band: budget' });
  else if (profile.budgetBand === 'mid') chips.push({ field: 'budgetBand', label: 'Budget band: mid-range' });
  else if (profile.budgetBand === 'premium') chips.push({ field: 'budgetBand', label: 'Budget band: premium' });
  if (profile.maxSightsPerDay) chips.push({ field: 'maxSightsPerDay', label: `Max ${profile.maxSightsPerDay} sights a day` });
  if (profile.lastKidsAges?.length) chips.push({ field: 'lastKidsAges', label: `Kids ${profile.lastKidsAges.join(', ')}` });
  return chips;
}

// The budget band suggests a default tier on a NEW trip only
// (budget → Cheapest, mid → Best value, premium → Premium). It never
// overrides an explicit tier pick or a model-returned tier.
export function tierForBudgetBand(band: TravelerProfile['budgetBand']): number | null {
  if (band === 'budget') return 0;
  if (band === 'mid') return 1;
  if (band === 'premium') return 2;
  return null;
}

// The line Fujin says on a new trip, when the profile is non-empty.
export function profileLine(profile: TravelerProfile): string {
  const summary = profileSummary(profile);
  if (!summary) return '';
  return `Using what you told me last time — ${summary} — tell me if that's changed.`;
}

// The prompt block for the live model: stated preferences only.
export function preferencesBlock(profile: TravelerProfile): string {
  const summary = profileSummary(profile);
  if (!summary) return '';
  return `The traveler told us before: ${summary}. Honor these unless they say otherwise. Never invent a preference they never stated.`;
}

// The dietary block for the live model (round 3 #3): food answers
// respect the dietary need, and no place is ever called "safe" for
// allergies — Wikivoyage listings do not verify dietary safety, so
// unknowns are marked unknown. "Likely halal ≠ certified halal."
export function dietaryBlock(dietary: Dietary): string {
  if (dietary === 'none') return 'The traveler has no dietary needs.';
  const label = DIETARY_LABELS[dietary];
  return `The traveler is ${label}. Only suggest restaurants and dishes that fit ${label}; when a listing does not say, mark it as unknown — never call a place "safe" for allergies or dietary needs. A place that looks halal-friendly is "likely halal", never "certified halal", unless the listing says it is certified.`;
}

/** Where the profile lives on this device (FujinApp writes it; the planner reads it). */
export const PROFILE_KEY = 'fujintrip-profile';

/**
 * The saved preferences as a note for the planner model (Dec 29, 2026).
 * Stated preferences only, used as starting answers the traveler confirms:
 * on a new trip the model says once what it is using and asks if it changed.
 * A saved diet is confirmed before the food step, never applied silently.
 */
export function plannerProfileNote(profile: TravelerProfile, newTrip: boolean): string {
  const block = preferencesBlock(profile);
  if (!block) return '';
  return [
    block,
    newTrip ? 'This is a new trip: in your first reply, say in one short line what you are using from these and ask if anything changed. Ask once.' : '',
    profile.dietary && profile.dietary !== 'none' ? `Their saved diet is ${DIETARY_LABELS[profile.dietary]}: confirm it once before the food step, then put it in dietary.` : '',
    profile.lastKidsAges?.length ? `Last time the kids were ${profile.lastKidsAges.join(' and ')}: ask whether the same kids are coming before using these ages.` : '',
  ].filter(Boolean).join(' ');
}

type PickLike = { step: string; own: boolean; tier?: 'cheapest' | 'best' | 'premium' };
type TripLike = { pace?: string; dietary?: string; childAges?: number[] };

const DIET_WORDS: Array<[RegExp, Dietary]> = [
  [/\bvegan\b/, 'vegan'],
  [/\bvegetarian\b/, 'vegetarian'],
  [/\bhalal\b/, 'halal'],
  [/\bgluten[- ]?free\b|\bceliac\b|\bcoeliac\b/, 'gluten-free'],
  [/^(none|no restrictions?|nothing|no)$/, 'none'],
];

/**
 * What this trip's own picks say about the traveler, as profile fields to
 * OFFER saving (Dec 29, 2026). Nothing is saved here: the planner shows these
 * and saves them only when the traveler taps Save. Only fields that differ
 * from what is already saved come back. Budget band needs at least two
 * paid picks that agree on a price tier.
 */
export function picksToSave(trip: TripLike, chosen: PickLike[], saved: TravelerProfile): TravelerProfile {
  const out: TravelerProfile = {};
  const tiers = chosen.filter((c) => !c.own && c.tier).map((c) => c.tier!);
  if (tiers.length >= 2) {
    const count = (t: string) => tiers.filter((x) => x === t).length;
    const top = (['cheapest', 'best', 'premium'] as const).reduce((a, b) => (count(b) > count(a) ? b : a));
    if (count(top) * 2 > tiers.length) {
      const band = top === 'cheapest' ? 'budget' : top === 'best' ? 'mid' : 'premium';
      if (saved.budgetBand !== band) out.budgetBand = band;
    }
  }
  const pace = trip.pace === 'relaxed' ? 'relaxed' : trip.pace === 'packed' ? 'fast' : null;
  if (pace && saved.pace !== pace) out.pace = pace;
  const diet = (trip.dietary ?? '').trim().toLowerCase();
  const hits = DIET_WORDS.filter(([re]) => re.test(diet)).map(([, d]) => d);
  if (hits.length === 1 && saved.dietary !== hits[0]) out.dietary = hits[0];
  const ages = (trip.childAges ?? []).filter((n) => Number.isInteger(n) && n >= 0 && n <= 17).slice(0, 8);
  if (ages.length && ages.join(',') !== (saved.lastKidsAges ?? []).join(',')) out.lastKidsAges = ages;
  return out;
}

/** The offer in words: "mid-range picks · relaxed pace · halal · kids 7 and 10". */
export function picksToSaveLine(p: TravelerProfile): string {
  const bits: string[] = [];
  if (p.budgetBand) bits.push(p.budgetBand === 'budget' ? 'budget picks' : p.budgetBand === 'mid' ? 'mid-range picks' : 'premium picks');
  if (p.pace) bits.push(`${p.pace} pace`);
  if (p.dietary) bits.push(p.dietary === 'none' ? 'no food restrictions' : DIETARY_LABELS[p.dietary].toLowerCase());
  if (p.lastKidsAges?.length) bits.push(`kids ${p.lastKidsAges.join(' and ')}`);
  return bits.join(' · ');
}

/** Merge on the traveler's yes; the result is validated like any stored profile. */
export function saveProfileFields(saved: TravelerProfile, add: TravelerProfile): TravelerProfile {
  return parseProfile({ ...saved, ...add });
}
