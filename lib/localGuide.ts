// Local guide (Dec 15, 2026): the traveller-experience view of a plan —
// landmarks, food, neighbourhoods and local tips — each item labelled
// with where it came from. Pure: built from the plan the AI wrote plus
// the evidence tools' results. Ratings are NOT part of this model:
// they are fetched fresh from Google when the traveller opens the
// guide and never stored (Google terms). Nothing here invents a
// rating or a review.
import type { TripPlan } from './tripPlan';
import type { TipsResult } from './plannerAgent';

export type GuidePlace = { name: string; city: string; note: string };
export type GuideSection = {
  landmarks: GuidePlace[];
  food: GuidePlace[];
  neighbourhoods: { city: string; area: string }[];
  tips: string[]; // from the AI plan — labelled "check before you go"
  guides: { city: string; source: string; url: string | null; checkedAt: string | null }[];
};

const MAX_LANDMARKS = 8;
const MAX_FOOD = 6;

export function buildLocalGuide(trip: TripPlan, tips: TipsResult[] = []): GuideSection {
  const seen = new Set<string>();
  const pick = (kinds: string[], max: number): GuidePlace[] => {
    const out: GuidePlace[] = [];
    for (const d of trip.days) {
      for (const a of d.activities) {
        if (!kinds.includes(a.kind)) continue;
        const name = (a.place || a.title).trim();
        const key = `${d.city}|${name}`.toLowerCase();
        if (!name || seen.has(key)) continue;
        seen.add(key);
        out.push({ name, city: d.city, note: a.description.slice(0, 160) });
        if (out.length >= max) return out;
      }
    }
    return out;
  };
  return {
    landmarks: pick(['sight', 'nature'], MAX_LANDMARKS),
    food: pick(['food'], MAX_FOOD),
    neighbourhoods: trip.stops.filter((s) => s.stayArea.trim()).map((s) => ({ city: s.city, area: s.stayArea.trim() })),
    tips: trip.tips.slice(0, 8),
    guides: tips
      .filter((t) => t.found)
      .map((t) => ({ city: t.city, source: t.source, url: t.url ?? null, checkedAt: t.checkedAt ?? null })),
  };
}

export function guideIsEmpty(g: GuideSection): boolean {
  return !g.landmarks.length && !g.food.length && !g.neighbourhoods.length && !g.tips.length && !g.guides.length;
}
