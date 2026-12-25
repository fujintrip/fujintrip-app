// Metasearch provider cards (Dec 21, 2026): the Kayak / Skyscanner
// "compare sites" strip on flight results — one card per site, cheapest
// first, each price with its source and check time.
//
// Honesty rules:
// - Prices compare like with like: every price is the whole party's
//   total for the same trip type. The Aviasales cached fare is a
//   round-trip fare, so it is shown only on round-trip searches, and
//   only when the traveller typed the dates (never for the planner's
//   suggested dates).
// - Live (Ignav, LetsFG) and cached (Aviasales) are labelled as such,
//   with their check time. A site with no price says "Search on X" and
//   claims no price.
// - Commission is claimed only where the link carries tracking
//   (commissionDisclosure); fare sources say they earn nothing.
// - Pending / unapproved suppliers get no card.

export type ProviderCardInput = {
  tripType: 'oneway' | 'roundtrip' | 'multicity';
  travelers: number;
  typedDates: boolean;
  ignav?: { live: boolean; cheapest: number; currency?: string; observedAt: string | null; count: number };
  letsfg?: { live: boolean; cheapest: number; currency?: string; observedAt: string | null; count: number };
  aviasales?: { available: boolean; total: number | null; currency: string; checkedAt: string; link: string | null; deep: boolean; disclosure: string };
  expedia?: { link: string | null; disclosure: string };
  // Awin fixed click link (owner, Dec 24, 2026): no prefill, no price.
  alternativeAirlines?: { link: string; disclosure: string };
};

export type ProviderCard = {
  id: 'ignav' | 'letsfg' | 'aviasales' | 'expedia' | 'alternativeairlines';
  name: string;
  price: number | null;
  currency: string;
  kind: 'live' | 'cached' | 'none';
  freshness: string;
  action: { type: 'scroll'; label: string } | { type: 'link'; href: string; label: string };
  disclosure: string;
  cheapest?: boolean;
};

function timeLabel(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC', timeZoneName: 'short' });
}

export function providerCards(input: ProviderCardInput): ProviderCard[] {
  const cards: ProviderCard[] = [];
  const party = `${input.travelers} traveler${input.travelers > 1 ? 's' : ''}`;
  for (const [id, name, src] of [
    ['ignav', 'Ignav', input.ignav],
    ['letsfg', 'LetsFG', input.letsfg],
  ] as const) {
    if (!src?.live || !(src.cheapest > 0)) continue;
    const t = timeLabel(src.observedAt);
    cards.push({
      id,
      name,
      price: src.cheapest,
      currency: src.currency || 'USD',
      kind: 'live',
      freshness: `Live fare${t ? `, checked ${t}` : ''} · total for ${party}`,
      action: { type: 'scroll', label: `See ${src.count} fare${src.count === 1 ? '' : 's'}` },
      disclosure:
        id === 'ignav'
          ? 'You book and pay on the airline’s or agency’s site — FujinTrip earns nothing on these links.'
          : 'You book and pay on LetsFG’s site.',
    });
  }
  const av = input.aviasales;
  if (av?.link) {
    const priced = input.tripType === 'roundtrip' && input.typedDates && av.available && (av.total ?? 0) > 0;
    cards.push({
      id: 'aviasales',
      name: 'Aviasales',
      price: priced ? (av.total as number) : null,
      currency: av.currency || 'USD',
      kind: priced ? 'cached' : 'none',
      freshness: priced ? `Cached fare, checked ${av.checkedAt} · round trip for ${party} · not a live quote` : 'No price shown here: search there',
      action: { type: 'link', href: av.link, label: av.deep ? 'Search this route on Aviasales ↗' : 'Search on Aviasales ↗' },
      disclosure: av.disclosure,
    });
  }
  if (input.expedia?.link) {
    cards.push({
      id: 'expedia',
      name: 'Expedia',
      price: null,
      currency: 'USD',
      kind: 'none',
      freshness: 'No price shown here: search there',
      action: { type: 'link', href: input.expedia.link, label: 'Search on Expedia ↗' },
      disclosure: input.expedia.disclosure,
    });
  }
  if (input.alternativeAirlines?.link) {
    cards.push({
      id: 'alternativeairlines',
      name: 'Alternative Airlines',
      price: null,
      currency: 'USD',
      kind: 'none',
      freshness: 'No price shown here: enter your route and dates there',
      action: { type: 'link', href: input.alternativeAirlines.link, label: 'Search on Alternative Airlines ↗' },
      disclosure: input.alternativeAirlines.disclosure,
    });
  }
  cards.sort((a, b) => (a.price === null ? 1 : 0) - (b.price === null ? 1 : 0) || (a.price ?? 0) - (b.price ?? 0));
  const priced = cards.filter((c) => c.price !== null);
  // "Cheapest" only when every price is in the same currency.
  if (priced.length >= 2 && new Set(priced.map((c) => c.currency)).size === 1) priced[0].cheapest = true;
  return cards;
}
