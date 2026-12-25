// Packages (Dec 20, 2026): ready-made trips. Guided tours from the
// owner's curated TourRadar links, and the best-rated plans travelers
// finished and shared in the trip library (opening one costs no AI).
import type { Metadata } from 'next';
import Link from 'next/link';
import SimpleCategory from '../../components/partners/SimpleCategory';
import { PackageTours } from '../../components/partners/PartnerStrip';
import { FIXED_PARTNERS, partnerDisclosure } from '../../lib/partnerCatalog';
import ps from '../../components/partners/Partners.module.css';
import { listPublicTrips, reviewsForRoots } from '../../lib/tripStore';
import { formatUsd } from '../../lib/tripPlan';
import { libraryCard, sortCards } from '../../lib/tripLibrary';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Packages and ready-made trips | FujinTrip',
  description: 'Guided tour packages and day-by-day trips other travelers planned and shared, free to reuse.',
  alternates: { canonical: '/packages' },
};

export default async function PackagesPage() {
  const trips = await listPublicTrips('', 60, 'top').catch(() => []);
  const reviews = await reviewsForRoots(trips.map((t) => t.id)).catch(() => new Map());
  const cards = sortCards(trips.map((t) => libraryCard(t, reviews.get(t.id) ?? [])), 'top').slice(0, 9);
  return (
    <SimpleCategory
      active="/packages"
      title="Packages and ready-made trips"
      intro="A guided tour with one operator, or a day-by-day plan another traveler finished. Open a plan and make it yours: your dates, your city, live prices."
      placeholder="Where would you like a ready-made trip?"
      example="7 days in Japan, first time"
    >
      <PackageTours all title="Guided tour packages" />
      {/* Expedia CJ click link (owner, Dec 24, 2026): flight + hotel packages.
          A fixed link: nothing prefilled, no price. */}
      <section className={ps.strip} aria-label="Flight and hotel packages">
        <h2>Flight + hotel packages</h2>
        <div className={ps.grid}>
          <a className={ps.card} href={FIXED_PARTNERS.expediacj.url} target="_blank" rel="sponsored noopener noreferrer" data-source="expediacj" data-partner-click="expediacj" title={partnerDisclosure('Expedia')}>
            <b>Search on Expedia ↗</b>
            <span>Build a flight + hotel package there: enter your cities and dates on Expedia.</span>
          </a>
        </div>
        <p className={ps.note}>{partnerDisclosure('Expedia')} No price is shown here: you see it on Expedia.</p>
      </section>
      {cards.length > 0 && (
        <section className={ps.strip} aria-label="Ready-made plans">
          <h2>Ready-made plans from travelers</h2>
          <p>Shared anonymously when finished. Opening one is instant and free.</p>
          <div className={ps.grid}>
            {cards.map((c) => (
              <Link key={c.id} className={ps.card} href={c.path}>
                <b>{c.title}</b>
                <span>{[`${c.days} days`, c.cities.slice(0, 3).join(' · '), c.reviewCount ? `★ ${c.avgOverall} (${c.reviewCount})` : 'not reviewed yet'].join(' · ')}</span>
                {c.bestValueUsd ? <span>{`${formatUsd(c.bestValueUsd)} as planned, estimate`}</span> : null}
                <em>See the plan →</em>
              </Link>
            ))}
          </div>
          <p className={ps.note}>
            <Link href="/trips">All trips in the library →</Link>
          </p>
        </section>
      )}
    </SimpleCategory>
  );
}
