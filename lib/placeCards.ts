// Choice-card media (Dec 18, 2026): a photo and a rating for each option
// Fujin AI offers, ONLY from sources we may display, each with its credit:
//  - Wikimedia Commons photos (author + licence; openly licensed, cached
//    7 days in lib/wikipedia.ts) for sights, tours and cities;
//  - Google Places rating/photo — fetched fresh on the traveler's view,
//    never stored (Google terms);
//  - live Viator activities carry their own photo and rating (lib/viator.ts).
// Tripadvisor is never looked up here: its Terra content loads only when the
// traveler opens a card's "Tripadvisor reviews" fold-out.
// Nothing found → no photo and no rating; the card shows its designed
// fallback. A rating is never invented and nothing is scraped.
import { fetchPlaceDetails, fetchPlaceRating } from './googlePlaces';
import { landmarkGallery, landmarkInfo, type WikiPhoto } from './wikipedia';
import { sameName } from './tripadvisor';

export type CardKind = 'flight' | 'stay' | 'activity' | 'restaurant' | 'transfer' | 'ground' | 'cruise' | 'place' | 'idea';
export type CardPhoto = {
  url: string;
  source: 'Wikimedia Commons' | 'Viator' | 'Google';
  credit: string | null; // author, when the source names one
  creditUrl: string | null; // where the photo / its licence lives
  license: string | null;
  // Set when the photo shows the area (the stay's neighborhood or city),
  // not the place itself — the card says so.
  area?: string;
};
export type CardRating = {
  value: number;
  count: number | null;
  source: 'Viator' | 'Google';
  url: string | null;
  imageUrl: string | null;
};
export type PlaceCard = { photo: CardPhoto | null; photos?: CardPhoto[]; rating: CardRating | null; priceLevel: string | null; checkedAt: string };
export type CardInput = { name: string; city: string; kind: CardKind };

export type CardDeps = {
  fetch?: typeof fetch;
  wiki?: typeof landmarkInfo;
  gallery?: typeof landmarkGallery;
};

const NOT_A_PHOTO = /\.svg\b|\b(locator|location map|map|flag of|coat of arms|logo)\b/i;

const MAX_PHOTOS = 4;
const isPhoto = (p: WikiPhoto) => !NOT_A_PHOTO.test(p.fileUrl.replace(/[_-]|%20/g, ' '));
const toCard = (p: WikiPhoto): CardPhoto => ({ url: p.url, source: 'Wikimedia Commons', credit: p.author, creditUrl: p.fileUrl, license: p.license });

/** The card's photo plus more from the same article, for the carousel. */
async function withMore(card: PlaceCard, name: string, deps: CardDeps): Promise<PlaceCard> {
  // With a stand-in article source, only a stand-in gallery: no surprise calls.
  const gallery = deps.gallery ?? (deps.wiki ? null : landmarkGallery);
  if (!gallery || card.photo?.source !== 'Wikimedia Commons' || card.photo.area) return card;
  const more = await gallery(name, deps.fetch ?? fetch).catch(() => []);
  const first = card.photo;
  const photos = [first, ...more.filter((p) => isPhoto(p) && p.fileUrl !== first.creditUrl).map(toCard)].slice(0, MAX_PHOTOS);
  return photos.length > 1 ? { ...card, photos } : card;
}

async function wikiPhoto(name: string, deps: CardDeps): Promise<CardPhoto | null> {
  const info = await (deps.wiki ?? landmarkInfo)(name, deps.fetch ?? fetch).catch(() => null);
  // The article must be about this place, not a namesake.
  if (!info?.photo || !sameName(info.title, name)) return null;
  // Some articles lead with a locator map, flag or logo: not a photo of the place.
  if (NOT_A_PHOTO.test(info.photo.fileUrl.replace(/[_-]|%20/g, ' '))) return null;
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
  if (input.kind === 'place') return withMore({ ...empty, photo: await wikiPhoto(name, deps) }, name, deps);
  // A stay card that names only its city: the city's photo, as an area photo.
  if (input.kind === 'stay' && city && name.toLowerCase() === city.toLowerCase()) {
    const p = await wikiPhoto(city, deps);
    return { ...empty, photo: p ? { ...p, area: city } : null };
  }
  // A cruise ship or line: its Commons photo, no rating.
  if (input.kind === 'cruise') return withMore({ ...empty, photo: await wikiPhoto(name, deps) }, name, deps);

  // Sights and tours: the Commons photo first (free, licensed).
  const wiki = input.kind === 'activity' ? await wikiPhoto(name, deps) : null;
  const card: PlaceCard = { ...empty, photo: wiki };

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
  // A stay with no photo of its own (a neighborhood pick, or a hotel
  // Google can't match): the neighborhood's, else the city's licensed
  // photo, marked as an area photo.
  if (!card.photo && input.kind === 'stay') {
    const own = await wikiPhoto(name, deps);
    if (own) card.photo = own;
    else if (city && city.toLowerCase() !== name.toLowerCase()) {
      const area = await wikiPhoto(city, deps);
      if (area) card.photo = { ...area, area: city };
    }
  }
  return withMore(card, name, deps);
}
