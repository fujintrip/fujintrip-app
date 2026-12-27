// The travel home page, in the owner's order (Dec 26, 2026):
//  1 Search engine   2 AI Planner   3 Recent activity   4 Still looking for…
//  5 Ad   6 Deals   7 Hot hotel deals   8 Ad   9 Recent AI travel plans
//  10 Explore the world with Fujin   11 People's experience
//
// Every section renders only with real content: with nothing to show it is
// absent, title included (3 and 4 read this device's history, 7 needs live
// production hotel rates, 9 and 11 need public plans and published reviews,
// 5 and 8 need AdSense IDs). Personal parts say where their data comes from
// and can be cleared or changed. No price is shown that the site did not
// compute or source; partner buttons keep their exact tracked links and open
// a new tab with the partner named small. No mascot on this page's hero:
// owner art lives in the guide bands at the bottom of the category pages.
import { Suspense } from 'react';
import { TrendingDown } from 'lucide-react';
import SiteTop from '../site/SiteTop';
import SiteFooter from '../site/SiteFooter';
import AdSlot from '../AdSlot';
import HeroSearch from './HeroSearch';
import PartnerPackages from './PartnerPackages';
import AiPlanner from './AiPlanner';
import RecentActivity from './RecentActivity';
import StillLooking from './StillLooking';
import HotelDeals from './HotelDeals';
import RecentPlans, { type HomePlan } from './RecentPlans';
import ExploreWorld from './ExploreWorld';
import PeopleExperience, { type HomeReview } from './PeopleExperience';
import ActivityTracker from './ActivityTracker';
import { PRICE_DROPS, priceDropsSourceLabel } from '../../lib/priceDrops';
import { loadHotelDeals } from '../../lib/hotelDeals';
import { liteApiConfigured, liteApiEnv } from '../../lib/liteapi';
import { affiliatesFromEnv } from '../../lib/affiliateEnv';
import HeroPhoto from './HeroPhoto';
import { pickHero } from '../../lib/heroImages';
import s from './Home.module.css';
import hs from './HomeSections.module.css';

async function LiveHotelDeals() {
  const deals = await loadHotelDeals(affiliatesFromEnv());
  return <HotelDeals deals={deals} />;
}

function HotelSkeleton() {
  // No title while loading (owner rule): grey cards only, then the real
  // section or nothing.
  return (
    <div className={hs.skelGrid} aria-hidden="true" data-testid="hotels-skeleton">
      <span />
      <span />
      <span />
    </div>
  );
}

export default function Home({ plans, reviews, country }: { plans: HomePlan[]; reviews: HomeReview[]; country: string | null }) {
  // A new hero photo on every load (the page is force-dynamic); the
  // no-repeat check against the tab's last photo runs in HeroPhoto.
  const hero = pickHero(null, Math.random());
  const hotelsLive = liteApiConfigured() && liteApiEnv() === 'production';
  return (
    <div className={s.page}>
      <SiteTop active="/" />
      <ActivityTracker />
      <main>
        {/* 1. Search engine */}
        <section className={s.hero} aria-label="Search">
          <HeroPhoto image={hero} />
          <div className={s.heroShade} aria-hidden="true" />
          <div className={s.wrap}>
            <h1>Where to next?</h1>
            <p className={s.heroLead}>Flights, stays, things to do, cars, cruises, trains, food and packages, or a whole trip planned by Fujin AI.</p>
            <HeroSearch />
          </div>
        </section>

        <div className={s.wrap}>
          {/* 2. AI Planner */}
          <AiPlanner />
          {/* 3. Recent activity (this device) */}
          <RecentActivity />
          {/* 4. Still looking for… (last search on this device) */}
          <StillLooking />
          {/* 5. Ad */}
          <AdSlot slot={process.env.NEXT_PUBLIC_ADSENSE_SLOT_HOME_MID ?? ''} envName="NEXT_PUBLIC_ADSENSE_SLOT_HOME_MID" />

          {/* 6. Deals: partner packages, then dated, sourced flight price drops */}
          <section className={hs.section} aria-labelledby="deals-h" data-testid="home-deals">
            <div className={hs.head}>
              <h2 id="deals-h">Deals</h2>
            </div>
            <div className={hs.dealsInner}>
              <PartnerPackages title="Complete packages from our partners" level={3} />
            </div>
            <div className={hs.subHead}>
              <h3 id="drops-h">Flight price drops</h3>
            </div>
            <div className={s.dropGrid}>
              {PRICE_DROPS.map((d) => (
                <a key={d.city} href={`/search?tab=flights&to=${encodeURIComponent(d.city)}`} className={s.drop}>
                  <span className={s.dropTag}>
                    <TrendingDown size={14} strokeWidth={1.75} aria-hidden /> Price drop
                  </span>
                  <b>{`${d.city}, ${d.country}`}</b>
                  <span>
                    <span className={s.dropPct}>{`${d.flightsPct}%`}</span> flights
                    {d.hotelsPct !== null ? ` · ${d.hotelsPct}% hotels` : ''}
                  </span>
                  <em>Search flights</em>
                </a>
              ))}
            </div>
            <p className={s.note}>{`${priceDropsSourceLabel()} Year-over-year falls, not today's prices: search to see current fares.`}</p>
          </section>

          {/* 7. Hot hotel deals (live production rates only) */}
          {hotelsLive && (
            <Suspense fallback={<HotelSkeleton />}>
              <LiveHotelDeals />
            </Suspense>
          )}

          {/* 8. Ad */}
          <AdSlot slot={process.env.NEXT_PUBLIC_ADSENSE_SLOT_HOME_FOOTER ?? ''} envName="NEXT_PUBLIC_ADSENSE_SLOT_HOME_FOOTER" />

          {/* 9. Recent AI travel plans (public plans; none → absent) */}
          <RecentPlans plans={plans} />

          {/* 10. Explore the world with Fujin */}
          <ExploreWorld detected={country} />

          {/* 11. People's experience (published traveller reviews only) */}
          <PeopleExperience reviews={reviews} />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
