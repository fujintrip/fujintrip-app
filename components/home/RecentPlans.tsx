// Home section 9 (owner spec, Dec 26 2026): "Recent AI travel plans",
// finished plans their travellers chose to share (masked copies). Use, Remix and Download open the
// stored plan: no AI call (Remix only opens chat with it; AI runs when the
// traveller sends). Download goes through the same sign-in gate as the plan
// page. The estimate is the plan's own figure, dated. With no public plans
// the section is absent: nothing is seeded.
import Link from 'next/link';
import { Download, Star } from 'lucide-react';
import type { LibraryCard } from '../../lib/tripLibrary';
import { formatUsd } from '../../lib/tripPlan';
import Thumb from './Thumb';
import s from './HomeSections.module.css';

export type HomePlan = LibraryCard & { nights: number; photo: string | null };

const fmt = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export default function RecentPlans({ plans }: { plans: HomePlan[] }) {
  if (!plans.length) return null;
  return (
    <section className={s.section} aria-labelledby="plans-h" data-testid="home-plans">
      <div className={s.head}>
        <h2 id="plans-h">Recent AI travel plans</h2>
        <Link href="/trips" className={s.headLink}>
          Trip library
        </Link>
      </div>
      <p className={s.privacy} data-testid="no-ai-note">Plans travellers made with Fujin AI and chose to share, with personal details hidden. Opening, using or downloading one is instant and uses no AI.</p>
      <div className={s.grid}>
        {plans.map((c) => (
          <article key={c.id} className={s.card} data-testid="home-plan">
            <Link href={c.path} className={s.photoLink} tabIndex={-1} aria-hidden="true">
              <Thumb src={c.photo} label={c.cities[0] ?? c.title} />
            </Link>
            <div className={s.cardBody}>
              <h3 className={s.cardTitle}>
                <Link href={c.path}>{c.title}</Link>
              </h3>
              <p className={s.meta}>{[`${c.nights} night${c.nights === 1 ? '' : 's'}`, c.cities.slice(0, 4).join(' → ')].filter(Boolean).join(' · ')}</p>
              {c.reviewCount > 0 && c.avgOverall !== null && (
                <p className={s.rating}>
                  <Star size={14} strokeWidth={1.75} aria-hidden />
                  <b>{c.avgOverall.toFixed(1)}</b>
                  <span>{`/5 · ${c.reviewCount} traveller review${c.reviewCount === 1 ? '' : 's'}`}</span>
                </p>
              )}
              {c.bestValueUsd ? (
                <p className={s.price}>
                  <b className={s.num}>{formatUsd(c.bestValueUsd)}</b> <span>{`estimate as planned, ${fmt(c.createdAt)}`}</span>
                </p>
              ) : null}
              <div className={s.planActions}>
                <Link className={s.book} href={`/?reuse=${c.id}`} data-cta="use">
                  Use this plan
                </Link>
                <Link className={s.ghost} href={`/?reuse=${c.id}&remix=1`} data-cta="remix">
                  Remix
                </Link>
                <Link className={s.ghost} href={`/?pdf=${c.id}`} data-cta="download" title="Download the PDF (sign-in needed)">
                  <Download size={14} strokeWidth={1.75} aria-hidden /> PDF
                </Link>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
