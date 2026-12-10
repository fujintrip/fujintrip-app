'use client';
// Google rating chip — connect-sources build (Dec 9, 2026).
// "4.6 ★ (2,300 reviews) · Google", linking out to Google Maps.
// Rating + count only, attributed, fetched live server-side
// (lib/googlePlaces.ts) — never cached, never summarised. When no
// rating exists the chip renders nothing and the card's honest
// placeholder stays.
export type RatingChipData = {
  name: string;
  rating: number;
  reviewCount: number;
  mapsUrl: string | null;
};

export default function RatingChip({ rating }: { rating: RatingChipData | null | undefined }) {
  if (!rating) return null;
  const text = `${rating.rating.toFixed(1)} ★ (${rating.reviewCount.toLocaleString()} reviews) · Google`;
  return rating.mapsUrl ? (
    <a className="f2-rating-chip" href={rating.mapsUrl} target="_blank" rel="noreferrer">
      {text} ↗
    </a>
  ) : (
    <span className="f2-rating-chip">{text}</span>
  );
}
