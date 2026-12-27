// Trains (Dec 20, 2026). Fujin always offers the real train between two
// cities in a plan's getting-around step, with the railway's own site.
// Dec 26, 2026: approved ground providers (Omio, Trip.com trains, the
// Haramain railway) from lib/providerShelves; Rail Europe and 12Go are
// pending and show nothing.
import type { Metadata } from 'next';
import SimpleCategory from '../../components/partners/SimpleCategory';
import ProviderShelf from '../../components/partners/ProviderShelf';
import { affiliatesFromEnv } from '../../lib/affiliateEnv';
import { shelvesFor } from '../../lib/providerShelves';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Fujin — Trains: plan rail between cities',
  description: 'Plan train trips between cities with Fujin AI: the real train for each leg, its journey time, and where to book it.',
  alternates: { canonical: '/trains' },
};

export default function TrainsPage() {
  const config = affiliatesFromEnv();
  return (
    <SimpleCategory
      field="trains"
      active="/trains"
      title="Trains"
      intro="Tell Fujin where you go and it plans the trains between your cities: the real line, about how long it takes, and the railway's own site to book it. Train fares are estimates until you see them on the booking site."
      placeholder="Where are you going by train?"
      example="Rome to Florence and Venice by train, 6 days in May"
    >
      {shelvesFor('trains', config).map((sh) => (
        <ProviderShelf key={sh.id} shelf={sh} />
      ))}
    </SimpleCategory>
  );
}
