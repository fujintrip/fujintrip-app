// The travel home page (Dec 21, 2026; Expedia-style layout, our own photos
// and words): white header, a photo hero with the white search card (icon
// tabs, boxed fields, blue Search), two promo banners, trending
// destinations, package deals, flight price drops, ways to save, guided
// tours, the AI Planner banner, the footer.
//
// Honesty rules kept here: no price is shown that the site did not
// compute or source. Destination cards show no price. Price drops are the
// dated, sourced Skyscanner figures. Package prices are the planner's
// estimates and say so. Partner cards say exactly "Search on <brand>". Ad
// slots render nothing until AdSense IDs are set.
import Link from 'next/link';
import { Sparkles, TrendingDown } from 'lucide-react';
import SiteTop from '../site/SiteTop';
import SiteFooter from '../site/SiteFooter';
import AdSlot from '../AdSlot';
import HeroSearch from './HeroSearch';
import Rail from './Rail';
import { PartnerStrip, PackageTours } from '../partners/PartnerStrip';
import type { ReadyTrip } from '../planner/Discover';
import { photoCredit } from '../../lib/photoCredit';
import { CITY_PHOTOS } from '../../lib/data';
import { PRICE_DROPS, priceDropsSourceLabel } from '../../lib/priceDrops';
import { formatUsd } from '../../lib/tripPlan';
import type { LibraryCard } from '../../lib/tripLibrary';
import s from './Home.module.css';

// From the verified photo pool (lib/data.ts GLOBAL_DESTINATIONS / the
// /search hero), at a hero size.
const HERO_PHOTO = 'https://images.unsplash.com/photo-1514282401047-d79a71a590e8?auto=format&fit=crop&w=1800&q=60';
const PROMO_AI_PHOTO = 'https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?auto=format&fit=crop&w=1200&q=70';
const PROMO_PACKAGES_PHOTO = 'https://images.unsplash.com/photo-1502602898657-3e91760cbb34?auto=format&fit=crop&w=1200&q=70';

const DESTINATIONS: { city: string; country: string }[] = [
  { city: 'Rome', country: 'Italy' },
  { city: 'Tokyo', country: 'Japan' },
  { city: 'Barcelona', country: 'Spain' },
  { city: 'Istanbul', country: 'Türkiye' },
  { city: 'Lisbon', country: 'Portugal' },
  { city: 'Bangkok', country: 'Thailand' },
  { city: 'New York', country: 'USA' },
  { city: 'Marrakech', country: 'Morocco' },
  { city: 'Prague', country: 'Czechia' },
  { city: 'London', country: 'United Kingdom' },
  { city: 'Vienna', country: 'Austria' },
  { city: 'Mexico City', country: 'Mexico' },
];

function Photo({ src, alt, ratio = 'wide' }: { src: string | null | undefined; alt: string; ratio?: 'wide' | 'square' }) {
  const credit = src ? photoCredit(src) : null;
  return (
    <div className={`${s.photo} ${ratio === 'square' ? s.photoSquare : ''}`}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" />
      ) : (
        <span className={s.initial}>{alt.charAt(0)}</span>
      )}
      {credit && <small className={s.credit}>{credit.label}</small>}
    </div>
  );
}

export default function Home({ packages, shared }: { packages: ReadyTrip[]; shared: LibraryCard[] }) {
  return (
    <div className={s.page}>
      <SiteTop active="/" />
      <main>
        <section className={s.hero} aria-label="Search">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className={s.heroPhoto} src={HERO_PHOTO} alt="" fetchPriority="high" />
          <div className={s.heroShade} aria-hidden="true" />
          <div className={s.wrap}>
            <h1>Where to next?</h1>
            <p className={s.heroLead}>Flights, stays, cars, cruises and things to do, or a whole trip planned by Fujin AI.</p>
            <HeroSearch />
            <form action="/planner" method="get" className={s.aiStrip} role="search" aria-label="Plan with Fujin AI">
              <span className={s.aiBadge}>
                <Sparkles size={13} aria-hidden /> Fujin AI
              </span>
              <input name="q" type="search" required maxLength={300} placeholder="Describe your trip: “10 days in Japan in April, two adults, mid budget”" aria-label="Describe your trip to Fujin AI" />
              <button type="submit" className={s.aiGo}>
                Plan my trip
              </button>
            </form>
          </div>
          <small className={s.heroCredit}>Photo: Unsplash</small>
        </section>

        <div className={s.wrap}>
          <section className={s.promos} aria-label="Ways to plan">
            <Link href="/planner" className={s.promo}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={PROMO_AI_PHOTO} alt="" loading="lazy" />
              <span className={s.promoText}>
                <b>Let Fujin AI plan the whole trip</b>
                <span>Every day, with Cheapest, Best value and Premium options and live prices where we have them.</span>
                <em>Open the AI Planner</em>
              </span>
            </Link>
            <Link href="/packages" className={s.promo}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={PROMO_PACKAGES_PHOTO} alt="" loading="lazy" />
              <span className={s.promoText}>
                <b>Packages and ready-made trips</b>
                <span>Guided tours and day-by-day plans other travelers finished. Make one yours.</span>
                <em>See packages</em>
              </span>
            </Link>
          </section>

          <section className={s.section} aria-labelledby="dest-h">
            <div className={s.sectionHead}>
              <h2 id="dest-h">Explore stays in trending destinations</h2>
              <Link href="/routes">All routes</Link>
            </div>
            <Rail label="Trending destinations">
              {DESTINATIONS.filter((d) => CITY_PHOTOS[d.city]).map((d) => (
                <Link key={d.city} role="listitem" href={`/search?tab=hotels&dest=${encodeURIComponent(d.city)}`} className={s.destCard}>
                  <Photo src={CITY_PHOTOS[d.city]} alt={`${d.city}, ${d.country}`} ratio="square" />
                  <b>{d.city}</b>
                  <span className={s.muted}>{d.country}</span>
                </Link>
              ))}
            </Rail>
          </section>

          <AdSlot slot={process.env.NEXT_PUBLIC_ADSENSE_SLOT_HOME_MID ?? ''} envName="NEXT_PUBLIC_ADSENSE_SLOT_HOME_MID" />

          <section className={s.section} aria-labelledby="ready-h">
            <div className={s.sectionHead}>
              <h2 id="ready-h">Ready plans: package deals</h2>
              <Link href="/packages">All packages</Link>
            </div>
            <p className={s.lead}>Flights, stays and things to do together. Fujin re-plans any of them for your dates and your people.</p>
            <div className={s.dealGrid}>
              {packages.slice(0, 8).map((t) => (
                <Link key={t.id} href={`/planner?q=${encodeURIComponent(`Make this trip mine: ${t.title}${t.stops.length > 1 ? `, ${t.stops.join(' → ')}` : ''}, ${t.nights} nights`)}`} className={s.dealCard}>
                  <Photo src={t.photo} alt={t.title} />
                  <span className={s.dealBody}>
                    <b>{t.title}</b>
                    {t.stops.length > 1 && <span className={s.muted}>{t.stops.join(' → ')}</span>}
                    <span className={s.muted}>{`${t.nights} nights · ${t.experiences} experiences`}</span>
                    <span className={s.priceRow}>
                      <span className={s.price}>{`~${formatUsd(t.perPerson)}`}</span>
                      <span className={s.muted}>per person</span>
                    </span>
                    <small className={s.muted}>Best value estimate, flights included, not a quote</small>
                  </span>
                </Link>
              ))}
            </div>
          </section>

          <section className={s.section} aria-labelledby="deals-h">
            <div className={s.sectionHead}>
              <h2 id="deals-h">Deals worth a look: flight price drops</h2>
            </div>
            <div className={s.dropGrid}>
              {PRICE_DROPS.map((d) => (
                <Link key={d.city} href={`/search?tab=flights&to=${encodeURIComponent(d.city)}`} className={s.drop}>
                  <span className={s.dropTag}>
                    <TrendingDown size={14} aria-hidden /> Price drop
                  </span>
                  <b>{`${d.city}, ${d.country}`}</b>
                  <span>
                    <span className={s.dropPct}>{`${d.flightsPct}%`}</span> flights
                    {d.hotelsPct !== null ? ` · ${d.hotelsPct}% hotels` : ''}
                  </span>
                  <em>Search flights</em>
                </Link>
              ))}
            </div>
            <p className={s.note}>{`${priceDropsSourceLabel()} Year-over-year falls, not today's prices: search to see current fares.`}</p>
          </section>

          <div className={s.strip}>
            <PartnerStrip title="Ways to save on the trip" intro="City passes, transfers booked ahead and a travel eSIM usually cost less than paying on the spot." ids={['gocity', 'kiwitaxi', 'yesim', 'radicalstorage']} />
          </div>

          {shared.length > 0 && (
            <section className={s.section} aria-labelledby="shared-h">
              <div className={s.sectionHead}>
                <h2 id="shared-h">Shared by travelers who took them</h2>
                <Link href="/trips">Trip library</Link>
              </div>
              <div className={`${s.dropGrid} ${s.dropGrid4}`}>
                {shared.map((c) => (
                  <Link key={c.id} className={s.drop} href={c.path}>
                    <b>{c.title}</b>
                    <span>{[`${c.days} days`, c.cities.slice(0, 3).join(' · ')].join(' · ')}</span>
                    <span>{c.reviewCount ? `★ ${c.avgOverall} (${c.reviewCount} review${c.reviewCount === 1 ? '' : 's'})` : 'Not reviewed yet'}</span>
                    {c.bestValueUsd ? <span>{`${formatUsd(c.bestValueUsd)} as planned, estimate`}</span> : null}
                    <em>See the plan</em>
                  </Link>
                ))}
              </div>
            </section>
          )}

          <div className={s.strip}>
            <PackageTours all title="Guided tour packages" />
          </div>

          <section className={s.aiBand} aria-labelledby="ai-h">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/fujin-wind-god.jpg" alt="Fujin, the wind god, by Ogata Kōrin (c.1700, public domain)" loading="lazy" />
            <div>
              <h2 id="ai-h">Your whole trip, planned with Fujin AI</h2>
              <p>Tell it where, when and who. Get flights, stays, getting around and every day, with live prices where we have them and a PDF to take with you.</p>
            </div>
            <Link href="/planner" className={s.aiButtonLg}>
              <Sparkles size={16} aria-hidden /> Open the AI Planner
            </Link>
          </section>

          <AdSlot slot={process.env.NEXT_PUBLIC_ADSENSE_SLOT_HOME_FOOTER ?? ''} envName="NEXT_PUBLIC_ADSENSE_SLOT_HOME_FOOTER" />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
