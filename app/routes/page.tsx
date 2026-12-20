// Routes index (Rome2rio lesson #4, Dec 9, 2026): /routes — every
// data-backed A-to-B page, grouped by trip, so crawlers and
// travellers reach each route page in one hop. Static; the list is
// exactly lib/routePages.ts allRoutePages(), nothing more.
import { AccountButton } from '../../components/AccountGate';
import type { Metadata } from 'next';
import { SITE_URL, allRoutePages } from '../../lib/routePages';

export const metadata: Metadata = {
  title: 'Ways to travel between cities | FujinTrip',
  description:
    'Train, bus, ferry and flight legs from FujinTrip’s trip plans — planning-estimate price ranges, booking guidance, and a path into Fujin AI for live prices.',
  alternates: { canonical: `${SITE_URL}/routes` },
};

export default function RoutesIndexPage() {
  const pages = allRoutePages();
  const groups = new Map<string, typeof pages>();
  for (const page of pages) {
    const group = groups.get(page.destination) ?? [];
    group.push(page);
    groups.set(page.destination, group);
  }
  return (
    <div>
      <header>
        <div className="wrap topbar">
          <div>
            <div className="logo">
              Fujin<span>Trip</span>
            </div>
            <div className="tag">Ride the wind. Pay less. · fujintrip.com</div>
          </div>
          <AccountButton />
        </div>
      </header>
      <main className="route-page">
        <p className="route-eyebrow">Routes</p>
        <h1 className="route-title">Ways to travel between cities</h1>
        <p className="route-sub">
          Every leg of our trip plans, city to city: the way the plan travels it, what it budgets
          per traveler (a planning estimate), and how to book it. Live prices are checked by Fujin
          AI in the chat.
        </p>
        {[...groups.entries()].map(([destination, group]) => (
          <section className="route-index-group" key={destination}>
            <h2>{destination}</h2>
            <ul className="route-links">
              {group.map((page) => (
                <li key={page.slug}>
                  <a href={`/routes/${page.slug}`}>
                    {page.from} to {page.to}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </main>
      <footer>
        <div className="wrap">
          <p>
            <strong>FujinTrip</strong> — Ride the wind. Pay less. Named for Fujin, Japan’s wind
            god.
          </p>
          <p>
            <a href="/">Back to FujinTrip</a> · <a href="/privacy">Privacy Policy</a>
          </p>
        </div>
      </footer>
    </div>
  );
}
