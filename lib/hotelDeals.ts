// Home section 7, "Hot hotel deals" (owner spec, Dec 26 2026): named hotels
// with a live total for real dates, from LiteAPI, server-side (the key never
// leaves the server). Shown only for production rates: sandbox rates are test
// data and an empty or failed lookup hides the section. The card button is a
// hotel search on Expedia through the existing tracked builder ("Search
// deals", partner named small): LiteAPI checkout is not open.
import { liteApiConfigured, liteApiEnv, searchLiteApiStays, type LiteApiStay } from './liteapi';
import { expediaSearchUrl, type AffiliateConfig } from './bookLinks';

export const HOTEL_DEAL_CITIES = [
  { city: 'Rome', country: 'Italy', lat: 41.9028, lng: 12.4964 },
  { city: 'Barcelona', country: 'Spain', lat: 41.3874, lng: 2.1686 },
  { city: 'Lisbon', country: 'Portugal', lat: 38.7223, lng: -9.1393 },
];

export type HotelDeal = {
  hotelId: string;
  name: string;
  city: string;
  country: string;
  stars: number | null;
  rating: number | null;
  reviews: number | null;
  total: number;
  nights: number;
  refundable: boolean | null;
  checkin: string;
  checkout: string;
  checkedAt: string;
  href: string;
};

/** Check-in four weeks out on a Friday, two nights: a real, near weekend. */
export function dealDates(now = new Date()): { checkin: string; checkout: string } {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 28));
  d.setUTCDate(d.getUTCDate() + ((5 - d.getUTCDay() + 7) % 7));
  const out = new Date(d.getTime() + 2 * 86400000);
  return { checkin: d.toISOString().slice(0, 10), checkout: out.toISOString().slice(0, 10) };
}

export function pickDeals(city: (typeof HOTEL_DEAL_CITIES)[number], stays: LiteApiStay[], dates: { checkin: string; checkout: string }, checkedAt: string, config: AffiliateConfig): HotelDeal[] {
  return stays
    .filter((h) => h.name && h.price > 0 && (h.rating ?? 0) >= 8)
    .sort((a, b) => a.price - b.price)
    .slice(0, 2)
    .map((h) => ({
      hotelId: h.hotelId,
      name: h.name,
      city: city.city,
      country: city.country,
      stars: h.starClass,
      rating: h.rating,
      reviews: h.reviewCount,
      total: Math.round(h.price),
      nights: 2,
      refundable: h.refundable,
      ...dates,
      checkedAt,
      href: expediaSearchUrl({ city: `${h.name}, ${city.city}`, ...dates }, config),
    }));
}

export async function loadHotelDeals(config: AffiliateConfig, timeoutMs = 6000): Promise<HotelDeal[]> {
  if (!liteApiConfigured() || liteApiEnv() !== 'production') return [];
  const dates = dealDates();
  const work = Promise.all(
    HOTEL_DEAL_CITIES.map(async (c) => {
      const r = await searchLiteApiStays({ city: c.city, lat: c.lat, lng: c.lng, ...dates, adults: 2 });
      return r.available && r.env === 'production' && r.checkedAt ? pickDeals(c, r.stays, dates, r.checkedAt, config) : [];
    }),
  ).then((x) => x.flat());
  const timeout = new Promise<HotelDeal[]>((resolve) => setTimeout(() => resolve([]), timeoutMs));
  return Promise.race([work, timeout]).catch(() => []);
}
