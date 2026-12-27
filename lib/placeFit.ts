// Is this place in this city, and does this meal name a restaurant? (Dec
// 19, 2026: a Makkah day held Red Sea Mall and a Jeddah Al Baik, and food
// entries said "Stone crab in South Beach" without saying where.)
import { normPlace } from './normPlace';
import { kmBetween, type CityFood, type TripStop } from './tripPlan';

const NEAR_KM = 40;
const same = (a: string, b: string) => {
  const [x, y] = [normPlace(a), normPlace(b)];
  return Boolean(x && y && (x === y || ` ${x} `.includes(` ${y} `) || ` ${y} `.includes(` ${x} `)));
};

/** The stop a point lies in, when it lies in one. */
export function stopNear<T extends TripStop>(stops: T[], at: { lat?: number | null; lng?: number | null }): T | null {
  if (typeof at.lat !== 'number' || typeof at.lng !== 'number') return null;
  const p = { lat: at.lat, lng: at.lng };
  const near = stops.map((s) => ({ s, km: kmBetween(p, s) })).sort((a, b) => a.km - b.km)[0];
  return near && near.km <= NEAR_KM ? near.s : null;
}

type Placed = { title: string; place?: string | null; city?: string | null; lat?: number | null; lng?: number | null };
/**
 * The stop a thing to do or eat belongs to: where its point lies, else the
 * one stop its own name says ("Al Baik, Jeddah"), else the city it was
 * given, else the city whose food list has it. Null when nothing says.
 */
export function stopOf(stops: TripStop[], x: Placed, food: CityFood[] = []): string | null {
  const near = stopNear(stops, x);
  if (near) return near.city;
  const text = ` ${normPlace(`${x.place ?? ''} ${x.title}`)} `;
  const names = [...new Set(stops.map((s) => s.city))].filter((c) => normPlace(c) && text.includes(` ${normPlace(c)} `));
  // "Miami Beach" says Miami Beach, not also Miami.
  const said = names.filter((c) => !names.some((o) => o !== c && normPlace(o).includes(normPlace(c))));
  if (said.length === 1) return said[0];
  const given = x.city ? stops.find((s) => same(s.city, x.city as string)) : undefined;
  if (given) return given.city;
  const list = food.find((f) => f.restaurants.some((r) => normPlace(r.name).length > 3 && text.includes(` ${normPlace(r.name)} `)));
  return (list && stops.find((s) => same(s.city, list.city))?.city) ?? null;
}

const MEAL = /\b(breakfast|brunch|lunch|dinner|supper|snacks?|coffee|meals?|food|eat|eating|bites?|dining|drinks?|dessert|sandwich(es)?|plates?|tasting|menu)\b/i;
const PLAIN = new Set(
  'a an the at in on near by with and or of to for your our my local locals traditional typical classic casual fine family kids friendly quick early late light easy relaxed style street seafood cuban arabic arabian saudi italian french spanish american cuisine kitchen breakfast brunch lunch dinner supper snack snacks coffee meal meals food eat eating bite bites dining drink drinks dessert restaurant restaurants cafe cafes eatery eateries spot spots place places hotel resort beachfront waterfront seaside downtown old town city center centre area neighborhood neighbourhood district corniche park airport station mall court night evening morning tbd any somewhere nearby'.split(' ')
);
const plain = (x: string, city: string) => {
  const own = new Set(normPlace(city).split(' '));
  return normPlace(x).split(' ').every((w) => !w || PLAIN.has(w) || own.has(w));
};
const core = (x: string) => normPlace(x).replace(/\b(restaurant|cafe|bar|grill|market|the)\b/g, ' ').replace(/\s+/g, ' ').trim();
/** Something to do around food that is not one restaurant. */
const OUTING = /\b(tours?|class(es)?|workshop|cooking|markets?|souqs?|souks?|bazaar|picnic|food hall|vineyards?|winery|wineries)\b/i;

// Meal slots take places that serve a meal (review #23, Dec 27 2026: a
// Day 4 lunch was a liqueur bar). A drinks-only venue or a sight is not
// lunch or dinner unless the card also names a place to eat (a museum
// cafe, a tapas bar, a food market). "Lunch at …" alone doesn't count,
// since the model writes that on any card in a meal slot.
// "café" sits outside the \b group: é is not a word character, so a
// trailing \b never matches after it.
const EATS = /\bcaf[eé]s?(?![a-z])|\b(restaurants?|bistros?|brasserie|trattoria|osteria|taverna|tasca|tapas|petiscos|pizzeria|pizza|sushi|ramen|izakaya|noodles?|grill|steakhouse|kitchen|eatery|diner|bakery|deli|canteen|cantina|buffet|seafood|burgers?|food|market|dishes?|menu|tavern|gastropub|bar and grill|bar & grill)\b/i;
const DRINKS_ONLY = /\b(liqueurs?|ginjinha|cocktails?|speakeasy|pub crawl|night ?club|clubbing|brewery|distillery|wine tasting|rooftop bar|bars?)\b/i;
const SIGHT = /\b(museums?|galler(y|ies)|cathedral|church|basilica|chapel|monastery|convent|palace|castle|fortress|tower|viewpoint|miradouro|monument|gardens?|park|beach|bridge|temple|shrine|ruins)\b/i;

/** True when a meal-slot card is not somewhere to eat. */
export function notAMeal(label: string, place?: string | null, detail?: string | null): boolean {
  const named = `${label} ${place ?? ''}`;
  const all = `${named} ${detail ?? ''}`;
  if (EATS.test(all)) return false;
  return DRINKS_ONLY.test(all) || SIGHT.test(named);
}

/** The restaurant this card or line is about, or null when it names none. */
export function restaurantName(label: string, place: string | null | undefined, city = ''): string | null {
  const p = (place ?? '').split(/,| - | – /)[0].trim();
  // "Dinner in Little Havana" with the place "Little Havana" is an area.
  const area = p && new RegExp(`\\b(in|around|near|across) (the )?${normPlace(p)}\\b`).test(normPlace(label));
  if (p && !area && !plain(p, city) && !/\b(district|neighbou?rhood|quarter|area)$/i.test(p)) return p;
  const at = /\bat (?:the )?([A-Z].+)$/.exec(label)?.[1].split(/,| in /)[0].trim();
  if (at && !plain(at, city)) return at;
  if (p || MEAL.test(label) || /\b(in|near|around|by|with)\b/i.test(label) || plain(label, city)) return null;
  // No place given: a name is written as one ("Al Baik", "El Siboney").
  return label.split(/\s+/).every((w) => /^[A-Z0-9&'’]/.test(w) || w.length <= 3) ? label : null;
}

/** A food entry's title with its restaurant in it, or null: an entry that names none is left out. */
export function foodTitle(title: string, place: string | null | undefined, city = ''): string | null {
  const name = restaurantName(title, place, city);
  if (name) return core(name) && ` ${normPlace(title)} `.includes(` ${core(name)} `) ? title : MEAL.test(title) && !/\b(in|at|near|around|by)\b/i.test(title) ? `${title} at ${name}` : name;
  return OUTING.test(`${title} ${place ?? ''}`) ? title : null;
}
