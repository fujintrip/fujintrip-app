import type { Metadata } from 'next';
import FujinApp from '../../components/FujinApp';
import { homeTabIdFromQuery } from '../../lib/homeTabs';
import { searchQueryFromParams } from '../../lib/searchPlaces';
import { searchPageTitle } from '../../lib/pageTitles';

type SearchParams = Record<string, string | string[] | undefined>;

// Each search gets its own title (review #21, Dec 27 2026), e.g.
// "Fujin — Flights New York to Rome"; see lib/pageTitles.ts.
export function generateMetadata({ searchParams }: { searchParams?: SearchParams }): Metadata {
  return { title: searchPageTitle(searchParams ?? {}) };
}

// The old search homepage, moved here Dec 1, 2026 — the landing is the
// chat now, so this route is the safety net: the exact homepage code
// as it was, same tabs, same deep links, only the route changed.
// The homepage tabs are deep-linkable (?tab=flights): the server reads
// the param so a shared link — and the tests — land on the right tab.
// A full search deep link (?tab=flights&from=...&to=...&depart=...&return=...)
// also carries the search itself: the widget auto-submits it on mount
// so the results render without another click (direction v3).
// A ?tab= link switches the widget tab, nothing more — the old
// per-category landing shelf is gone (UX direction, Nov 19 2026 —
// P1-1), so there is no separate landing tab to pass.
export default function SearchPage({ searchParams }: { searchParams?: SearchParams }) {
  const params = searchParams ?? {};
  return <FujinApp variant="home" initialTab={homeTabIdFromQuery(params.tab ?? null)} initialSearch={searchQueryFromParams(params)} />;
}
