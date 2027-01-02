// The last search, on this device only (home sections 3 and 4, Dec 26 2026).
// Written whenever a search runs (home card, /search widget, a followed
// search link); read by "Still looking for…" and listed in Recent
// activity. Cleared by the home Clear history control.
import { HOME_TABS } from './homeTabs';
import { searchHomeHref } from './landingNav';
import { destinationPhoto, searchQueryToParams, type SearchQuery } from './searchPlaces';
import { LAST_SEARCH_KEY, recordActivity } from './activity';

export function searchPlace(q: SearchQuery): string {
  if (q.tab === 'flights' || q.tab === 'buses') return `${q.from || 'Anywhere'} → ${q.to || 'Anywhere'}`;
  if (q.tab === 'taxis') return `${q.from || 'Anywhere'} → ${q.dropoff || 'Anywhere'}`;
  return q.dest || 'Anywhere';
}

export function searchDates(q: SearchQuery): string {
  const fmt = (d: string) => {
    const t = Date.parse(`${d}T12:00:00Z`);
    return Number.isFinite(t) ? new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : d;
  };
  return q.depart ? `${fmt(q.depart)}${q.ret ? ` – ${fmt(q.ret)}` : ''}` : 'Flexible dates';
}

export function searchTabLabel(q: SearchQuery): string {
  return HOME_TABS.find((t) => t.id === q.tab)?.label ?? q.tab;
}

/**
 * The two lines of the compact results hero (P2, Jan 2 2027): what was
 * searched, and when and for how many. Stays count guests, the rest
 * travelers.
 */
export function compactHeroLines(q: SearchQuery): { title: string; line: string } {
  const people = q.tab === 'hotels' ? q.guests || q.travelers : q.travelers;
  const noun = q.tab === 'hotels' ? 'guest' : 'traveler';
  return {
    title: `${searchTabLabel(q)}: ${searchPlace(q)}`,
    line: `${searchDates(q)} · ${people} ${noun}${people === 1 ? '' : 's'}`,
  };
}

export function searchHref(q: SearchQuery): string {
  return searchHomeHref(searchQueryToParams(q));
}

export function parseLastSearch(raw: string | null): SearchQuery | null {
  if (!raw) return null;
  try {
    const q = JSON.parse(raw) as Partial<SearchQuery>;
    return q && typeof q === 'object' && HOME_TABS.some((t) => t.id === q.tab) && searchHasPlace(q as SearchQuery) ? (q as SearchQuery) : null;
  } catch {
    return null;
  }
}

/**
 * Does this search name any place? A bare /search?tab=taxis link, or a
 * search sent with every place box empty, names none: remembering it
 * filled Recent activity with "Taxis: Anywhere → Anywhere" cards
 * (page review, Dec 29 2026).
 */
export function searchHasPlace(q: SearchQuery): boolean {
  const vals = [q.dest, q.from, q.to, q.dropoff];
  return vals.some((v) => typeof v === 'string' && v.trim() !== '');
}

/** The photo for a remembered search: the place it goes to, when we have one on file. */
export function searchPhoto(q: SearchQuery): string | undefined {
  const raw = (q.tab === 'flights' || q.tab === 'buses' ? q.to : q.tab === 'taxis' ? q.dropoff || q.from : q.dest) || '';
  const city = raw.split(',')[0].replace(/\s*\([^)]*\)\s*$/, '').trim();
  if (!city) return undefined;
  return destinationPhoto(city) ?? undefined;
}

export function rememberSearch(q: SearchQuery): void {
  if (!searchHasPlace(q)) return;
  try {
    localStorage.setItem(LAST_SEARCH_KEY, JSON.stringify(q));
  } catch {
    return;
  }
  recordActivity({
    kind: 'searched',
    title: `${searchTabLabel(q)}: ${searchPlace(q)}`,
    sub: `${searchDates(q)} · ${q.travelers} traveler${q.travelers > 1 ? 's' : ''}`,
    href: searchHref(q),
    photo: searchPhoto(q),
  });
}

/**
 * The photo for a search card saved before searches carried one
 * ("Stays: Lisbon", "Flights: Boston → Lisbon"): the place it goes to.
 */
export function photoForSearchTitle(title: string): string | undefined {
  const i = title.indexOf(': ');
  if (i < 0) return undefined;
  const place = title.slice(i + 2).split('→').pop()!.split(',')[0].trim();
  if (!place || place === 'Anywhere') return undefined;
  return destinationPhoto(place) ?? undefined;
}
