// Choice-card media (Dec 18, 2026): a photo and a rating for each option
// Fujin AI offers, ONLY from sources we may display, each with its credit:
//  - Wikimedia Commons photos (author + licence; openly licensed, cached
//    7 days in lib/wikipedia.ts) for sights, tours and cities;
//  - Tripadvisor (Terra) rating + photo for restaurants, hotels and
//    sights — fetched fresh, never cached (Terra policy), linked back;
//  - Google Places rating/photo as the fallback — fetched fresh on the
//    traveler's view, never stored (Google terms).
// Nothing found → no photo and no rating; the card shows its designed
// fallback. A rating is never invented and nothing is scraped.
import { fetchPlaceDetails, fetchPlaceRating } from './googlePlaces';
import { landmarkInfo } from './wikipedia';
import { sameName, tripadvisorPlace, type TaCategory, type TaDeps } from './tripadvisor';

export type CardKind = 'flight' | 'stay' | 'activity' | 'restaurant' | 'transfer' | 'ground' | 'place' | 'idea';
export type CardPhoto = {
  url: string;
  source: 'Wikimedia Commons' | 'Tripadvisor' | 'Google';
  credit: string | null; // author, when the source names one
  creditUrl: string | null; // where the photo / its licence lives
  license: string | null;
};
export type CardRating = {
  value: number;
  count: number | null;
  source: 'Tripadvisor' | 'Google';
  url: string | null;
  imageUrl: string | null; // Tripadvisor's own bubble image
};
export type PlaceCard = { photo: CardPhoto | null; rating: CardRating | null; priceLevel: string | null; checkedAt: string };
export type CardInput = { name: string; city: string; kind: CardKind };

export type CardDeps = {
  fetch?: typeof fetch;
  ta?: TaDeps;
  wiki?: typeof landmarkInfo;
};

const TA_CATEGORY: Partial<Record<CardKind, TaCategory>> = { restaurant: 'RESTAURANT', stay: 'HOTEL', activity: 'ATTRACTION' };

async function wikiPhoto(name: string, deps: CardDeps): Promise<CardPhoto | null> {
  const info = await (deps.wiki ?? landmarkInfo)(name, deps.fetch ?? fetch).catch(() => null);
  // The article must be about this place, not a namesake.
  if (!info?.photo || !sameName(info.title, name)) return null;
  return {
    url: info.photo.url,
    source: 'Wikimedia Commons',
    credit: info.photo.author,
    creditUrl: info.photo.fileUrl,
    license: info.photo.license,
  };
}

export async function placeCard(input: CardInput, deps: CardDeps = {}): Promise<PlaceCard> {
  const now = new Date().toISOString();
  const empty: PlaceCard = { photo: null, rating: null, priceLevel: null, checkedAt: now };
  const name = input.name.trim().slice(0, 100);
  const city = input.city.trim().slice(0, 80);
  if (!name || input.kind === 'flight' || input.kind === 'idea' || input.kind === 'transfer' || input.kind === 'ground') return empty;

  // A city, region or neighborhood: a licensed photo, no rating.
  if (input.kind === 'place') return { ...empty, photo: await wikiPhoto(name, deps) };

  // Sights and tours: the Commons photo first (free, licensed).
  const wiki = input.kind === 'activity' ? await wikiPhoto(name, deps) : null;
  const card: PlaceCard = { ...empty, photo: wiki };

  const category = TA_CATEGORY[input.kind];
  if (category) {
    const ta = await tripadvisorPlace({ name, city, category, photo: !wiki }, { fetch: deps.fetch, ...deps.ta });
    if (ta.state === 'ok') {
      const p = ta.place;
      if (p.rating !== null) card.rating = { value: p.rating, count: p.reviewCount, source: 'Tripadvisor', url: p.url, imageUrl: p.ratingImageUrl };
      if (!card.photo && p.photo) card.photo = { url: p.photo.url, source: 'Tripadvisor', credit: p.photo.by, creditUrl: p.photo.link, license: null };
      card.priceLevel = p.priceLevel;
    }
  }

  // Google fallback: details (photo + rating) when we still need a photo,
  // the cheaper rating lookup when only the rating is missing.
  if (!card.photo) {
    const g = await fetchPlaceDetails({ name, city }, deps.fetch ?? fetch).catch(() => null);
    const d = g?.details;
    if (d) {
      if (d.photo) {
        const a = d.photo.authors[0];
        card.photo = { url: d.photo.url, source: 'Google', credit: a?.name ?? null, creditUrl: a?.url ?? d.mapsUrl, license: null };
      }
      if (!card.rating && d.rating !== null) card.rating = { value: d.rating, count: d.reviewCount, source: 'Google', url: d.mapsUrl, imageUrl: null };
      card.priceLevel = card.priceLevel ?? d.priceLevel;
    }
  } else if (!card.rating) {
    const g = await fetchPlaceRating({ name, city }, deps.fetch ?? fetch).catch(() => null);
    if (g?.rating) card.rating = { value: g.rating.rating, count: g.rating.reviewCount, source: 'Google', url: g.rating.mapsUrl, imageUrl: null };
  }
  return card;
}
