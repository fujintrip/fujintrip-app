// Food (Dec 20, 2026): eat like a local. Fujin suggests local dishes and
// places for each day of a plan. Food-tour partners that are still
// pending (Eatwith, TheFork, Walks/Devour) show nothing; Viator's food
// tour search carries its partner id.
import type { Metadata } from 'next';
import SimpleCategory from '../../components/partners/SimpleCategory';
import ps from '../../components/partners/Partners.module.css';
import { affiliatesFromEnv } from '../../lib/affiliateEnv';
import { commissionDisclosure, viatorSearchUrl } from '../../lib/bookLinks';

export const metadata: Metadata = {
  title: 'Fujin — Food: eat like a local on your trip',
  description: 'Local dishes, food markets and restaurants for each day of your trip, planned with Fujin AI.',
  alternates: { canonical: '/food' },
};

export default function FoodPage() {
  const config = affiliatesFromEnv();
  return (
    <SimpleCategory
      scene="paris"
      active="/food"
      title="Food"
      intro="Fujin plans where to eat with the rest of your days: the dishes a city is known for, markets and restaurants near what you are seeing. Restaurant prices are estimates."
      placeholder="Where do you want to eat well?"
      example="3 days in Lisbon for food lovers"
    >
      <section className={ps.strip} aria-label="Food tours">
        <h2>Food tours</h2>
        <div className={ps.grid}>
          <a className={ps.card} href={viatorSearchUrl('food tour')} target="_blank" rel="sponsored noopener noreferrer" data-source="viator" title={commissionDisclosure('viator', config)}>
            <b>Viator</b>
            <span>Food tours and cooking classes. Add your city in the search there.</span>
            <em>Search food tours on Viator ↗</em>
          </a>
        </div>
        <p className={ps.note}>{commissionDisclosure('viator', config)}</p>
      </section>
    </SimpleCategory>
  );
}
