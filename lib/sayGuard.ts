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

/** May this sentence be shown? `sums` are the amounts a total may be: the picks' real sum, the traveler's budget. */
export function maySay(sentence: string, sums: number[]): boolean {
  if (FLOW.test(sentence)) return false;
  if (!SUM.test(sentence)) return true;
  const named = [...sentence.matchAll(USD)].map((m) => Number(m[1].replace(/,/g, '')));
  return named.every((n) => sums.includes(n));
}

/** Streams text a sentence at a time, leaving out what may not be said. */
export function sentenceGate(sums: () => number[], emit: (text: string) => void) {
  let buf = '';
  const pass = (part: string) => part && maySay(part, sums()) && emit(part);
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
  activities: 'Here is what I would do there. What appeals most?',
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
  return /\b(?:[Ff]rom|[Ll]eaving|[Dd]eparting)\s+(?!(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*\b)[A-Z][A-Za-z]{2,}/.test(text);
}
