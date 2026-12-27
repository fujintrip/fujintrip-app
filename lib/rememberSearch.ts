// The last search, on this device only (home sections 3 and 4, Dec 26 2026).
// Written whenever a search runs (home card, /search widget, a followed
// search link); read by "Still looking for…" and listed in Recent
// activity. Cleared by the home Clear history control.
import { HOME_TABS } from './homeTabs';
import { searchHomeHref } from './landingNav';
import { searchQueryToParams, type SearchQuery } from './searchPlaces';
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

export function searchHref(q: SearchQuery): string {
  return searchHomeHref(searchQueryToParams(q));
}

export function parseLastSearch(raw: string | null): SearchQuery | null {
  if (!raw) return null;
  try {
    const q = JSON.parse(raw) as Partial<SearchQuery>;
    return q && typeof q === 'object' && HOME_TABS.some((t) => t.id === q.tab) ? (q as SearchQuery) : null;
  } catch {
    return null;
  }
}

export function rememberSearch(q: SearchQuery): void {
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
  });
}
