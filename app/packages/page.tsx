// Packages (Dec 20, 2026; partner packages first Dec 25): complete
// packages from partners (lib/partnerPackages), and the best-rated plans
// travellers shared in the trip library (opening one costs no AI).
import type { Metadata } from 'next';
import Link from 'next/link';
import SimpleCategory from '../../components/partners/SimpleCategory';
import PartnerPackages from '../../components/home/PartnerPackages';
import ProviderShelf from '../../components/partners/ProviderShelf';
import { shelvesFor } from '../../lib/providerShelves';
import { affiliatesFromEnv } from '../../lib/affiliateEnv';
import ps from '../../components/partners/Partners.module.css';
import { listPublicTrips, reviewsForRoots } from '../../lib/tripStore';
import { formatUsd } from '../../lib/tripPlan';
import { libraryCard, sortCards } from '../../lib/tripLibrary';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Fujin — Packages and saved trip plans',
  description: 'Complete packages from our partners, and day-by-day trips other travelers planned and shared, free to reuse with no AI needed.',
  alternates: { canonical: '/packages' },
};

export default async function PackagesPage() {
  const trips = await listPublicTrips('', 60, 'top').catch(() => []);
  const reviews = await reviewsForRoots(trips.map((t) => t.id)).catch(() => new Map());
  const cards = sortCards(trips.map((t) => libraryCard(t, reviews.get(t.id) ?? [])), 'top').slice(0, 9);
  return (
    <SimpleCategory
      field="packages"
      active="/packages"
      title="Packages and saved trip plans"
      intro="A complete package from a partner, or a day-by-day plan another traveler finished. Saved plans open instantly with no AI needed."
      placeholder="Where would you like a ready-made trip?"
      example="7 days in Japan, first time"
    >
      {/* Partner packages first (owner, Dec 25 2026), saved plans below. */}
      <PartnerPackages id="packages-partner" />
      {cards.length > 0 && (
        <section className={ps.strip} aria-label="Ready-made plans">
          <h2>Ready-made plans from travelers</h2>
          <p>Shared by the travellers who made them, with personal details hidden. No AI needed — opening a saved plan is instant and free.</p>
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
      {shelvesFor('packages', affiliatesFromEnv()).map((sh) => (
        <ProviderShelf key={sh.id} shelf={sh} />
      ))}
    </SimpleCategory>
  );
}
