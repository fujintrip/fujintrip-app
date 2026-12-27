'use client';
// "Complete packages from our partners" (owner decision, Dec 25 2026):
// the home shelf, also on the Packages page. Each card: photo, honest
// labels, days, route, what's included and excluded, a real rating where
// the partner shows one (with source and date), "Book it now" (or "Search
// deals" for a partner search) as the primary exact tracked link in a new
// tab with the partner named small underneath (owner wording, Dec 26 2026), and "Customise with Fujin AI", which fills the planner box without
// spending AI until the traveller sends it. No prices: see lib/partnerPackages.
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Star, Check, X as Cross, Sparkles } from 'lucide-react';
import { DAY_BANDS, PACKAGE_REGIONS, PACKAGE_STYLES, PACKAGES_CHECKED, PARTNER_PACKAGES, customiseHref, filterPackages, type PackageFilter, type PartnerPackage } from '../../lib/partnerPackages';
import { leadPhotoFor } from '../../lib/data';
import { photoCredit } from '../../lib/photoCredit';
import { partnerDisclosure } from '../../lib/partnerCatalog';
import BookCta from './BookCta';
import s from './PartnerPackages.module.css';

const PHOTO_CITY: Record<string, string[]> = {
  'tr-italy': ['Rome'], 'tr-egypt': ['Cairo'], 'tr-japan': ['Tokyo'], 'tr-morocco': ['Marrakech'], 'tr-iceland': ['Reykjavik'], 'tr-peru': ['Cusco'], 'tr-thailand': ['Bangkok'], 'tr-spain': ['Barcelona'],
};
const checked = new Date(`${PACKAGES_CHECKED}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

function Card({ p }: { p: PartnerPackage }) {
  const cities = PHOTO_CITY[p.id] ?? p.route;
  const [failed, setFailed] = useState(false);
  // A photo that fails to load falls back to the named gradient, never broken alt text.
  const photo = !failed && cities.length ? leadPhotoFor(cities[0], [...cities, ...p.route]) : null;
  const credit = photo ? photoCredit(photo) : null;
  const custom = customiseHref(p);
  return (
    <article className={s.card} data-testid="partner-package" data-partner={p.partner}>
      <div className={s.photo}>
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt={`${p.destination}`} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
        ) : (
          <span className={s.placeholder}>{cities[0] ?? p.route[0] ?? p.title}</span>
        )}
        {credit && <small className={s.credit}>{credit.label}</small>}
      </div>
      <div className={s.body}>
        <ul className={s.labels} aria-label="About this package">
          {p.labels.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <h3>{p.title}</h3>
        <p className={s.meta}>
          {[p.days ? `${p.days} days` : null, p.operator ? `by ${p.operator}` : null, `on ${p.partner}`].filter(Boolean).join(' · ')}
        </p>
        {p.route.length > 0 && <p className={s.route}>{p.route.join(' → ')}</p>}
        {p.rating && (
          <p className={s.rating} data-testid="package-rating">
            <Star size={14} strokeWidth={1.75} aria-hidden />
            <b>{p.rating.score.toFixed(1)}</b>
            <span>{`/5 · ${p.rating.reviews.toLocaleString('en-US')} reviews on ${p.rating.source}, ${checked}`}</span>
          </p>
        )}
        <ul className={s.incl} aria-label="Included">
          {p.included.slice(0, 4).map((x) => (
            <li key={x}>
              <Check size={14} strokeWidth={1.75} aria-hidden /> {x}
            </li>
          ))}
        </ul>
        <ul className={s.excl} aria-label="Not included">
          {p.excluded.map((x) => (
            <li key={x}>
              <Cross size={14} strokeWidth={1.75} aria-hidden /> {x}
            </li>
          ))}
        </ul>
        <p className={s.price}>{p.partner === 'TourRadar' ? 'Dates and prices on TourRadar' : `Prices on ${p.partner}`}</p>
        <div className={s.actions}>
          <BookCta
            href={p.href}
            partner={p.partner}
            bookable={p.partner === 'TourRadar'}
            activity={JSON.stringify({ kind: 'clicked', title: p.title, sub: [p.days ? `${p.days} days` : null, p.route.slice(0, 3).join(' → ') || p.destination].filter(Boolean).join(' · '), href: p.href, partner: p.partner, bookable: p.partner === 'TourRadar', photo: photo ?? undefined, rating: p.rating ? { score: p.rating.score, reviews: p.rating.reviews, source: p.rating.source } : undefined })}
          />
          {custom && (
            <Link className={s.custom} href={custom} data-cta="customise">
              <Sparkles size={14} strokeWidth={1.75} aria-hidden /> Customise with Fujin AI
            </Link>
          )}
        </div>
        {/* TourRadar credit is unconfirmed (no cbpid in the Share links): no earning claim until verified (owner, Dec 25 2026). */}
        <small className={s.disclosure}>{p.partner === 'TourRadar' ? `You book and pay on TourRadar, with ${p.operator ?? 'the tour operator'}.` : partnerDisclosure(p.partner)}</small>
      </div>
    </article>
  );
}

export default function PartnerPackages({ title = 'Complete packages from our partners', id = 'partner-packages', level = 2 }: { title?: string; id?: string; level?: 2 | 3 }) {
  const H = level === 3 ? 'h3' : 'h2';
  const [f, setF] = useState<PackageFilter>({ sort: null });
  const list = useMemo(() => filterPackages(PARTNER_PACKAGES, f), [f]);
  const chip = (key: 'region' | 'style' | 'days', value: string, label: string) => {
    const on = f[key] === value;
    // Only options that would show something.
    if (!filterPackages(PARTNER_PACKAGES, { ...f, [key]: value }).length) return null;
    return (
      <button key={`${key}-${value}`} type="button" className={s.chip} aria-pressed={on} onClick={() => setF({ ...f, [key]: on ? null : value })}>
        {label}
      </button>
    );
  };
  return (
    <section className={s.section} aria-labelledby={`${id}-h`} data-testid="partner-packages">
      <div className={s.head}>
        <H id={`${id}-h`} className={s.title}>{title}</H>
        <label className={s.sort}>
          <span>Sort</span>
          <select value={f.sort ?? ''} onChange={(e) => setF({ ...f, sort: (e.target.value || null) as PackageFilter['sort'] })}>
            <option value="">Recommended</option>
            <option value="rating">Top rated</option>
            <option value="days">Shortest first</option>
          </select>
        </label>
      </div>
      <p className={s.lead}>Ready-to-book trips run by tour operators and travel sites: hotels, transport and guided visits in one booking. You book and pay on the partner&apos;s site.</p>
      <div className={s.chips} role="group" aria-label="Filter packages">
        {PACKAGE_REGIONS.map((r) => chip('region', r, r))}
        {DAY_BANDS.map((d) => chip('days', d.id, d.label))}
        {PACKAGE_STYLES.map((st) => chip('style', st, st))}
      </div>
      <p className={s.count} aria-live="polite">{`${list.length} package${list.length === 1 ? '' : 's'}`}</p>
      <div className={s.grid}>
        {list.map((p) => (
          <Card key={p.id} p={p} />
        ))}
      </div>
    </section>
  );
}
