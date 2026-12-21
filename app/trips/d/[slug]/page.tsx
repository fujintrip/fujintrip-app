// Destination hub (Dec 12, 2026): every shared plan for one city, e.g.
// /trips/d/lisbon — "Lisbon itineraries from real travelers". The page
// search engines rank for "<city> itinerary"; each card links to the
// full trip page.
import SiteFooter from '../../../../components/site/SiteFooter';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import LibraryHeader from '../../../../components/library/LibraryHeader';
import s from '../../../../components/library/Library.module.css';
import { listDestinations, listPublicTrips, reviewsForRoots } from '../../../../lib/tripStore';
import { destinationSlug, libraryCard, rankCards } from '../../../../lib/tripLibrary';
import { formatUsd } from '../../../../lib/tripPlan';
import { leadPhotoFor } from '../../../../lib/data';
import { SITE_URL } from '../../../../lib/routePages';

export const dynamic = 'force-dynamic';

async function load(slug: string) {
  const dest = (await listDestinations().catch(() => [])).find((d) => d.slug === slug);
  if (!dest) return null;
  const trips = (await listPublicTrips(dest.city, 100)).filter((t) => t.plan.stops.some((st) => destinationSlug(st.city) === slug));
  const reviews = await reviewsForRoots(trips.map((t) => t.id));
  return { dest, cards: rankCards(trips.map((t) => libraryCard(t, reviews.get(t.id) ?? []))) };
}

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const data = await load(params.slug);
  if (!data) return { title: 'Destination not found | FujinTrip' };
  const { dest, cards } = data;
  const title = `${dest.city} itineraries: ${cards.length} day-by-day trip plan${cards.length === 1 ? '' : 's'} | FujinTrip`;
  const description = `Free ${dest.city}${dest.country ? `, ${dest.country}` : ''} itineraries travelers planned and shared — with prices for three budgets and honest post-trip reviews. Reuse any plan free.`;
  const url = `${SITE_URL}/trips/d/${dest.slug}`;
  return { title, description, alternates: { canonical: url }, openGraph: { title, description, url, type: 'website' } };
}

export default async function DestinationPage({ params }: { params: { slug: string } }) {
  const data = await load(params.slug);
  if (!data) notFound();
  const { dest, cards } = data;
  const reviewed = cards.filter((c) => c.reviewCount > 0).length;
  return (
    <div className={s.page}>
      <LibraryHeader />
      <div className={s.wrap}>
        <div className={s.hero}>
          <p className={s.muted}>
            <Link href="/trips">Trip library</Link> › {dest.city}
          </p>
          <h1>
            {dest.city} itineraries from real travelers
          </h1>
          <p>
            {cards.length} day-by-day plan{cards.length === 1 ? '' : 's'} for {dest.city}
            {dest.country ? `, ${dest.country}` : ''}, planned with Fujin AI and shared by travelers
            {reviewed ? ` — ${reviewed} reviewed after the trip` : ''}. Open any plan to see every day, or reuse it free and adapt it to your dates.
          </p>
        </div>
        <div className={s.grid}>
          {cards.map((c) => {
            const photo = leadPhotoFor(c.cities[0] ?? c.title, c.cities);
            return (
              <article key={c.id} className={s.card}>
                <div className={s.cardImg} style={photo ? { backgroundImage: `linear-gradient(180deg,transparent 40%,rgba(0,0,0,.55)),url(${photo})` } : undefined}>
                  <span>{c.cities.slice(0, 4).join(' · ')}</span>
                </div>
                <div className={s.cardBody}>
                  <h2 style={{ margin: 0, font: '700 17px/1.25 var(--font-display), system-ui' }}>
                    <Link href={c.path} style={{ color: 'inherit', textDecoration: 'none' }}>
                      {c.title}
                    </Link>
                  </h2>
                  {c.summary && <p>{c.summary}</p>}
                  <div className={s.facts}>
                    <span>{c.days} days</span>
                    <span>{c.pace}</span>
                    {c.bestValueUsd !== null && <span>≈ {formatUsd(c.bestValueUsd)} best value</span>}
                  </div>
                  <div className={s.cardFoot}>
                    <small>{c.reviewCount ? <span className={s.stars}>★ {c.avgOverall} ({c.reviewCount})</span> : 'AI plan · not reviewed yet'}</small>
                    <Link className={s.cta} href={`/?reuse=${c.id}`}>
                      Use free
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
        <div className={s.box} style={{ marginTop: 24 }}>
          <h2>Want a {dest.city} plan made for you?</h2>
          <p className={s.muted} style={{ marginBottom: 12 }}>
            Tell Fujin AI your dates, budget and style — it starts from what worked for these travelers and checks live prices.
          </p>
          <Link className={s.cta} href="/planner">
            Plan my {dest.city} trip
          </Link>
        </div>
      </div>
      <SiteFooter />
    </div>
  );
}
