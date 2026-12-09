// Food-first Discover themes — Dec 6 weekly learning #2 (Dec 9,
// 2026). GetYourGuide's "Biteseeing" finding: 79% travel for food.
// The per-day food line already headlines the day cards; this is
// the Discover half — theme cards that seed the chat food-first.
//
// Every theme is one of FujinTrip's own packages (lib/packages.ts):
// route, nights, photo (verified pool via the package) and the
// per-traveler planning estimate all come from the package, never
// invented here. No restaurant, dish price, rating or review is
// claimed — the food content itself arrives in the plan from
// Wikivoyage (lib/dayFood.ts), quoted with its source.
import { packageFor, type Package } from './packages';

export type FoodTheme = {
  id: string;
  title: string;
  destination: string;
  stops: string[];
  nights: number;
  photo: string | null;
  perTraveler: number;
};

// The curation IS this list (like the featured shelf): routes where
// eating is the headline act. A destination the planner cannot
// price drops out — a theme never shows an invented price.
const FOOD_THEME_DESTINATIONS = ['Italy', 'Thailand', 'Japan', 'Spain', 'Morocco', 'Mexico'];

export function foodThemes(): FoodTheme[] {
  return FOOD_THEME_DESTINATIONS.map((destination) => {
    const pkg: Package | null = packageFor(destination);
    if (!pkg) return null;
    return {
      id: `food-${pkg.id}`,
      title: `Eat your way through ${destination}`,
      destination: pkg.destination,
      stops: pkg.stops,
      nights: pkg.nights,
      photo: pkg.photo,
      perTraveler: pkg.best.perTraveler,
    };
  }).filter((t): t is FoodTheme => t !== null);
}
