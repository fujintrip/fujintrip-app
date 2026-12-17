// Day guide (Dec 16, 2026): one plan day split into morning / afternoon /
// evening, each with its landmark, its food stop and the travel time
// between consecutive stops. Pure — the live data (hours, ratings,
// weather, events, nearby food) is joined in by /api/day-guide and the
// browser, each with its own source and checked time.
//
// Travel times here are ROUGH ESTIMATES from straight-line distance
// (labelled as such): walking 4.8 km/h × 1.3 detour; beyond a 25-minute
// walk, transit/taxi at ~18 km/h + 8 min waiting. Real routing (Google
// Routes) is a later paid step.
import type { TripActivity, TripDay } from './tripPlan';

export type DayPartName = 'morning' | 'afternoon' | 'evening';

export type TravelLeg = {
  from: string;
  to: string;
  km: number | null;
  minutes: number | null;
  mode: 'walk' | 'transit' | 'unknown';
  label: string; // always says "estimate"
  // Map positions, so the server can replace the estimate with a real
  // routed time (Geoapify) — null when either end has no position.
  fromPt: { lat: number; lng: number } | null;
  toPt: { lat: number; lng: number } | null;
};

// A routed time replaces the estimate's label; the source is named.
export function routedLabel(r: { minutes: number; mode: 'walk' | 'approximated_transit' }): string {
  return r.mode === 'walk' ? `${r.minutes} min walk` : `≈ ${r.minutes} min by public transport (approximate)`;
}

export type DayPart = {
  part: DayPartName;
  activities: TripActivity[];
  landmark: TripActivity | null;
  food: TripActivity | null;
  legs: TravelLeg[];
};

const LANDMARK_KINDS = ['sight', 'nature', 'activity'];

export function partOf(time: string, index: number, count: number): DayPartName {
  const t = time.trim().toLowerCase();
  const m = t.match(/^(\d{1,2})[:.h](\d{2})/) ?? t.match(/^(\d{1,2})\s*(am|pm)/);
  if (m) {
    let h = Number(m[1]);
    if (m[2] === 'pm' && h < 12) h += 12;
    if (m[2] === 'am' && h === 12) h = 0;
    if (h < 12) return 'morning';
    if (h < 17) return 'afternoon';
    return 'evening';
  }
  if (/morning|breakfast|sunrise|early/.test(t)) return 'morning';
  if (/afternoon|lunch|noon|midday/.test(t)) return 'afternoon';
  if (/evening|night|dinner|sunset|late/.test(t)) return 'evening';
  // No time given: spread by position in the day.
  const third = count / 3;
  return index < third ? 'morning' : index < 2 * third ? 'afternoon' : 'evening';
}

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export function travelEstimate(a: TripActivity, b: TripActivity): TravelLeg {
  const from = a.place || a.title;
  const to = b.place || b.title;
  if (a.lat === null || a.lng === null || b.lat === null || b.lng === null) {
    return { from, to, km: null, minutes: null, mode: 'unknown', label: 'Travel time not estimated (no map position)', fromPt: null, toPt: null };
  }
  const fromPt = { lat: a.lat, lng: a.lng };
  const toPt = { lat: b.lat, lng: b.lng };
  const km = haversineKm(fromPt, toPt);
  const walkMin = Math.round(((km * 1.3) / 4.8) * 60);
  if (walkMin <= 25) {
    return { from, to, km: Math.round(km * 10) / 10, minutes: Math.max(1, walkMin), mode: 'walk', label: `≈ ${Math.max(1, walkMin)} min walk (estimate)`, fromPt, toPt };
  }
  const transitMin = Math.round(((km * 1.3) / 18) * 60 + 8);
  return { from, to, km: Math.round(km * 10) / 10, minutes: transitMin, mode: 'transit', label: `≈ ${transitMin} min by transit or taxi (estimate)`, fromPt, toPt };
}

export function dayParts(day: TripDay): DayPart[] {
  const parts: Record<DayPartName, TripActivity[]> = { morning: [], afternoon: [], evening: [] };
  const acts = day.activities.filter((a) => a.kind !== 'stay');
  acts.forEach((a, i) => parts[partOf(a.time, i, acts.length)].push(a));
  // Legs follow the day's order, assigned to the part where the leg ends.
  const legsByPart: Record<DayPartName, TravelLeg[]> = { morning: [], afternoon: [], evening: [] };
  const moving = acts.filter((a) => a.kind !== 'transport');
  for (let i = 1; i < moving.length; i++) {
    legsByPart[partOf(moving[i].time, acts.indexOf(moving[i]), acts.length)].push(travelEstimate(moving[i - 1], moving[i]));
  }
  return (['morning', 'afternoon', 'evening'] as DayPartName[])
    .map((part) => ({
      part,
      activities: parts[part],
      landmark: parts[part].find((a) => LANDMARK_KINDS.includes(a.kind)) ?? null,
      food: parts[part].find((a) => a.kind === 'food') ?? null,
      legs: legsByPart[part],
    }))
    .filter((p) => p.activities.length > 0);
}

// Anchor point for "nearby" lookups in a part: its landmark, else any
// stop with coordinates.
export function partAnchor(p: DayPart): { lat: number; lng: number } | null {
  const a = [p.landmark, ...p.activities].find((x) => x && x.lat !== null && x.lng !== null);
  return a && a.lat !== null && a.lng !== null ? { lat: a.lat, lng: a.lng } : null;
}
