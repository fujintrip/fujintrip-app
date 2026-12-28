import { HOME_TABS, homeTabIdFromQuery, type HomeTabId } from './homeTabs';

// Page titles (review #21, Dec 27 2026): every page and every search
// gets its own browser-tab and search-engine title, in the site's
// "Fujin — …" form. A search names what was searched ("Fujin —
// Flights New York to Rome"); with nothing searched the title names
// the tab, and with no tab it is the general search title.

export const SEARCH_TITLE = 'Fujin — Search travel: flights, stays, cars and more';
export const ACCOUNT_TITLE = 'Fujin — My Trips';
export const CHECKOUT_TITLE = 'Fujin — Checkout';
// Detail pages for sandbox (test) hotels and activities (page test,
// Dec 28 2026: both showed the generic home title in the tab).
export const HOTEL_DETAIL_TITLE = 'Fujin — Stay details (test hotel)';
export const ACTIVITY_DETAIL_TITLE = 'Fujin — Activity details (test data)';

// Tabs that search a route (from → to) rather than one place.
const ROUTE_TABS: ReadonlySet<HomeTabId> = new Set(['flights', 'buses', 'taxis']);

// A place name from the URL, made safe for a title: control
// characters dropped, spaces collapsed, at most 60 characters.
function titlePlace(v: string | string[] | undefined): string {
  const raw = Array.isArray(v) ? v[0] : v;
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
    .trim();
}

export function searchPageTitle(params: Record<string, string | string[] | undefined>): string {
  const rawTab = Array.isArray(params.tab) ? params.tab[0] : params.tab;
  if (!rawTab) return SEARCH_TITLE;
  const tab = homeTabIdFromQuery(rawTab);
  const label = HOME_TABS.find((t) => t.id === tab)?.label ?? 'Travel';
  const from = titlePlace(params.from ?? params.origin);
  const to = titlePlace(params.to ?? params.destination);
  const dest = titlePlace(params.dest);
  if (ROUTE_TABS.has(tab)) {
    if (from && to) return `Fujin — ${label} ${from} to ${to}`;
    if (to) return `Fujin — ${label} to ${to}`;
    if (from) return `Fujin — ${label} from ${from}`;
    return `Fujin — Search ${label.toLowerCase()}`;
  }
  const place = dest || to;
  if (place) return tab === 'cruises' ? `Fujin — Cruises to ${place}` : `Fujin — ${label} in ${place}`;
  return `Fujin — Search ${label.toLowerCase()}`;
}

// A destination page's title from its URL segment.
export function destinationPageTitle(name: string): string {
  let decoded = name;
  try {
    decoded = decodeURIComponent(name);
  } catch {
    // A malformed segment stays as it came.
  }
  const place = titlePlace(decoded);
  return place ? `Fujin — ${place} trip plan` : 'Fujin — Destination';
}
