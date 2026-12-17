// Behaviour checks for Fujin AI replies (Dec 16, 2026).
// Used two ways:
//  - scripts/planner-eval/run.mjs runs scripted conversations against a
//    real deployment (real model) and applies these checks;
//  - tests/planner-behaviour.test.mjs re-applies them to the saved
//    transcripts in tests/fixtures/real-model/, so a regression in the
//    prompt or tools shows up in the normal test run.
// A transcript turn: { user, text, events: [type…], options, trip, flights, stays }.

// Questions that ask for a slot again. Only sentences that end in "?"
// count — "you're flying from Boston" is fine, "Where are you flying from?" is not.
export const SLOT_QUESTIONS = {
  origin: /\b(where (are|will) you (be )?(flying|travell?ing|coming|departing) from|departure (city|airport)|which (city|airport) .*from|flying (out )?from where)\b/i,
  dates: /\b(what|which) (dates?|days?|month)\b|\bwhen (are|do|will|would) you\b|\btravel dates\b/i,
  party: /\bhow many (people|travell?ers|adults|of you|guests)\b|\bwho('s| is| are) (going|coming|travell?ing)\b|\btravell?ing (with|alone|solo)\b/i,
  budget: /\b(what('s| is)|your) (budget|price range)\b|\bhow much (do|would|are) you (want|plan|willing)\b/i,
  length: /\bhow (long|many (days|nights))\b/i,
};

export function questionSentences(text) {
  return String(text || '')
    .replace(/\*\*/g, '')
    .split(/(?<=[?.!])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.endsWith('?'));
}

// Which already-answered slots does this reply ask for again?
export function reaskedSlots(text, answered) {
  const qs = questionSentences(text);
  return answered.filter((slot) => qs.some((q) => SLOT_QUESTIONS[slot]?.test(q)));
}

// A reply that had live prices from a tool must name at least one of
// them, with its source. Returns null when OK, else a reason.
export function pricesNamedProblem(turn) {
  const live = [];
  if (turn.flights?.offers?.length) {
    for (const o of turn.flights.offers) live.push({ price: o.price, source: turn.flights.source });
  }
  for (const r of Object.values(turn.stays || {})) {
    for (const h of r.stays || []) live.push({ price: h.total, source: r.source });
  }
  if (!live.length) return null; // nothing live to name
  const text = String(turn.text || '').replace(/,/g, '');
  const amounts = [...text.matchAll(/(?:\$|USD\s?|US\$)\s?(\d{2,6})(?:\.\d+)?|(\d{2,6})(?:\.\d+)?\s?(?:USD|EUR|€|dollars)/g)].map((m) => Number(m[1] || m[2]));
  if (!amounts.length) return 'no price named in the reply although live prices came back';
  const named = live.some((l) => amounts.some((a) => Math.abs(a - Math.round(l.price)) <= 1));
  if (!named) return `prices in the reply (${amounts.join(', ')}) match no live result`;
  const sourceWords = [...new Set(live.map((l) => String(l.source || '').split(/[\s(]/)[0].toLowerCase()).filter(Boolean))];
  const lower = text.toLowerCase();
  if (!sourceWords.some((w) => lower.includes(w)) && !/\blive\b/.test(lower)) return `no source named (expected one of: ${sourceWords.join(', ')})`;
  return null;
}

// Did the turn present choices as option cards (and not build a plan)?
export function optionsProblem(turn) {
  if (!turn.events?.includes('options') || !turn.options?.options?.length) return 'no offer_options cards';
  if (turn.options.options.length < 2) return 'fewer than 2 options';
  if (turn.events.includes('trip')) return 'built a plan before the traveler picked';
  return null;
}
