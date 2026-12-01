// Pre-booking Q&A + "what guests complain about" slots — Fujin AI 2.0
// (Dec 1, 2026).
//
// The honest version only. No Viator reviews are wired, no hotel
// supplier is live in the chat, so both slots ship as empty states.
// The copy below is verbatim from the engine spec §6.3 — never
// paraphrased, never a fabricated review, rating, review count, quote
// or answer. When a supplier connects later, the slot flips to `data`
// by filling ReviewSlotState from that supplier's API response.

export type ReviewSlotState =
  | { state: 'data'; source: string; sourceDate: string; quote: string; url?: string }
  | { state: 'empty'; reason: 'no_supplier' | 'no_reviews_for_this_item' | 'not_wired' };

export type LegSlots = {
  qa: ReviewSlotState[]; // one entry per canonical question
  complaints: ReviewSlotState; // exactly one line
};

export const QA_CANONICAL_QUESTIONS: string[] = [
  'Where will I be picked up?',
  'Is this suitable for kids?',
  'What happens if I need to cancel?',
];

// Design spec §3.6 — the Q&A card that ships (State A, not wired).
export const QA_COMING_LINE =
  'Answers from reviews coming — we’ll answer these from the listing and traveler reviews once Viator reviews are connected.';

// Engine spec §6.3 — stay leg, Q&A slot (today: all three empty).
export const STAY_QA_EMPTY =
  'We don’t have pre-booking answers for this stay yet — no live hotel supplier is connected, so there is no listing to ask about. Cancellation terms are confirmed at booking; nothing is booked until you confirm it.';

// Engine spec §6.3 — stay leg, complaints slot (today: empty).
export const STAY_COMPLAINTS_EMPTY =
  'No guest reviews for this stay yet — FujinTrip has no review feed for stays. (When a hotel supplier connects, recurring complaints from real reviews will appear here, with the source and date.)';

// Engine spec §6.3 — activity leg, Q&A + complaints (today: both empty).
export const ACTIVITY_QA_EMPTY =
  'We don’t have pre-booking answers for this activity yet — Viator isn’t connected (the Viator Affiliate API setup is still to do), so there is no listing to ask about. When it connects, answers here will come from the listing text, with the source shown.';

export const ACTIVITY_COMPLAINTS_EMPTY =
  'No guest reviews for this activity yet — Viator reviews arrive with the Viator Affiliate API, which isn’t connected. We won’t invent a review, a rating, or a complaint.';

// The Wikivoyage carve-out: a negative traveller note from curated
// guide content may be shown — ONLY with this exact framing, never as
// a guest review of the stay.
export function wikivoyageNoteLine(city: string, source: string, date: string, quote: string): string {
  return `What travellers note about ${city} (from ${source}, ${date}): “${quote}” — this is curated guide content, not a guest review of this stay.`;
}

// Slot state for a stay leg today: no supplier, so both slots are empty.
export function staySlots(): LegSlots {
  return {
    qa: QA_CANONICAL_QUESTIONS.map(() => ({ state: 'empty', reason: 'no_supplier' as const })),
    complaints: { state: 'empty', reason: 'no_supplier' },
  };
}

// Slot state for an activity leg today: Viator not wired.
export function activitySlots(): LegSlots {
  return {
    qa: QA_CANONICAL_QUESTIONS.map(() => ({ state: 'empty', reason: 'not_wired' as const })),
    complaints: { state: 'empty', reason: 'not_wired' },
  };
}

// A complaints slot with real data — only ever built from a named
// source's verbatim quote with its date. One quote, max 280 chars.
export function complaintsData(source: string, sourceDate: string, quote: string, url?: string): ReviewSlotState {
  return { state: 'data', source, sourceDate, quote: quote.slice(0, 280), ...(url ? { url } : {}) };
}
