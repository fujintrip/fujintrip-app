// Group vote, cheap slice — Dec 6 weekly learning #1 (Anywayr /
// Tripcode pattern), built Dec 9, 2026. A poll on one stay in the
// plan: the traveler shares a link, the group votes without an
// account, results show back on the plan card.
//
// This module is pure (no storage, no fetch) so the rules are
// testable: 2–4 options, one vote per voter token, counts are real
// or shown as none yet. Storage lives in lib/pollStore.ts; the API
// in app/api/polls/route.ts. Split-payment links are NOT in this
// slice (the later M part of the learning item).

export type PollOption = { label: string; detail?: string };

export type Poll = {
  id: string;
  question: string;
  // Where the poll sits in the plan, for the vote page's context line
  // ("Stay in Paris · Paris trip"). Display only.
  context: string;
  options: PollOption[];
  // voterToken -> optionIndex. One vote per token; re-voting with the
  // same token replaces the vote. A token is a random id in the
  // voter's browser — one vote per device, not verified identity,
  // and the UI says so.
  votes: Record<string, number>;
  createdAt: string; // ISO
};

export const POLL_MIN_OPTIONS = 2;
export const POLL_MAX_OPTIONS = 4;
export const POLL_QUESTION_MAX = 140;
export const POLL_LABEL_MAX = 80;
export const POLL_CONTEXT_MAX = 120;

function cleanText(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const s = v.replace(/\s+/g, ' ').trim();
  if (!s || s.length > max) return null;
  return s;
}

export type PollInput = { question: string; context: string; options: PollOption[] };

// Validate a create request. Returns null on anything malformed —
// the route answers 400, never a half-made poll.
export function validatePollInput(raw: unknown): PollInput | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const question = cleanText(r.question, POLL_QUESTION_MAX);
  if (!question) return null;
  const context = cleanText(r.context, POLL_CONTEXT_MAX) ?? '';
  if (!Array.isArray(r.options)) return null;
  if (r.options.length < POLL_MIN_OPTIONS || r.options.length > POLL_MAX_OPTIONS) return null;
  const options: PollOption[] = [];
  for (const o of r.options) {
    if (!o || typeof o !== 'object') return null;
    const label = cleanText((o as Record<string, unknown>).label, POLL_LABEL_MAX);
    if (!label) return null;
    const detail = cleanText((o as Record<string, unknown>).detail, POLL_LABEL_MAX);
    options.push(detail ? { label, detail } : { label });
  }
  // Duplicate labels make results meaningless.
  if (new Set(options.map((o) => o.label.toLowerCase())).size !== options.length) return null;
  return { question, context, options };
}

export function isPollShape(v: unknown): v is Poll {
  if (!v || typeof v !== 'object') return false;
  const p = v as Record<string, unknown>;
  if (typeof p.id !== 'string' || !p.id) return false;
  if (typeof p.question !== 'string' || !p.question) return false;
  if (typeof p.context !== 'string') return false;
  if (!Array.isArray(p.options) || p.options.length < POLL_MIN_OPTIONS || p.options.length > POLL_MAX_OPTIONS) return false;
  for (const o of p.options) {
    if (!o || typeof o !== 'object' || typeof (o as Record<string, unknown>).label !== 'string') return false;
  }
  if (!p.votes || typeof p.votes !== 'object' || Array.isArray(p.votes)) return false;
  for (const idx of Object.values(p.votes as Record<string, unknown>)) {
    if (typeof idx !== 'number' || !Number.isInteger(idx) || idx < 0 || idx >= p.options.length) return false;
  }
  return typeof p.createdAt === 'string';
}

export type PollResults = {
  counts: number[]; // per option, same order as poll.options
  totalVotes: number;
  // Index of the leading option, or null when no votes / a tie.
  leader: number | null;
};

export function pollResults(poll: Poll): PollResults {
  const counts = poll.options.map(() => 0);
  for (const idx of Object.values(poll.votes)) counts[idx] += 1;
  const totalVotes = counts.reduce((a, b) => a + b, 0);
  let leader: number | null = null;
  if (totalVotes > 0) {
    const max = Math.max(...counts);
    const top = counts.map((c, i) => (c === max ? i : -1)).filter((i) => i >= 0);
    leader = top.length === 1 ? top[0] : null;
  }
  return { counts, totalVotes, leader };
}

// The stay poll, drawn from the plan itself: the three tiers' stay
// legs for the whole trip, labeled as the planning estimates they
// are. Prices come from displayTotals (the one all-in arithmetic),
// never invented here.
export function stayPollInput(args: {
  city: string;
  destination: string;
  tiers: Array<{ name: string; hotel: number }>;
}): PollInput {
  return {
    question: `Stay in ${args.city} — which level should we book?`,
    context: `Stay in ${args.city} · ${args.destination} trip`,
    options: args.tiers.slice(0, 3).map((t) => ({
      label: `${t.name} stay`,
      detail: `$${t.hotel.toLocaleString()} planning estimate`,
    })),
  };
}

// Public view of a poll: question, options, real counts. Voter
// tokens never leave the server.
export function publicPoll(poll: Poll) {
  const results = pollResults(poll);
  return {
    id: poll.id,
    question: poll.question,
    context: poll.context,
    options: poll.options,
    counts: results.counts,
    totalVotes: results.totalVotes,
    leader: results.leader,
    createdAt: poll.createdAt,
  };
}

export type PublicPoll = ReturnType<typeof publicPoll>;
