// One food line per day (Layla Phase 2) — pure helper over the
// Wikivoyage Eat listings lib/food.ts fetches (POST /api/food).
// The line names the place and quotes its dish sentence verbatim; it
// never claims open-now (the trip is future-dated, so "open now" would
// be wrong for that day) and never claims a place fits a diet —
// Wikivoyage does not verify dietary safety, so unknowns stay unknown.
import type { TonightResult } from './food';

// The top place for the city, or null when the fetch found none — the
// day renders no food line rather than an invented restaurant.
export function foodLineForCity(food: TonightResult | null | undefined): string | null {
  const place = food?.places?.[0];
  if (!place) return null;
  const main = place.dish ? `${place.name} — ${place.dish}` : place.name;
  return place.priceBand ? `${main} · ${place.priceBand}` : main;
}
