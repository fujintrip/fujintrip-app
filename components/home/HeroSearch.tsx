'use client';
// The home page's tabbed search (Dec 21, 2026). Flights, Stays, Cars,
// Cruises and Activities use the site's tested search form and go to the
// /search deep link, which runs the search (live fares where a supplier is
// connected). Packages has no search engine of its own: it opens the AI
// planner with the request filled in (nothing is sent, no AI spent until
// the traveler taps send) or the packages page.
import { useState } from 'react';
import { BedDouble, Car, Luggage, Plane, Ship, Ticket, TrainFront, UtensilsCrossed, type LucideIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import SearchWidget from '../SearchWidget';
import { searchHomeHref } from '../../lib/landingNav';
import { searchQueryToParams, type SearchQuery } from '../../lib/searchPlaces';
import { HOME_TABS, type HomeTabId } from '../../lib/homeTabs';
import s from './Home.module.css';

type HeroTab = { id: string; label: string; widget: HomeTabId | null; icon: LucideIcon; page?: { href: string; title: string; text: string; cta: string } };
// Owner order, Dec 26 2026: Flights, Stays, Activities, Cars, Cruises,
// Trains, Food, Packages. Trains and Food have no search engine of their
// own here: the tab says so and opens their page, where the partner links are.
// The search tabs take their names from HOME_TABS, the one tab set
// /search uses too (review #14, Dec 27 2026), so the two pages can't
// drift apart again.
const searchLabel = (id: HomeTabId) => HOME_TABS.find((t) => t.id === id)!.label;
export const HERO_TABS: HeroTab[] = [
  { id: 'flights', label: searchLabel('flights'), widget: 'flights', icon: Plane },
  { id: 'stays', label: searchLabel('hotels'), widget: 'hotels', icon: BedDouble },
  { id: 'activities', label: searchLabel('tours'), widget: 'tours', icon: Ticket },
  { id: 'cars', label: searchLabel('cars'), widget: 'cars', icon: Car },
  { id: 'cruises', label: searchLabel('cruises'), widget: 'cruises', icon: Ship },
  {
    id: 'trains',
    label: 'Trains',
    widget: null,
    icon: TrainFront,
    page: { href: '/trains', title: 'Trains', text: 'Compare rail and bus tickets on our partners’ sites, with tips for passes and seat reservations.', cta: 'Open trains' },
  },
  {
    id: 'food',
    label: 'Food',
    widget: null,
    icon: UtensilsCrossed,
    page: { href: '/food', title: 'Food', text: 'Food tours, cooking classes and where locals eat, from our partners and Fujin’s city guides.', cta: 'Open food' },
  },
  { id: 'packages', label: 'Packages', widget: null, icon: Luggage },
];

export default function HeroSearch() {
  const router = useRouter();
  const [tab, setTab] = useState(HERO_TABS[0]);
  const [where, setWhere] = useState('');
  const [nights, setNights] = useState('7');
  const onSubmit = (q: SearchQuery) => router.push(searchHomeHref(searchQueryToParams(q)));
  const packageAsk = () => {
    const place = where.trim();
    const n = Math.max(1, Math.min(30, Number(nights) || 7));
    router.push(`/planner?q=${encodeURIComponent(`A ${n}-night trip to ${place || 'somewhere warm'} with flights and hotel`)}`);
  };
  return (
    <div className={s.searchCard}>
      <div className={s.tabs} role="tablist" aria-label="What are you looking for?">
        {HERO_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`hero-tab-${t.id}`}
            aria-selected={t.id === tab.id}
            aria-controls="hero-panel"
            className={s.tab}
            onClick={() => setTab(t)}
          >
            <t.icon size={20} aria-hidden />
            <span>{t.label}</span>
          </button>
        ))}
      </div>
      <div className={s.panel} id="hero-panel" role="tabpanel" aria-labelledby={`hero-tab-${tab.id}`}>
        {tab.widget ? (
          <SearchWidget key={tab.widget} tab={tab.widget} onTabChange={() => {}} initialSearch={null} prefill={null} onSubmit={onSubmit} />
        ) : tab.page ? (
          <div className={s.pageTab}>
            <p>{tab.page.text}</p>
            <a className={s.go} href={tab.page.href}>
              {tab.page.cta}
            </a>
          </div>
        ) : (
          <form
            className={s.packageForm}
            onSubmit={(e) => {
              e.preventDefault();
              packageAsk();
            }}
          >
            <label>
              <span>Where to?</span>
              <input value={where} onChange={(e) => setWhere(e.target.value)} placeholder="City, country or region" maxLength={80} />
            </label>
            <label className={s.short}>
              <span>Nights</span>
              <input value={nights} onChange={(e) => setNights(e.target.value.replace(/\D/g, '').slice(0, 2))} inputMode="numeric" aria-label="Nights" />
            </label>
            <button type="submit" className={s.go}>
              Build my package
            </button>
            <p className={s.formNote}>
              Fujin AI puts flights, a hotel and things to do together with live prices where it has them. Opens with this filled in; nothing is sent until you tap send.{' '}
              <a href="/packages">Or browse guided tour packages →</a>
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
