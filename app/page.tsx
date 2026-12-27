import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import Home from '../components/home/Home';
import { listPublicTrips, reviewsForRoots } from '../lib/tripStore';
import { isPublicReview, libraryCard, shownAuthor, sortCards, type TripReview } from '../lib/tripLibrary';
import { tripNights } from '../lib/tripPlan';
import { leadPhotoFor } from '../lib/data';
import { countryFromHeaders } from '../lib/exploreLinks';
import type { HomePlan } from '../components/home/RecentPlans';
import type { HomeReview } from '../components/home/PeopleExperience';
import { planLinkRequest } from '../lib/planLink';
import { BRAND, BRAND_URL, siteJsonLd } from '../lib/brand';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Fujin — Flights, stays, cars, cruises and an AI trip planner',
  description:
    'Search flights, stays, cars, cruises and things to do, start from a ready-made trip, or let Fujin AI plan the whole trip day by day with live prices.',
  alternates: { canonical: '/' },
  openGraph: { siteName: BRAND, title: 'Fujin — Flights, stays, cars, cruises and an AI trip planner', url: BRAND_URL, type: 'website' },
};

// The travel home page (Dec 21, 2026): category nav with the AI Planner
// button, a tabbed search, destinations, deals, ready plans. The planner
// itself lives on /planner; links made for it (/?q=, /?reuse=, /?pdf=,
// including sign-in's way back for the PDF) are sent there unchanged.
const PLANNER_PARAMS = ['q', 'reuse', 'pdf', 'remix'];

export default async function HomePage({ searchParams }: { searchParams?: Record<string, string | string[] | undefined> }) {
  const params = searchParams ?? {};
  const planAsk = planLinkRequest(params);
  if (planAsk) redirect(`/planner?q=${encodeURIComponent(planAsk)}`);
  if (PLANNER_PARAMS.some((k) => params[k] !== undefined)) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) for (const one of Array.isArray(v) ? v : v === undefined ? [] : [v]) qs.append(k, one);
    redirect(`/planner?${qs.toString()}`);
  }
  const trips = await listPublicTrips('', 12, 'top').catch(() => []);
  const reviews = await reviewsForRoots(trips.map((t) => t.id)).catch(() => new Map());
  const byId = new Map(trips.map((t) => [t.id, t]));
  // Section 9: public plans only (scrubbed cards). Nothing is seeded when there are none.
  const plans: HomePlan[] = sortCards(trips.map((t) => libraryCard(t, reviews.get(t.id) ?? [])), 'top')
    .slice(0, 4)
    .map((c) => {
      const t = byId.get(c.id);
      return { ...c, nights: t ? tripNights(t.plan) : Math.max(0, c.days - 1), photo: c.cities[0] ? leadPhotoFor(c.cities[0], c.cities) : null };
    });
  // Section 11: reviews travellers published, not hidden, with a highlight.
  const people: HomeReview[] = trips
    .flatMap((t) =>
      ((reviews.get(t.id) ?? []) as TripReview[])
        .filter((r) => isPublicReview(r) && r.highlight.trim().length >= 20)
        .map((r) => ({
          id: r.id,
          overall: Math.max(1, Math.min(5, Math.round(r.overall))),
          highlight: r.highlight.trim().slice(0, 280),
          author: shownAuthor(r.authorName),
          // The masked public copy (viewTrip via libraryCard), never the stored title.
          planTitle: libraryCard(t, []).title,
          planPath: libraryCard(t, []).path,
          date: new Date(r.createdAt).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
        })),
    )
    .slice(0, 3);
  // Section 10: the approximate country the hosting edge adds, if any. Read per request, never stored.
  const h = headers();
  const country = countryFromHeaders((n) => h.get(n));
  return (
    <>
      <Home plans={plans} reviews={people} country={country} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: siteJsonLd() }} />
    </>
  );
}
