// Trains (Dec 20, 2026). Fujin always offers the real train between two
// cities in a plan's getting-around step, with the railway's own site.
// Omio appears only while its tracked Impact link is configured; Rail
// Europe is pending and shows nothing.
import type { Metadata } from 'next';
import SimpleCategory from '../../components/partners/SimpleCategory';
import ps from '../../components/partners/Partners.module.css';
import { affiliatesFromEnv } from '../../lib/affiliateEnv';
import { commissionDisclosure, linkCarriesTracking } from '../../lib/bookLinks';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Fujin — Trains: plan rail between cities',
  description: 'Plan train trips between cities with Fujin AI: the real train for each leg, its journey time, and where to book it.',
  alternates: { canonical: '/trains' },
};

export default function TrainsPage() {
  const config = affiliatesFromEnv();
  const omio = linkCarriesTracking('omio', config) ? (config.slots?.OMIO_AFFILIATE_LINK ?? '').trim() : '';
  return (
    <SimpleCategory
      field="trains"
      active="/trains"
      title="Trains"
      intro="Tell Fujin where you go and it plans the trains between your cities: the real line, about how long it takes, and the railway's own site to book it. Train fares are estimates until you see them on the booking site."
      placeholder="Where are you going by train?"
      example="Rome to Florence and Venice by train, 6 days in May"
    >
      {omio && (
        <section className={ps.strip} aria-label="Search trains">
          <h2>Search trains and buses</h2>
          <div className={ps.grid}>
            <a className={ps.card} href={omio} target="_blank" rel="sponsored noopener noreferrer" data-source="omio" title={commissionDisclosure('omio', config)}>
              <b>Omio</b>
              <span>Trains, buses and ferries across Europe</span>
              <em>Search on Omio ↗</em>
            </a>
          </div>
          <p className={ps.note}>{commissionDisclosure('omio', config)}</p>
        </section>
      )}
    </SimpleCategory>
  );
}
