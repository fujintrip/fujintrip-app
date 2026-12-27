// Buses landing page. The planner does not break out a bus leg
// yet, so the page shows full-trip planning estimates and says so
// — never a bus price invented from a trip total. Live bus
// comparison arrives as suppliers connect.
import type { Metadata } from 'next';
import CategoryLanding from '../../components/CategoryLanding';
import { CATEGORY_LANDING } from '../../lib/categoryLanding';
import { shelvesFor } from '../../lib/providerShelves';
import { affiliatesFromEnv } from '../../lib/affiliateEnv';

// Provider links read env (Travelpayouts marker, slots) and the date (Omio promo window) per request.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: CATEGORY_LANDING.buses.metaTitle,
  description: CATEGORY_LANDING.buses.metaDescription,
};

export default function BusesPage() {
  return <CategoryLanding tab="buses" shelves={shelvesFor('buses', affiliatesFromEnv())} />;
}
