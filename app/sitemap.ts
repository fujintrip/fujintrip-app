// Sitemap (Rome2rio lesson #4, Dec 9, 2026): the site had no
// sitemap; route pages only earn their keep if crawlers can find
// them. Covers the chat landing, search, category pages, static
// pages, destination guides, the routes index and every generated
// route page. URLs are the real public ones on fujintrip.com.
import type { MetadataRoute } from 'next';
import { discoveryDestinations } from '../lib/discovery';
import { SITE_URL, allRoutePages } from '../lib/routePages';
import { listDestinations, listPublicIds } from '../lib/tripStore';
import { isIndexable, publicPlan, tripPath } from '../lib/tripLibrary';

// Built per request (the database is only reachable at run time), so
// newly shared trips reach crawlers right away.
export const dynamic = 'force-dynamic';

const CATEGORY_PATHS = [
  '/trains',
  '/food',
  '/packages',
  '/flights',
  '/hotels',
  '/cars',
  '/activities',
  '/cruises',
  '/buses',
  '/taxis',
];

const STATIC_PATHS = ['/', '/planner', '/search', '/chat', '/about', '/faq', '/contact', '/privacy', '/community', '/routes', '/trips'];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entry = (path: string, priority: number): MetadataRoute.Sitemap[number] => ({
    url: `${SITE_URL}${path}`,
    changeFrequency: 'weekly',
    priority,
  });
  return [
    ...STATIC_PATHS.map((p) => entry(p, p === '/' ? 1 : 0.7)),
    ...CATEGORY_PATHS.map((p) => entry(p, 0.8)),
    ...discoveryDestinations().map((d) =>
      entry(`/destination/${encodeURIComponent(d.destination)}`, 0.6)
    ),
    ...allRoutePages().map((p) => entry(`/routes/${p.slug}`, 0.6)),
    // Shared trips (only plans with enough substance) and destination hubs.
    ...(await listDestinations().catch(() => [])).map((d) => entry(`/trips/d/${d.slug}`, 0.7)),
    ...(await listPublicIds().catch(() => []))
      .filter((t) => isIndexable(publicPlan(t.plan)))
      .map((t) => ({ url: `${SITE_URL}${tripPath(t.id, t.plan)}`, lastModified: t.updatedAt, changeFrequency: 'monthly' as const, priority: 0.5 })),
  ];
}
