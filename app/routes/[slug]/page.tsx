// Route page (Rome2rio lesson #4, Dec 9, 2026): /routes/[slug] —
// a static, indexable A-to-B page ("Prague to Vienna: ways to
// travel by train, bus") generated only for legs the repo holds
// data for (lib/routePages.ts). Server-rendered, no live fare
// fetch on render (no billable calls): estimates are labeled
// planning estimates with their ±15% band, and the traveller is
// sent into the chat where Fujin AI re-checks live prices.
import { AccountButton } from '../../../components/AccountGate';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ESTIMATE_RANGE_NOTE } from '../../../lib/priceRanges';
import {
  SITE_URL,
  allRoutePages,
  routeFaqJsonLd,
  routePageForSlug,
} from '../../../lib/routePages';

export const dynamicParams = false;

export function generateStaticParams() {
  return allRoutePages().map((p) => ({ slug: p.slug }));
}

export function generateMetadata({ params }: { params: { slug: string } }): Metadata {
  const page = routePageForSlug(params.slug);
  if (!page) return {};
  const url = `${SITE_URL}/routes/${page.slug}`;
  return {
    title: page.title,
    description: page.description,
    alternates: { canonical: url },
    openGraph: {
      title: page.title,
      description: page.description,
      url,
      type: 'article',
      ...(page.photo ? { images: [{ url: page.photo, alt: `${page.from} to ${page.to}` }] } : {}),
    },
  };
}

const BADGE_LABEL: Record<string, string> = {
  best: 'Best · in our plan',
  cheapest: 'Cheapest priced here',
};

export default function RoutePage({ params }: { params: { slug: string } }) {
  const page = routePageForSlug(params.slug);
  if (!page) notFound();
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
        <p className="route-eyebrow">
          {page.destination} · {page.routeLine}
        </p>
        <h1 className="route-title">
          {page.from} to {page.to}: ways to travel
        </h1>
        <p className="route-sub">
          {page.ways.length} way{page.ways.length > 1 ? 's' : ''} to get from {page.from}
          {page.fromCountry ? `, ${page.fromCountry}` : ''} to {page.to}
          {page.toCountry ? `, ${page.toCountry}` : ''}
          {page.distanceKm
            ? ` — about ${page.distanceKm.toLocaleString()} km in a straight line`
            : ''}
          . This leg sits inside our {page.days}-day {page.destination} plan, and the price below
          is what the plan budgets for it per traveler: a planning estimate, not a quoted fare.
          Live prices are checked in the chat before you book.
        </p>
        {page.photo && (
          // Verified-pool photo only (lib/data.ts); plain img so the
          // static page needs no image optimizer config for remote
          // hosts.
          // eslint-disable-next-line @next/next/no-img-element
          <img className="route-photo" src={page.photo} alt={`${page.from} to ${page.to} trip`} />
        )}

        <section aria-label="Ways to travel">
          <div className="route-ways">
            {page.ways.map((way) => (
              <article className="route-way" key={way.mode}>
                <div className="route-way-head">
                  <h2 className="route-way-label">
                    {way.icon} {way.label}
                  </h2>
                  {way.badges.map((b) => (
                    <span className="route-badge" key={b}>
                      {BADGE_LABEL[b]}
                    </span>
                  ))}
                  <span className="route-way-price">{way.priceText}</span>
                </div>
                {way.operator && <p className="route-way-meta">{way.operator}</p>}
                <p className="route-way-meta">
                  {way.durationLabel ?? 'Journey time not quoted here — check the timetable for your date.'}
                </p>
                <p className="route-way-note">{way.note}</p>
                {way.action && (
                  <>
                    <p className="route-way-action">
                      <a href={way.action.url} target="_blank" rel="noopener noreferrer">
                        {way.action.label}
                      </a>
                    </p>
                    <p className="route-disclosure">{way.action.disclosure}</p>
                  </>
                )}
              </article>
            ))}
          </div>
          <p className="plan-muted">{ESTIMATE_RANGE_NOTE}</p>
        </section>

        {page.knowHow && (
          <section className="route-section">
            <h2>{page.knowHow.title}</h2>
            <ul>
              {page.knowHow.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <p className="plan-muted">{page.knowHow.notIncluded}</p>
          </section>
        )}

        <section className="route-section">
          <h2>
            The whole trip: {page.destination}, {page.days} days
          </h2>
          <p>
            {page.routeLine} — {page.nights} nights.
            {page.toIntro ? ` ${page.to}: ${page.toIntro}` : ''} {page.bestNote}
          </p>
          <p>
            {page.tiers.map((t) => `${t.name} ${t.range}`).join(' · ')} per traveler — planning
            estimates covering flights, stay, car and activities, with this leg inside the total.
          </p>
          <p>
            <a className="primary" href={page.chatHref}>
              Plan this trip with Fujin AI
            </a>{' '}
            <a href={page.destinationHref}>See the {page.destination} trip →</a>
          </p>
          <p className="plan-muted">
            Fujin AI re-checks live flight prices in the chat and shows every resource with its
            book link — booking happens on the provider&apos;s site.
          </p>
        </section>

        <section className="route-section">
          <h2>
            {page.from} to {page.to}: questions
          </h2>
          {page.faq.map((f) => (
            <div className="route-faq" key={f.q}>
              <h3>{f.q}</h3>
              <p>{f.a}</p>
            </div>
          ))}
        </section>

        <section className="route-section">
          <h2>More ways to travel</h2>
          <ul className="route-links">
            <li>
              <a href={`/routes/${page.reverseSlug}`}>
                {page.to} to {page.from}
              </a>
            </li>
            {page.related.map((r) => (
              <li key={r.slug}>
                <a href={`/routes/${r.slug}`}>{r.label}</a>
              </li>
            ))}
            <li>
              <a href="/routes">All routes</a>
            </li>
          </ul>
        </section>
      </main>
      <footer>
        <div className="wrap">
          <p>
            <strong>FujinTrip</strong> — Ride the wind. Pay less. Named for Fujin, Japan’s wind
            god.
          </p>
          <p>
            <a href="/">Back to FujinTrip</a> · <a href="/routes">Routes</a> ·{' '}
            <a href="/privacy">Privacy Policy</a>
          </p>
        </div>
      </footer>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: routeFaqJsonLd(page) }}
      />
    </div>
  );
}
