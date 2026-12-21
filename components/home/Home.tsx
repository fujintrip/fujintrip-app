// The travel home page (Dec 21, 2026): a category nav with the AI Planner
// button, a tabbed search, destinations, deals, ready plans and ad slots.
//
// Honesty rules kept here: no price is shown that the site did not
// compute or source. Destination cards show no price. Deals are the dated,
// sourced Skyscanner price drops and partner links labelled exactly
// "Search on <brand>". Ready-plan prices are the planner's estimates and
// say so. Ad slots render nothing until AdSense IDs are set.
import Link from 'next/link';
import { AccountButton } from '../AccountGate';
import AdSlot from '../AdSlot';
import HeroSearch from './HeroSearch';
import { PartnerStrip, PackageTours } from '../partners/PartnerStrip';
import type { ReadyTrip } from '../planner/Discover';
import { photoCredit } from '../../lib/photoCredit';
import { BOOK_MENU } from '../../lib/siteMenu';
import { CITY_PHOTOS } from '../../lib/data';
import { PRICE_DROPS, priceDropsSourceLabel } from '../../lib/priceDrops';
import { formatUsd } from '../../lib/tripPlan';
import type { LibraryCard } from '../../lib/tripLibrary';
import s from './Home.module.css';

const DESTINATIONS: { city: string; country: string; line: string }[] = [
  { city: 'Rome', country: 'Italy', line: 'Ancient sites, piazzas, long lunches' },
  { city: 'Tokyo', country: 'Japan', line: 'Neighbourhoods, food halls, day trips' },
  { city: 'Barcelona', country: 'Spain', line: 'Gaudí, beaches, late dinners' },
  { city: 'Istanbul', country: 'Türkiye', line: 'Two continents, bazaars, the Bosphorus' },
  { city: 'Lisbon', country: 'Portugal', line: 'Hills, trams, the Atlantic coast' },
  { city: 'Bangkok', country: 'Thailand', line: 'Temples, street food, river boats' },
  { city: 'New York', country: 'USA', line: 'Museums, parks, every cuisine' },
  { city: 'Marrakech', country: 'Morocco', line: 'Souks, riads, desert trips' },
];

function Photo({ src, alt }: { src: string | null | undefined; alt: string }) {
  const credit = src ? photoCredit(src) : null;
  return (
    <div className={s.photo}>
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

function Header() {
  return (
    <>
    <header className={s.header}>
      <div className={s.headerRow}>
        <Link href="/" className={s.logo} aria-label="FujinTrip home">
          <span className={s.logoMark}>風</span>
          <span>
            Fujin<b>Trip</b>
          </span>
        </Link>
        <nav className={s.nav} aria-label="Book by category">
          {BOOK_MENU.map((m) => (
            <Link key={m.href} href={m.href}>
              {m.label}
            </Link>
          ))}
        </nav>
        <div className={s.headerEnd}>
          <Link href="/trips?tab=mine" className={s.myTrips}>
            My trips
          </Link>
          <AccountButton />
          <Link href="/planner" className={s.aiButton} data-cta="ai-planner">
            <span aria-hidden="true">✦</span> AI Planner
          </Link>
        </div>
      </div>
    </header>
      {/* Phone: the categories as their own row under the header, scrolling sideways. */}
      <nav className={s.navRow} aria-label="Book by category, phone">
        {BOOK_MENU.map((m) => (
          <Link key={m.href} href={m.href}>
            {m.label}
          </Link>
        ))}
      </nav>
    </>
  );
}

export default function Home({ packages, shared }: { packages: ReadyTrip[]; shared: LibraryCard[] }) {
  return (
    <div className={s.page}>
      <Header />
      <main>
        <section className={s.hero} aria-label="Search">
          <div className={s.wrap}>
            <h1>Where to next?</h1>
            <p className={s.heroLead}>Search flights, stays, cars, cruises and things to do, or let Fujin AI plan the whole trip.</p>
            <HeroSearch />
            <form action="/planner" method="get" className={s.aiStrip} role="search" aria-label="Plan with Fujin AI">
              <span className={s.aiBadge}>✦ Fujin AI</span>
              <input name="q" type="search" required maxLength={300} placeholder="Describe your trip: “10 days in Japan in April, two adults, mid budget”" aria-label="Describe your trip to Fujin AI" />
              <button type="submit" className={s.aiGo}>
                Plan my trip
              </button>
            </form>
          </div>
        </section>

        <div className={s.wrap}>
          <section className={s.section} aria-labelledby="dest-h">
            <div className={s.sectionHead}>
              <h2 id="dest-h">Popular destinations</h2>
              <Link href="/routes">All routes →</Link>
            </div>
            <div className={s.rail} data-scroll>
              {DESTINATIONS.map((d) => (
                <article key={d.city} className={s.card}>
                  <Link href={`/search?tab=hotels&dest=${encodeURIComponent(d.city)}`} className={s.cardLink}>
                    <Photo src={CITY_PHOTOS[d.city]} alt={`${d.city}, ${d.country}`} />
                    <div className={s.cardBody}>
                      <b>{d.city}</b>
                      <span className={s.muted}>{d.country}</span>
                      <span>{d.line}</span>
                    </div>
                  </Link>
                  <Link href={`/planner?q=${encodeURIComponent(`Plan a trip to ${d.city}, ${d.country}`)}`} className={s.cardAi}>
                    Plan {d.city} with AI →
                  </Link>
                </article>
              ))}
            </div>
          </section>

          <AdSlot slot={process.env.NEXT_PUBLIC_ADSENSE_SLOT_HOME_MID ?? ''} envName="NEXT_PUBLIC_ADSENSE_SLOT_HOME_MID" />

          <section className={s.section} aria-labelledby="deals-h">
            <div className={s.sectionHead}>
              <h2 id="deals-h">Deals worth a look</h2>
            </div>
            <div className={s.dealGrid}>
              {PRICE_DROPS.map((d) => (
                <Link key={d.city} href={`/search?tab=flights&to=${encodeURIComponent(d.city)}`} className={s.deal}>
                  <span className={s.dealTag}>Price drop</span>
                  <b>{`${d.city}, ${d.country}`}</b>
                  <span>
                    {`Flights ${d.flightsPct}%`}
                    {d.hotelsPct !== null ? ` · hotels ${d.hotelsPct}%` : ''}
                  </span>
                  <em>Search flights →</em>
                </Link>
              ))}
            </div>
            <p className={s.note}>{`${priceDropsSourceLabel()} Year-over-year falls, not today's prices: search to see current fares.`}</p>
          </section>

          <PartnerStrip title="Ways to save on the trip" intro="City passes, transfers booked ahead and a travel eSIM usually cost less than paying on the spot." ids={['gocity', 'kiwitaxi', 'yesim', 'radicalstorage']} />

          <section className={s.section} aria-labelledby="ready-h">
            <div className={s.sectionHead}>
              <h2 id="ready-h">Ready plans</h2>
              <Link href="/packages">All packages →</Link>
            </div>
            <p className={s.lead}>Start from a whole trip and make it yours. Fujin re-plans it for your dates and your people.</p>
            <div className={s.rail} data-scroll>
              {packages.map((t) => (
                <article key={t.id} className={s.card}>
                  <Link href={`/planner?q=${encodeURIComponent(`Make this trip mine: ${t.title}${t.stops.length > 1 ? `, ${t.stops.join(' → ')}` : ''}, ${t.nights} nights`)}`} className={s.cardLink}>
                    <Photo src={t.photo} alt={t.title} />
                    <div className={s.cardBody}>
                      <b>{t.title}</b>
                      {t.stops.length > 1 && <span className={s.muted}>{t.stops.join(' → ')}</span>}
                      <span className={s.muted}>{`${t.nights} nights · ${t.experiences} experiences`}</span>
                      <span>
                        <b className={s.price}>{`~${formatUsd(t.perPerson)}`}</b> per person
                      </span>
                      <small className={s.muted}>Best value estimate, flights included, not a quote</small>
                    </div>
                  </Link>
                </article>
              ))}
            </div>
            {shared.length > 0 && (
              <>
                <h3 className={s.subHead}>Shared by travelers who took them</h3>
                <div className={s.dealGrid}>
                  {shared.map((c) => (
                    <Link key={c.id} className={s.deal} href={c.path}>
                      <b>{c.title}</b>
                      <span>{[`${c.days} days`, c.cities.slice(0, 3).join(' · ')].join(' · ')}</span>
                      <span>{c.reviewCount ? `★ ${c.avgOverall} (${c.reviewCount} review${c.reviewCount === 1 ? '' : 's'})` : 'Not reviewed yet'}</span>
                      {c.bestValueUsd ? <span>{`${formatUsd(c.bestValueUsd)} as planned, estimate`}</span> : null}
                      <em>See the plan →</em>
                    </Link>
                  ))}
                </div>
              </>
            )}
          </section>

          <PackageTours all title="Guided tour packages" />

          <section className={s.aiBand} aria-labelledby="ai-h">
            <div>
              <h2 id="ai-h">Let Fujin AI plan the whole trip</h2>
              <p>Flights, stays, getting around and every day, with Cheapest, Best value and Premium options, live prices where we have them, and a PDF to take with you.</p>
            </div>
            <Link href="/planner" className={s.aiButtonLg}>
              ✦ Open the AI Planner
            </Link>
          </section>

          <AdSlot slot={process.env.NEXT_PUBLIC_ADSENSE_SLOT_HOME_FOOTER ?? ''} envName="NEXT_PUBLIC_ADSENSE_SLOT_HOME_FOOTER" />
        </div>
      </main>
      <footer className={s.footer}>
        <div className={s.wrap}>
          <nav aria-label="About FujinTrip">
            <Link href="/about">About</Link>
            <Link href="/faq">FAQ</Link>
            <Link href="/contact">Contact</Link>
            <Link href="/privacy">Privacy</Link>
            <Link href="/routes">Routes</Link>
            <Link href="/community">Community</Link>
            <Link href="/search">Classic search</Link>
          </nav>
          <p>You book and pay on each partner&apos;s site. FujinTrip may earn a commission on partner links; it costs you nothing extra.</p>
        </div>
      </footer>
    </div>
  );
}
