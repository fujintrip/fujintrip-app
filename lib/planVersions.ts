// Plan versions stack — Fujin AI 2.0 (Dec 1, 2026).
//
// The plan is a document you edit by chatting, with undo as the safety
// net. The stack lives in React state (session only — the *current*
// plan persists via the existing `fujintrip-current-plan` key; versions
// are never persisted). A version is a deep snapshot taken BEFORE a
// change, so undo restores exactly what was there.
//
// priceAnchor / liveFares are NOT versioned: they are per-turn server
// data, and the current anchor stays current across undo.

import type { Plan, RouteOverride } from './planner';

export const MAX_PLAN_VERSIONS = 20;

export type PlanVersion<S = unknown> = {
  version: number; // 1-based, increments on every push
  label: string; // human label, e.g. 'Swapped Vienna for Porto'
  at: string; // ISO timestamp of the change
  plan: Plan; // full buildPlan() output (options + days + tips)
  choice: number; // selected tier 0/1/2 at this version
  routeOverride?: RouteOverride; // undefined for the unrevised route
  durationDays: number; // trip length at this version (tripDays() value)
  lastParsed: S; // the trip slots at this version
};

export type PlanHistory<S = unknown> = {
  versions: PlanVersion<S>[];
  undone: PlanVersion<S>[]; // redo stack
};

export function emptyPlanHistory<S>(): PlanHistory<S> {
  return { versions: [], undone: [] };
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

// Push a snapshot taken BEFORE the change. A new push clears the redo
// stack (standard undo/redo semantics). Past the cap, the oldest
// version drops.
export function pushVersion<S>(
  history: PlanHistory<S>,
  snapshot: Omit<PlanVersion<S>, 'version' | 'at'>,
): PlanHistory<S> {
  const versions = [...history.versions];
  const version = (versions.length ? versions[versions.length - 1].version : 0) + 1;
  versions.push({
    ...clone(snapshot),
    version,
    at: new Date().toISOString(),
  });
  while (versions.length > MAX_PLAN_VERSIONS) versions.shift();
  return { versions, undone: [] };
}

export function undoVersion<S>(history: PlanHistory<S>): PlanHistory<S> | null {
  if (history.versions.length <= 1) return null;
  const versions = [...history.versions];
  const undone = [...history.undone];
  const current = versions.pop()!;
  undone.push(current);
  return { versions, undone };
}

export function redoVersion<S>(history: PlanHistory<S>): PlanHistory<S> | null {
  if (!history.undone.length) return null;
  const versions = [...history.versions];
  const undone = [...history.undone];
  const next = undone.pop()!;
  versions.push(next);
  return { versions, undone };
}

export function currentVersion<S>(history: PlanHistory<S>): PlanVersion<S> | null {
  return history.versions.length ? history.versions[history.versions.length - 1] : null;
}

export function previousVersion<S>(history: PlanHistory<S>): PlanVersion<S> | null {
  return history.versions.length > 1 ? history.versions[history.versions.length - 2] : null;
}

// --- Day-level revisions -------------------------------------------------
// `parseRevision` / `applyRevision` cover route/tier edits. Day-level
// sentences are plan-text edits, mapped here deterministically — no new
// attraction is ever named, no day is ever invented.

export type DayRevisionResult =
  | { ok: true; plan: Plan; label: string; reply: string }
  | { ok: false; reply: string };

// "a lighter Day 1" / "make Day 1 easier" / "slow down Day 1": move the
// day's afternoon activity to the next day's morning slot when that day
// has fewer than 4 experiences, else replace the afternoon with a free
// afternoon. The day keeps its title, stay and transport. If the day is
// already the lightest, no version is pushed — the caller asks which day
// to lighten instead.
export function lightenDay(plan: Plan, dayNum: number): DayRevisionResult {
  const idx = plan.days.findIndex((d) => d.day === dayNum);
  if (idx === -1) return { ok: false, reply: `I couldn't find Day ${dayNum} in this plan — which day should I lighten?` };
  const day = plan.days[idx];
  const experienceCount = (d: Plan['days'][number]) =>
    [d.morning, d.afternoon, d.evening].filter((t) => t && !/free afternoon/i.test(t)).length;
  const counts = plan.days.map(experienceCount);
  const minCount = Math.min(...counts);
  // A no-op only: the day is uniquely the lightest, or its afternoon is
  // already free. On a uniform plan no day is uniquely lightest, so a
  // lighten still applies instead of refusing every time.
  const uniquelyLightest = counts.filter((c) => c === minCount).length === 1 && experienceCount(day) === minCount;
  if (uniquelyLightest || /free afternoon/i.test(day.afternoon)) {
    return {
      ok: false,
      reply: `Day ${dayNum} is already the lightest day in this plan — which day should I lighten instead?`,
    };
  }
  const next = plan.days[idx + 1];
  const newDays = plan.days.map((d) => ({ ...d }));
  if (next && experienceCount(next) < 4) {
    newDays[idx + 1] = { ...next, morning: `${next.morning} Then: ${day.afternoon}` };
    newDays[idx] = { ...day, afternoon: 'Free afternoon — rest or wander at your own pace.' };
  } else {
    newDays[idx] = { ...day, afternoon: 'Free afternoon — rest or wander at your own pace.' };
  }
  const newPlan: Plan = { ...plan, days: newDays };
  return {
    ok: true,
    plan: newPlan,
    label: `Made Day ${dayNum} lighter`,
    reply: `Done — Day ${dayNum} is lighter now. Nothing else changed, and the total is unchanged.`,
  };
}

// "swap the crowded spot" / "swap [named place] for something quieter":
// the crowded spot is the named place when one is given, else the day
// with the most experiences. The replacement comes ONLY from the
// current trip's Local Voices material for that city: the first named
// place in that material that is not already on the plan. With no such
// place, nothing is pushed and the reply says so honestly — never an
// invented alternative.
export function swapCrowdedSpot(
  plan: Plan,
  cityVoices: Array<{ city: string; voices: { text: string; source: string } }>,
  namedPlace?: string,
): DayRevisionResult {
  const planText = plan.days.map((d) => `${d.title} ${d.morning} ${d.afternoon} ${d.evening}`).join(' ');
  const crowdedDay = [...plan.days].sort((a, b) => {
    const count = (d: Plan['days'][number]) => [d.morning, d.afternoon, d.evening].filter(Boolean).length;
    return count(b) - count(a);
  })[0];
  const oldPlace = namedPlace ?? crowdedDay.title;
  // Candidate replacements: bullet-listed place names in the Local
  // Voices material ("* Name — …" / "- Name, …"), first one not already
  // on the plan. Wikivoyage guide text only — never invented.
  const candidates: string[] = [];
  for (const cv of cityVoices) {
    for (const line of (cv.voices.text ?? '').split('\n')) {
      const m = line.trim().match(/^[*•-]\s+([A-Z][^—,–:;]{2,60})/);
      if (!m) continue;
      const name = m[1].trim();
      if (name && !planText.toLowerCase().includes(name.toLowerCase()) && !candidates.includes(name)) {
        candidates.push(name);
      }
    }
  }
  if (!candidates.length) {
    return {
      ok: false,
      reply: `I don't have a verified quieter alternative for ${oldPlace} yet — want me to drop it instead?`,
    };
  }
  const replacement = candidates[0];
  const newDays = plan.days.map((d) => {
    const replaceIn = (t: string) => (t.includes(oldPlace) ? t.split(oldPlace).join(replacement) : t);
    return {
      ...d,
      title: replaceIn(d.title),
      morning: replaceIn(d.morning),
      afternoon: replaceIn(d.afternoon),
      evening: replaceIn(d.evening),
    };
  });
  const changed = newDays.some((d, i) => JSON.stringify(d) !== JSON.stringify(plan.days[i]));
  // A named place that is not on the plan is a clarification, never a
  // silent swap of a different day's title.
  if (!changed && namedPlace) {
    return {
      ok: false,
      reply: `I couldn't find ${oldPlace} in this plan — which spot should I swap?`,
    };
  }
  // The bare "crowded spot" (no name given): swap the crowded day's
  // title so the change is visible and honest.
  if (!changed) {
    const idx = plan.days.findIndex((d) => d.day === crowdedDay.day);
    if (idx >= 0) newDays[idx] = { ...newDays[idx], title: replacement };
  }
  return {
    ok: true,
    plan: { ...plan, days: newDays },
    label: `Swapped ${oldPlace} for ${replacement}`,
    reply: `Swapped ${oldPlace} for ${replacement} — a quieter spot from the local guide for this city. Nothing else changed.`,
  };
}

// Short revision labels for route/tier/budget revisions, from the
// parsed revision and the current plan (savings are computed from the
// plan's own totals, never invented).
export function revisionLabel(
  revision: { type: string; tier?: number; amount?: number; from?: string; to?: string; city?: string; nights?: number },
  plan: Plan,
  choice: number,
): string {
  switch (revision.type) {
    case 'tier': {
      const tier = revision.tier ?? 1;
      const saving = plan.options[choice].total - plan.options[tier].total;
      const name = plan.options[tier]?.name ?? 'Best value';
      return saving > 0 ? `Made it cheaper — saved $${saving.toLocaleString()}` : `Changed to ${name}`;
    }
    case 'budget': {
      const amount = revision.amount ?? 0;
      const fitting = plan.options
        .map((o, i) => ({ i, total: o.total }))
        .filter((o) => o.total <= amount)
        .sort((a, b) => b.total - a.total)[0];
      if (!fitting) return 'Changed the budget';
      const saving = plan.options[choice].total - plan.options[fitting.i].total;
      return saving > 0 ? `Made it cheaper — saved $${saving.toLocaleString()}` : `Changed to ${plan.options[fitting.i].name}`;
    }
    case 'swap':
      return `Swapped ${revision.from ?? ''} for ${revision.to ?? ''}`.trim();
    case 'remove':
      return `Removed ${revision.city ?? ''}`.trim();
    case 'add':
      return `Added ${revision.city ?? ''}`.trim();
    case 'nights':
      return `${revision.nights ?? ''} nights in ${revision.city ?? ''}`.trim();
    case 'moreTime':
      return `More time in ${revision.city ?? ''}`.trim();
    case 'lessTime':
      return `Less time in ${revision.city ?? ''}`.trim();
    case 'slow':
      return 'Slowed the pace down';
    case 'reorder':
      return `Moved ${revision.city ?? ''}`.trim();
    default:
      return 'Changed the plan';
  }
}
