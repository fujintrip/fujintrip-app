// Partner cards for a category page or a plan (Dec 20, 2026). Each card
// is a tracked link that opens the partner's own site, so it says exactly
// "Search on <brand>" and never shows a price. TourRadar cards open one
// named tour from the owner's curated Share links.
import s from './Partners.module.css';
import { TP_BY_CATEGORY, TP_PARTNERS, tpDisclosure, tpLabel, type TpPartner } from '../../lib/partnerLinks';
import { TOURRADAR_SHARE_LINKS, tourRadarLinksFor, type TourRadarShareLink } from '../../lib/tourRadarLinks';

export function PartnerStrip({ title, intro, ids }: { title: string; intro?: string; ids: TpPartner[] }) {
  if (!ids.length) return null;
  return (
    <section className={s.strip} aria-label={title}>
      <h2>{title}</h2>
      {intro && <p>{intro}</p>}
      <div className={s.grid}>
        {ids.map((id) => (
          <a key={id} className={s.card} href={TP_PARTNERS[id].url} target="_blank" rel="sponsored noopener noreferrer" data-source={id} title={tpDisclosure(id)}>
            <b>{TP_PARTNERS[id].name}</b>
            <span>{TP_PARTNERS[id].what}</span>
            <em>{tpLabel(id)}</em>
          </a>
        ))}
      </div>
      <p className={s.note}>You book and pay on each partner&apos;s site. Fujin may earn a commission on these links. It costs you nothing extra. No prices are shown here: you see them on the partner&apos;s site.</p>
    </section>
  );
}

export const partnersFor = (category: keyof typeof TP_BY_CATEGORY): TpPartner[] => TP_BY_CATEGORY[category] ?? [];

/** Guided tour packages for the plan's countries: the curated TourRadar tours, else nothing. */
export function PackageTours({ places, all = false, title = 'Prefer a guided tour? Packages' }: { places?: string[]; all?: boolean; title?: string }) {
  const tours: TourRadarShareLink[] = all ? TOURRADAR_SHARE_LINKS : tourRadarLinksFor(places ?? []);
  if (!tours.length) return null;
  return (
    <section className={s.strip} aria-label={title}>
      <h2>{title}</h2>
      <p>A whole trip with a guide, run by a tour operator. One price on TourRadar covers what the tour lists.</p>
      <div className={s.grid}>
        {tours.map((t) => (
          <a key={t.url} className={s.card} href={t.url} target="_blank" rel="sponsored noopener noreferrer" data-source="tourradar" title="You book and pay on TourRadar, with the tour operator.">
            <b>{t.title}</b>
            <span>{[t.destination, t.days ? `${t.days} days` : '', t.operator ? `by ${t.operator}` : ''].filter(Boolean).join(' · ')}</span>
            <em>See this tour on TourRadar ↗</em>
          </a>
        ))}
      </div>
      {/* TourRadar credit is unconfirmed (no cbpid in the Share links): no earning claim until verified (owner, Dec 25 2026). */}
      <p className={s.note}>You book and pay on TourRadar, with the tour operator. Price, dates and availability are on TourRadar.</p>
    </section>
  );
}
