// Trains (Dec 20, 2026). Fujin always offers the real train between two
// cities in a plan's getting-around step, with the railway's own site.
// Dec 26, 2026: approved ground providers (Omio, Trip.com trains, the
// Haramain railway) from lib/providerShelves; Rail Europe and 12Go are
// pending and show nothing.
// P1, Jan 2 2027: a real From/To/Date/Travelers form (components/partners/TrainsForm).
import type { Metadata } from 'next';
import SimpleCategory from '../../components/partners/SimpleCategory';
import ProviderShelf from '../../components/partners/ProviderShelf';
import { affiliatesFromEnv } from '../../lib/affiliateEnv';
import { shelvesFor } from '../../lib/providerShelves';
import TrainsForm from '../../components/partners/TrainsForm';
import { OMIO_LINK } from '../../lib/partnerCatalog';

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
      intro="Enter two cities and Fujin names the real train line between them and where to book it. Fares change by date, so you see them on the booking site."
      placeholder="Where are you going by train?"
      example="Rome to Florence and Venice by train, 6 days in May"
      form={<TrainsForm omioHref={OMIO_LINK} />}
    >
      {shelvesFor('trains', config).map((sh) => (
        <ProviderShelf key={sh.id} shelf={sh} />
      ))}
    </SimpleCategory>
  );
}
