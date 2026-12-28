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
