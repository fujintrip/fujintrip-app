'use client';
// Home section 3 (owner spec, Dec 26 2026): what this traveller did with
// Fujin on this device: searched, viewed a plan, saved, opened a partner.
// Read from localStorage after mount; nothing is fetched and nothing is
// sent. With no activity the whole section (title included) is absent.
// Clear history empties the list and the last search.
import { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { ACTIVITY_EVENT, ACTIVITY_VERBS, activityWhen, clearActivity, loadActivity, type ActivityItem } from '../../lib/activity';
import { formatUsd } from '../../lib/tripPlan';
import BookCta from './BookCta';
import Thumb from './Thumb';
import { photoForSearchTitle } from '../../lib/rememberSearch';
import s from './HomeSections.module.css';

function Card({ a }: { a: ActivityItem }) {
  const external = a.href.startsWith('https://');
  return (
    <article className={s.card} data-testid="activity-card" data-kind={a.kind}>
      <div className={s.thumb}>
        <Thumb src={a.photo ?? (a.kind === 'searched' ? photoForSearchTitle(a.title) : undefined)} label={a.title.includes(': ') ? a.title.slice(a.title.indexOf(': ') + 2) : ACTIVITY_VERBS[a.kind]} />
      </div>
      <div className={s.cardBody}>
        <p className={s.meta}>{`${ACTIVITY_VERBS[a.kind]} · ${activityWhen(a.at)}`}</p>
        <h3 className={s.cardTitle}>{a.title}</h3>
        {a.sub && <p className={s.meta}>{a.sub}</p>}
        {a.rating && (
          <p className={s.rating}>
            <Star size={14} strokeWidth={1.75} aria-hidden />
            <b>{a.rating.score.toFixed(1)}</b>
            <span>{`/5${a.rating.reviews ? ` · ${a.rating.reviews.toLocaleString('en-US')} review${a.rating.reviews === 1 ? '' : 's'}` : ''} on ${a.rating.source}`}</span>
          </p>
        )}
        {a.price && (
          <p className={s.price}>
            <b>{formatUsd(a.price.amount)}</b> <span>{a.price.label}</span>
          </p>
        )}
        <div className={s.cardFoot}>
          {external && a.partner ? (
            <BookCta href={a.href} partner={a.partner} bookable={Boolean(a.bookable)} />
          ) : (
            <a className={s.book} href={a.href}>
              {a.kind === 'searched' ? 'Search again' : a.kind === 'saved' ? 'Open in My trips' : 'Open'}
            </a>
          )}
        </div>
      </div>
    </article>
  );
}

export default function RecentActivity() {
  const [items, setItems] = useState<ActivityItem[] | null>(null);
  useEffect(() => {
    const read = () => setItems(loadActivity());
    read();
    window.addEventListener(ACTIVITY_EVENT, read);
    window.addEventListener('storage', read);
    return () => {
      window.removeEventListener(ACTIVITY_EVENT, read);
      window.removeEventListener('storage', read);
    };
  }, []);
  if (!items || items.length === 0) return null;
  return (
    <section className={s.section} aria-labelledby="recent-h" data-testid="home-recent">
      <div className={s.head}>
        <h2 id="recent-h">Recent activity</h2>
        <button type="button" className={s.linkBtn} onClick={clearActivity} data-testid="clear-activity">
          Clear history
        </button>
      </div>
      <p className={s.privacy}>Only on this device: your searches, plans you viewed, saves and partner links you opened. Nothing is sent to Fujin.</p>
      <div className={s.row} role="list" aria-label="Recent activity">
        {items.slice(0, 8).map((a) => (
          <div role="listitem" key={a.href}>
            <Card a={a} />
          </div>
        ))}
      </div>
    </section>
  );
}
