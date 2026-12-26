import SiteTop from '../../components/site/SiteTop';
import SiteFooter from '../../components/site/SiteFooter';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Fujin — About',
  description: 'What Fujin is: a one-stop travel platform for flights, stays, cars, tours, cruises, buses and taxis, with an AI planner.',
};

export default function About() {
  return (
    <div>
      <SiteTop />
      <main className="wrap">
        <section>
          <h1>About Fujin</h1>
          <p className="sub">Named for Fujin, Japan&rsquo;s wind god — ride the wind, pay less.</p>
          <p>Fujin is a one-stop travel platform: flights, stays, car rental, attractions, cruises, buses and taxis in one place, with an AI assistant that gathers them into a full day-by-day travel plan.</p>
          <p>The idea is simple. A traveler should be able to plan a trip, book it, and follow the plan on the trip — without juggling seven websites and without hidden fees. Prices marked as planning estimates are estimates from our planner; live fares are labeled with their source and when they were checked.</p>
          <p>Our standard is quality plus affordable prices, even if that means less profit. No hidden margin on fares — the airline fare is passed through at cost, and our service fee is shown separately at checkout, so you always see fare plus fee before you pay.</p>
          <p>The Fujin mascot is our own brand art. The AI Planner&rsquo;s welcome screen shows Ogata K&#333;rin&rsquo;s Wind God, c.1700 (public domain). Photo credits are on each photo.</p>
          <p>
            Questions? See our <a href="/faq">FAQ</a> or <a href="/contact">contact us</a>.
          </p>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
