'use client';
// Home section 7 (owner spec, Dec 26 2026): "Hot hotel deals". Named hotels,
// a live total for named dates, guest rating, cancellation terms, sort by
// price or rating, and a hotel search on Expedia in a new tab. Rendered only
// with live production rates (see lib/hotelDeals); otherwise absent. LiteAPI
// sends no hotel photo here, so the cards carry none rather than a stock
// city picture standing in for the hotel.
import { useMemo, useState } from 'react';
import { Star } from 'lucide-react';
import type { HotelDeal } from '../../lib/hotelDeals';
import { formatUsd } from '../../lib/tripPlan';
import BookCta from './BookCta';
import s from './HomeSections.module.css';

const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

export default function HotelDeals({ deals }: { deals: HotelDeal[] }) {
  const [sort, setSort] = useState<'price' | 'rating'>('price');
  const list = useMemo(() => [...deals].sort((a, b) => (sort === 'price' ? a.total - b.total : (b.rating ?? 0) - (a.rating ?? 0))), [deals, sort]);
  if (!deals.length) return null;
  const checked = new Date(deals[0].checkedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  return (
    <section className={s.section} aria-labelledby="hotels-h" data-testid="home-hotels">
      <div className={s.head}>
        <h2 id="hotels-h">Hot hotel deals</h2>
        <label className={s.sort}>
          <span>Sort</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as 'price' | 'rating')}>
            <option value="price">Lowest total</option>
            <option value="rating">Top rated</option>
          </select>
        </label>
      </div>
      <p className={s.privacy}>{`Lowest live totals we found for well-rated hotels (8/10 and up), 2 adults, ${fmt(deals[0].checkin)}–${fmt(deals[0].checkout)}. Live rates from LiteAPI, checked ${checked}; the price on the partner's site can differ.`}</p>
      <div className={s.grid}>
        {list.map((h) => (
          <article key={h.hotelId} className={s.card} data-testid="hotel-deal">
            <div className={s.cardBody}>
              <p className={s.meta}>{`${h.city}, ${h.country}${h.stars ? ` · ${h.stars}-star` : ''}`}</p>
              <h3 className={s.cardTitle}>{h.name}</h3>
              {h.rating !== null && (
                <p className={s.rating}>
                  <Star size={14} strokeWidth={1.75} aria-hidden />
                  <b>{h.rating.toFixed(1)}</b>
                  <span>{`/10${h.reviews ? ` · ${h.reviews.toLocaleString('en-US')} reviews` : ''} · guest rating via LiteAPI`}</span>
                </p>
              )}
              <p className={s.price}>
                <b className={s.num}>{formatUsd(h.total)}</b> <span>{`total, ${h.nights} nights · live, ${fmt(h.checkin)}–${fmt(h.checkout)}`}</span>
              </p>
              <p className={s.meta}>{h.refundable === true ? 'Free cancellation on this rate' : h.refundable === false ? 'Non-refundable rate' : 'Cancellation terms on the partner site'}</p>
              <div className={s.cardFoot}>
                <BookCta
                  href={h.href}
                  partner="Expedia"
                  bookable={false}
                  activity={JSON.stringify({ kind: 'clicked', title: h.name, sub: `${h.city} · ${fmt(h.checkin)}–${fmt(h.checkout)}`, href: h.href, partner: 'Expedia', bookable: false, price: { amount: h.total, label: `live total, LiteAPI, checked ${h.checkedAt.slice(0, 10)}` } })}
                />
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
