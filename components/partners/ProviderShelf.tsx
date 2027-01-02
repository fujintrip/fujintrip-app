// One shelf of approved providers (Dec 26, 2026). Each card: name, what it
// is for, an optional note (a promo, a city limit, "earns nothing"), and the
// partner button: "Search deals" in a new tab with the partner named small.
// These links open the partner's own search empty (P1, Jan 2 2027), so
// the small line says "search on X · enter your trip there".
// The href is rendered exactly as lib/providerShelves gives it.
import BookCta from '../home/BookCta';
import type { ProviderShelf as Shelf } from '../../lib/providerShelves';
import s from './ProviderShelf.module.css';

export default function ProviderShelf({ shelf }: { shelf: Shelf }) {
  if (!shelf.items.length) return null;
  const earning = shelf.items.some((i) => i.earns);
  return (
    <section className={s.shelf} aria-labelledby={`shelf-${shelf.id}-h`} data-testid={`shelf-${shelf.id}`}>
      <h2 id={`shelf-${shelf.id}-h`}>{shelf.title}</h2>
      <p className={s.intro}>{shelf.intro}</p>
      <div className={s.grid}>
        {shelf.items.map((p) => (
          <article key={p.id} className={s.card} data-provider={p.id}>
            <h3>{p.name}</h3>
            <p className={s.what}>{p.what}</p>
            {p.note && <p className={s.note}>{p.note}</p>}
            <div className={s.foot}>
              <BookCta href={p.href} partner={p.name} bookable={false} prefilled={false} activity={JSON.stringify({ kind: 'clicked', title: p.name, sub: p.what, href: p.href, partner: p.name, bookable: false })} />
            </div>
          </article>
        ))}
      </div>
      <p className={s.disclosure}>
        {`You book and pay on each partner's site. No prices are shown here: you see them there.${earning ? ' Fujin may earn a commission on some of these links; it costs you nothing extra.' : ''}`}
      </p>
    </section>
  );
}
