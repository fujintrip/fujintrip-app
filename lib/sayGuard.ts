// What Fujin may say about the trip's total and its steps (Dec 19, 2026).
// The model added things up itself and was wrong ("$2,000" beside a trip bar
// of $1,890), and announced steps that were done or didn't exist. The page
// knows both, so a sentence that claims either is checked, or left out.

const USD = /(?:US)?\$\s?([\d,]+(?:\.\d+)?)/g;
const SUM = /\b(total(s|l?ing)?|altogether|all[- ]in|so far|comes? to|adds? up|in all|overall|whole (trip|plan)|entire trip|running|grand|brings? (you|it|the))\b/i;
const FLOW = new RegExp(
  [
    String.raw`\b(every|each|all( of)?( the| your)?|last( open)?|final|no( other| more)?|remaining|only|next)\s+(\w+\s+){0,2}steps?\b`,
    String.raw`\bsteps?\b.{0,40}\b(left|remain\w*|decided|done|needed|complete|settled)\b`,
    String.raw`\bno\b.{0,30}\b(transfer|ground|transport|travel|step)\b.{0,30}\b(needed|left|required|remaining|to (pick|choose))\b`,
    String.raw`\b(we['’]ll|we will|we can|i['’]ll|let['’]s|then)\s+(then\s+)?(move on|finish|go on|wrap up|continue)\b`,
    String.raw`\b(plan|trip|itinerary) is (now )?(all )?(ready|complete|done|set|finished)\b`,
    String.raw`\bin the (trip )?panel\b`,
  ].join('|'),
  'i'
);

const WORD_NUM: Record<string, number> = Object.fromEntries('one two three four five six seven eight nine ten eleven twelve thirteen fourteen'.split(' ').map((w, i) => [w, i + 1]));
const NUM = `(\\d{1,2}|${Object.keys(WORD_NUM).join('|')})`;
const toNum = (x: string) => WORD_NUM[x.toLowerCase()] ?? Number(x);
const nightCounts = (text: string) => [...text.matchAll(new RegExp(`\\b${NUM}[- ](?:\\w+ )?nights?\\b`, 'gi'))].map((m) => toNum(m[1]));

/** The trip's real nights: all of them, and what each stay may be called. */
export type Nights = { total: number; stays: number[] | null };
/** Nights said in a sentence are the trip's own, and parts add up to the whole. */
function nightsAddUp(sentence: string, real: Nights): boolean {
  const said = nightCounts(sentence);
  if (!said.length) return true;
  // "five nights in Jeddah and two in Makkah": the second part says nights too.
  const more = [...sentence.matchAll(new RegExp(`(?:,|\\band|\\bthen|\\bplus)\\s+${NUM}\\s+(?:in|at|near|by)\\s+(?:the\\s+)?\\p{Lu}`, 'gu'))].map((m) => toNum(m[1]));
  const parts = [...said, ...more].filter((n) => n !== real.total);
  if (real.stays ? parts.some((n) => !real.stays?.includes(n)) : parts.some((n) => n > real.total)) return false;
  return parts.length < 2 || parts.reduce((a, b) => a + b, 0) === real.total;
}

/** May this total be shown beside the real one? */
const sumsAgree = (sentence: string, sums: number[]) => !SUM.test(sentence) || [...sentence.matchAll(USD)].every((m) => sums.includes(Number(m[1].replace(/,/g, ''))));

/** Earlier replies as they may still be read: a total that is no longer the trip's is left out. */
export function withoutOldTotals(text: string, sums: number[]): string {
  if (!USD.test(text)) return text;
  USD.lastIndex = 0;
  return text.split(/(?<=[.!?]["'”’)*]*\s)|(?<=\n)/).filter((x) => sumsAgree(x, sums)).join('').trim();
}

/** May this sentence be shown? `sums` are the amounts a total may be: the picks' real sum, the traveler's budget. */
export function maySay(sentence: string, sums: number[], nights: Nights | null = null): boolean {
  if (FLOW.test(sentence)) return false;
  if (nights && !nightsAddUp(sentence, nights)) return false;
  return sumsAgree(sentence, sums);
}

/** Streams text a sentence at a time, leaving out what may not be said. */
export function sentenceGate(sums: () => number[], emit: (text: string) => void, nights: () => Nights | null = () => null, said = new Set<string>(), wrong: (sentence: string) => boolean = () => false) {
  let buf = '';
  // A step that is sent back is introduced again: the same words once.
  const pass = (part: string) => {
    const key = part.trim().toLowerCase();
    if (!part || (key.length > 8 && said.has(key)) || !maySay(part, sums(), nights()) || wrong(part)) return;
    said.add(key);
    emit(part);
  };
  return {
    /** A reply that is tried again starts from nothing. */
    reset() {
      buf = '';
    },
    push(delta: string) {
      buf += delta;
      for (;;) {
        const m = /(?:[.!?]["'”’)*]*\s+|\n+)/.exec(buf);
        // The break is final only once something follows it.
        if (!m || m.index + m[0].length >= buf.length) return;
        const end = m.index + m[0].length;
        const part = buf.slice(0, end);
        buf = buf.slice(end);
        pass(part);
      }
    },
    flush() {
      const part = buf;
      buf = '';
      pass(part);
    },
  };
}

/** Said when the model's own words came to nothing. */
export const STEP_LINE: Record<string, string> = {
  destination: 'Here is where I would look first. Which one fits?',
  arrival: 'How would you like to get in from the airport?',
  flights: 'Here are your flight options. Which one suits you?',
  stay: 'Here is where I would stay. Which one feels right?',
  activities: 'Here is what I would do and where I would eat, day by day. Pick as many as you like.',
  cruise: 'Here are the cruises that fit. Which one do you like?',
  food: 'Here is where I would eat. What are you in the mood for?',
  ground: 'Here is how to get around. Which way suits you?',
};
/** Dates the traveler gave in their own words ("Feb 12-16 2027", "2027-01-10", "10 to 16 January"). */
export function namedDates(text: string): boolean {
  const month = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
  return /\b20\d\d-\d\d-\d\d\b/.test(text) || new RegExp(`\\b${month}\\s+\\d{1,2}\\b(?!\\d)|\\b\\d{1,2}(st|nd|rd|th)?\\s+(of\\s+)?${month}\\b`, 'i').test(text);
}

/** Did the traveler say where they leave from ("from JFK", "from New York")? "From Feb 12" is a date. */
export function namedOrigin(text: string): boolean {
  return originOf(text) !== null;
}

// Short names people type for their home city.
const HOME_ABBR: Record<string, string> = { NY: 'New York', NYC: 'New York', LA: 'Los Angeles', SF: 'San Francisco', DC: 'Washington', 'D.C.': 'Washington', CHI: 'Chicago', PHILLY: 'Philadelphia', VEGAS: 'Las Vegas', NOLA: 'New Orleans', ATL: 'Atlanta' };
const NOT_A_PLACE = /^(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|January|February|March|April|June|July|August|September|October|November|December|Mon|Tue|Wed|Thu|Fri|Sat|Sun|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Day|Days|Week|Weeks|Next|This|The|My|Our|Here|Home|Me|Us)$/;
/**
 * The departure city the traveler named ("Europe from NY May 10–25",
 * "leaving Boston", "flying out of JFK"), or null. Real-AI audit Dec 25
 * 2026: "from NY" in the first message was missed and asked again.
 */
export function originOf(text: string): string | null {
  const re = /\b(?:[Ff]rom|[Ll]eaving|[Dd]eparting(?: from)?|[Ff]lying out of|[Oo]ut of|[Bb]ased in|[Ll]ive in|[Ll]iving in)\s+((?:[A-Z][A-Za-z.'’-]*)(?:\s+(?:[A-Z][A-Za-z.'’-]*|of|de|la|el))*)(?:\s*\(([A-Z]{3})\))?/g;
  for (const m of text.matchAll(re)) {
    const all = m[1].replace(/[.'’-]+$/, '').split(/\s+/);
    // "from NY May 10": the city ends where a month or a weekday begins.
    const cut = all.findIndex((w, i) => i > 0 && NOT_A_PLACE.test(w));
    const words = cut > 0 ? all.slice(0, cut) : all;
    while (words.length && /^(of|de|la|el)$/.test(words[words.length - 1])) words.pop();
    if (!words.length || NOT_A_PLACE.test(words[0])) continue;
    // "from Lisbon to Athens" may be the route, not home: the caller drops a name that is one of the stops.
    const name = words.join(' ');
    const abbr = HOME_ABBR[name.toUpperCase()];
    if (abbr) return abbr;
    if (/^[A-Z]{3}$/.test(name)) return name; // an airport code (JFK)
    if (name.length < 3) continue;
    return m[2] ? `${name} (${m[2]})` : name;
  }
  return null;
}

const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
/** Nights between two dates the traveler wrote ("Feb 12-16 2027", "Jan 28 to Feb 3"), or null. */
export function datedNights(text: string): number | null {
  const iso = /\b(20\d\d-\d\d-\d\d)\b.{1,12}?\b(20\d\d-\d\d-\d\d)\b/.exec(text);
  const ok = (n: number) => (Number.isFinite(n) && n > 0 && n <= 59 ? Math.round(n) : null);
  if (iso) return ok((Date.parse(iso[2]) - Date.parse(iso[1])) / 86_400_000);
  const month = `(${MONTHS.join('|')})[a-z]*\\.?`;
  const day = '(\\d{1,2})(?:st|nd|rd|th)?';
  const to = '(?:,?\\s*20\\d\\d)?\\s*(?:-|–|—|to|until|till|through)\\s*';
  const monthFirst = new RegExp(`\\b${month}\\s+${day}${to}(?:${month}\\s+)?${day}\\b(?!\\d)`, 'i').exec(text);
  const dayFirst = monthFirst ? null : new RegExp(`\\b${day}(?:\\s+${month})?${to}${day}\\s+(?:of\\s+)?${month}\\b`, 'i').exec(text);
  const [m1, d1, m2, d2] = monthFirst ? [monthFirst[1], monthFirst[2], monthFirst[3] ?? monthFirst[1], monthFirst[4]] : dayFirst ? [dayFirst[2] ?? dayFirst[4], dayFirst[1], dayFirst[4], dayFirst[3]] : [];
  if (!m1 || !m2) return null;
  const year = Number(/\b(20\d\d)\b/.exec(text)?.[1] ?? 2027);
  const at = (m: string, d: string, y: number) => Date.UTC(y, MONTHS.indexOf(m.slice(0, 3).toLowerCase()), Number(d));
  const [from, until] = [at(m1, d1 as string, year), at(m2, d2 as string, year)];
  return ok(((until < from ? at(m2, d2 as string, year + 1) : until) - from) / 86_400_000);
}

/** How many nights the traveler said the whole trip is, or null. */
export function namedNights(text: string): number | null {
  const said = nightCounts(text);
  if (!said.length) return datedNights(text);
  if (said.length === 1) return said[0];
  const [most, sum] = [Math.max(...said), said.reduce((a, b) => a + b, 0)];
  // "8 nights: 6 nights in Jeddah, 2 nights in Makkah" is 8, not 16.
  return sum - most === most ? most : sum;
}
