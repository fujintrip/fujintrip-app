// Dates shown on server-rendered cards (page test, Dec 28 2026).
// The server renders in UTC and en-US; a traveler's browser may be in
// another time zone or language, so a date formatted with the viewer's
// settings could read a day apart on the server and in the browser.
// React then throws away the server page (hydration errors #418/#425
// on /reels). Formatting with one fixed locale and zone keeps both
// renders identical.
export function shortDate(iso: string, withYear = true): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(withYear ? { year: 'numeric' as const } : {}),
    timeZone: 'UTC',
  });
}

// Trip dates in headings (page review, Dec 29 2026): search headings read
// "2027-03-10 – 2027-03-17". A traveler reads "Mar 10 – Mar 17, 2027".
// Works on the YYYY-MM-DD strings the search forms keep, in UTC, so the
// server and the browser print the same day. Anything else comes back as is.
const YMD = /^\d{4}-\d{2}-\d{2}$/;

export function dayLabel(ymd: string | null | undefined, withYear = true): string {
  if (!ymd) return '';
  if (!YMD.test(ymd)) return ymd;
  return shortDate(`${ymd}T12:00:00Z`, withYear) || ymd;
}

export function dateRangeLabel(depart: string | null | undefined, ret?: string | null, flexible = 'Flexible dates'): string {
  if (!depart) return flexible;
  if (!ret) return dayLabel(depart);
  const sameYear = YMD.test(depart) && YMD.test(ret) && depart.slice(0, 4) === ret.slice(0, 4);
  return `${dayLabel(depart, !sameYear)} – ${dayLabel(ret)}`;
}
