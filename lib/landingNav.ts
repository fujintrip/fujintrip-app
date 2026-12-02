// Chat-first landing (Dec 1, 2026): fujintrip.com (/) IS the chat now,
// and the old search homepage moved to /search as a safety net. Every
// search deep link that used to point at /?tab=… now points at
// /search?tab=…. One constant + one builder so the links can never
// drift apart again — every call site below uses searchHomeHref.

import { HOME_TABS } from './homeTabs';
import { categoryRouteFor } from './categoryLanding';

// The old search homepage's route — the safety net for the chat landing.
export const SEARCH_HOME_PATH = '/search';

// Build a /search deep link from a bare query string, with or without
// a leading '?'. An empty query is just the search homepage itself.
export function searchHomeHref(query: string): string {
  const q = query.startsWith('?') ? query.slice(1) : query;
  return q ? `${SEARCH_HOME_PATH}?${q}` : SEARCH_HOME_PATH;
}

// The slim nav on the chat landing: My Trips, the search homepage, and
// the 7 category landing pages — the whole old site, one tap away.
// Labels come from HOME_TABS and routes from categoryRouteFor, so the
// nav, the header and the widget tabs can never disagree.
export const LANDING_NAV_LINKS: { label: string; href: string }[] = [
  { label: 'My Trips', href: '/account' },
  { label: 'Search', href: SEARCH_HOME_PATH },
  ...HOME_TABS.map((t) => ({ label: t.label, href: categoryRouteFor(t.id) })),
];
