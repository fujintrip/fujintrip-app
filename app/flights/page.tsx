// Flights landing page: compare live fares from many sellers,
// then book on the seller's site (referral-first, Google Flights
// model). Server component — the search widget and live-fare strip
// inside CategoryLanding are client components.
import type { Metadata } from 'next';
import CategoryLanding from '../../components/CategoryLanding';
import { CATEGORY_LANDING } from '../../lib/categoryLanding';
import { shelvesFor } from '../../lib/providerShelves';
import { affiliatesFromEnv } from '../../lib/affiliateEnv';

// Provider links read env (Travelpayouts marker, slots) and the date (Omio promo window) per request.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: CATEGORY_LANDING.flights.metaTitle,
  description: CATEGORY_LANDING.flights.metaDescription,
};

export default function FlightsPage() {
  return <CategoryLanding tab="flights" shelves={shelvesFor('flights', affiliatesFromEnv())} />;
}
