// One shelf of approved providers (Dec 26, 2026). Each card: name, what it
// is for, an optional note (a promo, a city limit, "earns nothing"), and the
// partner button: "Search deals" in a new tab with the partner named small.
// These links open the partner's own search empty (P1, Jan 2 2027), so
// the small line says "search on X · enter your trip there".
// The href is rendered exactly as lib/providerShelves gives it.
//
// Compact click-to-expand (partner wiring, Jan 2 2027): folded, a card is
// the name, a "Search only" tag, one line on what it is for, any note, and
// the button. "Details" opens what to enter there and that card's own
// disclosure. Every shelf link opens the partner's search with nothing
// filled in, so every card is tagged "Search only": none claims to open
// the traveller's search or to show a price.
import BookCta from '../home/BookCta';
import type { ProviderItem, ProviderShelf as Shelf } from '../../lib/providerShelves';
import s from './ProviderShelf.module.css';

export const SEARCH_ONLY_TAG = 'Search only';

/** The line behind "Details": what to type there, and whether Fujin may earn. */
export function shelfCardDetails(p: Pick<ProviderItem, 'name' | 'earns'>): { enter: string; disclosure: string } {
  return {
    enter: `Opens ${p.name}’s own search with nothing filled in: enter your trip there.`,
    disclosure: p.earns
      ? `You book and pay on ${p.name}. Fujin may earn a commission if you book through this link; it costs you nothing extra.`
      : `You book and pay on ${p.name}. Fujin earns nothing on this link.`,
  };
}

export default function ProviderShelf({ shelf }: { shelf: Shelf }) {
  if (!shelf.items.length) return null;
  const earning = shelf.items.some((i) => i.earns);
  return (
    <section className={s.shelf} aria-labelledby={`shelf-${shelf.id}-h`} data-testid={`shelf-${shelf.id}`}>
      <h2 id={`shelf-${shelf.id}-h`}>{shelf.title}</h2>
      <p className={s.intro}>{shelf.intro}</p>
      <div className={s.grid}>
        {shelf.items.map((p) => {
          const d = shelfCardDetails(p);
          return (
            <article key={p.id} className={s.card} data-provider={p.id} data-search-only="yes">
              <div className={s.head}>
                <h3>{p.name}</h3>
                <span className={s.tag}>{SEARCH_ONLY_TAG}</span>
              </div>
              <p className={s.what}>{p.what}</p>
              {p.note && <p className={s.note}>{p.note}</p>}
              <div className={s.foot}>
                <BookCta href={p.href} partner={p.name} bookable={false} prefilled={false} activity={JSON.stringify({ kind: 'clicked', title: p.name, sub: p.what, href: p.href, partner: p.name, bookable: false })} />
              </div>
              <details className={s.more}>
                <summary>Details</summary>
                <p>{d.enter}</p>
                <p>{d.disclosure}</p>
              </details>
            </article>
          );
        })}
      </div>
      <p className={s.disclosure}>
        {`You book and pay on each partner's site. No prices are shown here: you see them there.${earning ? ' Fujin may earn a commission on some of these links; it costs you nothing extra.' : ''}`}
      </p>
    </section>
  );
}
