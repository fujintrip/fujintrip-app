// Food (Dec 20, 2026): eat like a local. Fujin suggests local dishes and
// places for each day of a plan. Dec 26, 2026: approved food-tour
// partners (GetYourGuide, Klook, Tiqets, Viator) from lib/providerShelves.
// Pending ones (Eatwith, TheFork, Walks/Devour) show nothing.
import type { Metadata } from 'next';
import SimpleCategory from '../../components/partners/SimpleCategory';
import ProviderShelf from '../../components/partners/ProviderShelf';
import { affiliatesFromEnv } from '../../lib/affiliateEnv';
import { shelvesFor } from '../../lib/providerShelves';
import { googlePlacesConfigured } from '../../lib/googlePlaces';
import FoodRatings from '../../components/food/FoodRatings';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Fujin — Food: eat like a local on your trip',
  description: 'Local dishes, food markets and restaurants for each day of your trip, planned with Fujin AI.',
  alternates: { canonical: '/food' },
};

export default function FoodPage() {
  const config = affiliatesFromEnv();
  return (
    <SimpleCategory
      field="food"
      active="/food"
      title="Food"
      intro="Fujin plans where to eat with the rest of your days: the dishes a city is known for, markets and restaurants near what you are seeing. Restaurant prices are estimates."
      placeholder="Where do you want to eat well?"
      example="3 days in Lisbon for food lovers"
    >
      {/* Live Google ratings only where the server has a Places key; hidden otherwise. */}
      {googlePlacesConfigured() && <FoodRatings />}
      {shelvesFor('food', config).map((sh) => (
        <ProviderShelf key={sh.id} shelf={sh} />
      ))}
    </SimpleCategory>
  );
}
