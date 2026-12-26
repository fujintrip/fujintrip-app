import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Home from '../components/home/Home';
import { allPackages } from '../lib/packages';
import { listPublicTrips, reviewsForRoots } from '../lib/tripStore';
import { libraryCard, sortCards } from '../lib/tripLibrary';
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
  const shared = sortCards(trips.map((t) => libraryCard(t, reviews.get(t.id) ?? [])), 'top').slice(0, 4);
  const packages = allPackages().slice(0, 8).map((p) => ({ id: p.id, title: p.destination, stops: p.stops, nights: p.nights, experiences: p.experiences, photo: p.photo, perPerson: p.best.perTraveler }));
  return (
    <>
      <Home packages={packages} shared={shared} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: siteJsonLd() }} />
    </>
  );
}
