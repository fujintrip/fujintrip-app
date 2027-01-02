// The Trains form (P1, Jan 2 2027). The review found /trains had only a
// free-text box that sent people to the planner. Now From, To, Date and
// Travelers give an answer on the page itself, from lib/railRoutes: the
// real line between the two cities and where to book it. No fare is
// shown (they change by date), no request is made and no AI is spent.
//
// Links: the railway's own site when it sells its own tickets (Fujin earns
// nothing), else Omio's tracked link. Neither link takes a route or date,
// so the card says to enter them there. Nothing here builds a tracking
// parameter or guesses a deep link.
import { normPlace } from "./normPlace";
import { railLegs, omioSells, type RailLine } from "./railRoutes";

export type TrainQuery = {
  from: string;
  to: string;
  date: string;
  travelers: number;
};

export type TrainLink = {
  href: string;
  provider: string;
  official: boolean;
  earns: boolean;
};

export type TrainAnswer =
  | {
      kind: "line";
      line: RailLine;
      from: string;
      to: string;
      link: TrainLink;
      enterThere: string;
      facts: string[];
    }
  | { kind: "none"; from: string; to: string; message: string }
  | { kind: "invalid"; errors: Partial<Record<keyof TrainQuery, string>> };

const clean = (v: string) => v.replace(/\s+/g, " ").trim();
const stop = (city: string) => ({
  city,
  country: "",
  nights: 0,
  lat: 0,
  lng: 0,
  stayArea: "",
});
const has = (text: string, name: string) =>
  ` ${normPlace(text)} `.includes(` ${normPlace(name)} `);
/** The line's own name for a city the traveler typed ("Mecca" → "Makkah"), or null. */
export const cityOnLine = (l: RailLine, city: string): string | null =>
  l.cities.find((names) => names.some((n) => has(city, n)))?.[0] ?? null;

/** YYYY-MM-DD in the traveler's own day, so "today" is never called past. */
export function todayIso(now: Date = new Date()): string {
  const d = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return d.toISOString().slice(0, 10);
}

export function checkTrainQuery(
  q: TrainQuery,
  now: Date = new Date(),
): Partial<Record<keyof TrainQuery, string>> {
  const errors: Partial<Record<keyof TrainQuery, string>> = {};
  const from = clean(q.from);
  const to = clean(q.to);
  if (!from) errors.from = "Enter the city you leave from.";
  if (!to) errors.to = "Enter the city you are going to.";
  if (from && to && from.toLowerCase() === to.toLowerCase())
    errors.to = "Choose a different city from where you leave.";
  if (q.date && !/^\d{4}-\d{2}-\d{2}$/.test(q.date))
    errors.date = "Choose a date.";
  else if (q.date && q.date < todayIso(now))
    errors.date = "That date has passed. Choose today or later.";
  if (!Number.isInteger(q.travelers) || q.travelers < 1 || q.travelers > 9)
    errors.travelers = "Choose 1 to 9 travelers.";
  return errors;
}

const fmtDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
};

/** What to type on the partner's site, in the traveler's own words. */
export function enterThereLine(
  provider: string,
  q: TrainQuery,
  from: string,
  to: string,
): string {
  const when = q.date ? ` on ${fmtDate(q.date)}` : "";
  const who = `${q.travelers} ${q.travelers === 1 ? "traveler" : "travelers"}`;
  return `Search on ${provider}: enter ${from} to ${to}${when}, ${who}, there.`;
}

export function trainAnswer(
  q: TrainQuery,
  omioHref: string,
  now: Date = new Date(),
): TrainAnswer {
  const errors = checkTrainQuery(q, now);
  if (Object.keys(errors).length) return { kind: "invalid", errors };
  const from = clean(q.from);
  const to = clean(q.to);
  // Both cities must be on the line as asked; railLegs' Haramain rule
  // (one city is enough in a plan) would otherwise add a leg nobody asked for.
  const leg =
    railLegs({ stops: [stop(from), stop(to)] }).find(
      (g) =>
        cityOnLine(g.line, from) === g.from && cityOnLine(g.line, to) === g.to,
    ) ?? null;
  if (!leg) {
    return {
      kind: "none",
      from,
      to,
      message: `Fujin doesn't list a direct train line from ${from} to ${to}. Ask Fujin AI to plan the way there, or compare trains and buses with the partners below.`,
    };
  }
  const official = Boolean(leg.line.url) && !leg.line.omio;
  const link: TrainLink = official
    ? {
        href: leg.line.url as string,
        provider: leg.line.site,
        official: true,
        earns: false,
      }
    : { href: omioHref, provider: "Omio", official: false, earns: true };
  return {
    kind: "line",
    line: leg.line,
    from: leg.from,
    to: leg.to,
    link,
    enterThere: enterThereLine(link.provider, q, leg.from, leg.to),
    facts: leg.line.facts,
  };
}

/** The planner opens with this filled in; nothing is sent until the traveler taps send. */
export function trainPlannerQuery(q: TrainQuery): string {
  const from = clean(q.from);
  const to = clean(q.to);
  const when = q.date ? ` on ${fmtDate(q.date)}` : "";
  const who = q.travelers > 1 ? ` for ${q.travelers} travelers` : "";
  return `${from} to ${to} by train${when}${who}`;
}

export { omioSells };
