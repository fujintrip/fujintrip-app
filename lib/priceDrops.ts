// "Biggest price drops" discovery (weekly competitor learning,
// Nov 29, 2026 — Skyscanner's Travel Trends 2027 ranking).
//
// Skyscanner published a ranking of 10 destinations with the
// sharpest year-over-year airfare falls, combined with
// accommodation prices. The learning report names the top 3 only —
// the other 7 are NOT in this file, because inventing them would be
// inventing data. If Skyscanner publishes a new ranking, update
// this file with the new dated figures; never extend the list from
// a guess.
//
// These are YEAR-OVER-YEAR FALLS, not today's prices: a −66%
// flight fall means fares booked in that window cost 66% less than
// the same window a year earlier. They are never quoted as a fare
// the traveler can book, and never shown without the Skyscanner
// source label — they are Skyscanner's data, not FujinTrip's.

export type PriceDrop = {
  city: string;
  country: string;
  // Year-over-year fall in economy return fares, as a negative
  // percent (e.g. -66 means fares fell 66%).
  flightsPct: number;
  // Year-over-year fall in accommodation prices, or null when
  // Skyscanner did not report a hotel figure for this destination
  // (Wrocław) — null is "not reported", never 0.
  hotelsPct: number | null;
};

export const PRICE_DROPS_SOURCE = 'Skyscanner';
export const PRICE_DROPS_PUBLISHED = '2026-11-07';
export const PRICE_DROPS_BASIS =
  'Economy return fares booked Jan 1–Jun 17, 2026 vs the same period in 2025, combined with accommodation prices.';

// Top 3 of Skyscanner's 10 biggest price drops (Travel Trends 2027,
// published Nov 7, 2026 via fly4free.com).
export const PRICE_DROPS: PriceDrop[] = [
  { city: 'Bilbao', country: 'Spain', flightsPct: -66, hotelsPct: -63 },
  { city: 'Wrocław', country: 'Poland', flightsPct: -47, hotelsPct: null },
  { city: 'Bordeaux', country: 'France', flightsPct: -34, hotelsPct: -9 },
];

// The source label every price-drops surface must carry — the
// figures are Skyscanner's ranking, dated, and a year-over-year
// comparison, not FujinTrip's live prices.
export function priceDropsSourceLabel(): string {
  return `Skyscanner data, published Nov 7, 2026 — top 3 of its 10 biggest price drops. ${PRICE_DROPS_BASIS}`;
}

function dropLine(d: PriceDrop): string {
  const hotels =
    d.hotelsPct === null ? 'hotels not reported' : `hotels ${d.hotelsPct}%`;
  return `${d.city}, ${d.country} — flights ${d.flightsPct}%, ${hotels}`;
}

// One short line for the chat's RECOMMEND branch: the price-led
// suggestion when the traveler wants affordable and has no
// destination in mind. Ends with the source, so the model cannot
// quote the falls as bookable fares.
export function priceDropsChatLine(): string {
  const list = PRICE_DROPS.map(dropLine).join('; ');
  return `If price leads the choice, fares have fallen most to: ${list}. (Skyscanner ranking, published Nov 7, 2026 — year-over-year falls, not today's prices.)`;
}
