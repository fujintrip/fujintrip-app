import { priceDropsChatLine } from './priceDrops';
import { dealVeracityExplainer } from './dealVeracity';

export type PlanOption = { name: string; total: number; flight: number; hotel: number; car: number; activities: number; note: string };
export type DayPlan = { day: number; title: string; morning: string; afternoon: string; evening: string; transport: string; stay: string };
export type Plan = { destination: string; travelers: number; options: PlanOption[]; days: DayPlan[]; tips: string[]; liked: string[]; notLiked: string[] };

const BASE: Record<string, number> = {
  Kyoto: 1950,
  // Bali was $1,250 — the same per-traveler total as the 9-night
  // Thailand route — for a 2-night single-place trip (UX direction,
  // Nov 21 2026 — round 2, P1-3). Two different trips must not show
  // the same total: corrected to $950, in line with the other short
  // trips (Tacoma $920, St. George $780) and below the 9-night
  // Thailand route. A planning-estimate table correction, not a live
  // price.
  Bali: 950,
  Santorini: 2100,
  'St. George': 780,
  Tacoma: 920,
  Hilo: 1450,
  // Per-route bases, approved by the user Nov 12, 2026 (as drafted in
  // files/discovery-route-prices-proposal.md). These are planning-estimate
  // bases, not live quotes — they give each discovery-map route its own
  // bubble instead of the old $1,500 default ($3,000 for 2 travelers).
  // Keys must match the COUNTRY_ROUTES display names exactly.
  Europe: 2200,
  'Central Europe': 1800,
  Portugal: 1450,
  Egypt: 1200,
  Japan: 2200,
  Italy: 1750,
  France: 1900,
  Spain: 1550,
  Greece: 1750,
  Thailand: 1250,
  'Southeast Asia': 1300,
  Turkey: 1350,
  Morocco: 1150,
  India: 1150,
  UK: 1900,
  Mexico: 1350,
  USA: 2000,
};

// Destinations the planner has real tier totals for (used by the live AI
// route to build its price table — single source of truth, no invented prices).
export const KNOWN_DESTINATIONS = Object.keys(BASE);

// Each option's legs are rounded independently, so their sum can drift a
// few dollars from the total. Nudge the largest leg so legs always add up
// exactly — the plan cards, the comparison section and the AI price table
// must never disagree.
function fixLegs(o: PlanOption): PlanOption {
  const sum = o.flight + o.hotel + o.car + o.activities;
  const diff = o.total - sum;
  if (diff === 0) return o;
  const keys: Array<'flight' | 'hotel' | 'car' | 'activities'> = ['flight', 'hotel', 'car', 'activities'];
  keys.sort((a, b) => o[b] - o[a]);
  return { ...o, [keys[0]]: o[keys[0]] + diff };
}

// Child fares (IATA standard, international — competitor learning,
// Nov 11): under-2s fly at ~10% of the adult fare (free on your lap
// domestically), ages 2–11 at 75%, 12+ at the adult fare. Age is the age
// ON THE TRAVEL DATE. Only the FLIGHT leg is child-priced — hotels, cars
// and activities still price per traveler (kids share rooms and ride in
// the same car), so the flight is where the family saving lives.
// "Total ÷ travelers" overcharges families: 2 adults + 2 kids (4, 7)
// should price flights at 2× adult + 2× 0.75× adult, not 4× adult.
export type Party = { kids?: number[]; kidsUnknown?: number };

export function childFareFactor(age: number): number {
  if (age < 2) return 0.1;
  if (age <= 11) return 0.75;
  return 1;
}

// Adult-equivalents for the flight leg: each adult at 1, each kid at the
// child-fare factor for their age, kids whose ages are unknown at 0.75
// (the 2–11 band — the reply says so). No kids → the traveler count.
export function flightPassengerFactor(travelers: number, party?: Party): number {
  const ages = (party?.kids ?? []).filter((a) => a >= 0 && a <= 17).slice(0, 6);
  const unknown = Math.max(0, Math.min(6, party?.kidsUnknown ?? 0));
  const adults = Math.max(0, travelers - ages.length - unknown);
  return adults + ages.reduce((s, a) => s + childFareFactor(a), 0) + unknown * 0.75;
}

// Fare classes (Kayak Fee Assistant pattern; FTC rule 12 May 2025: the
// most prominent price must be the true total). Every flight leg carries
// its fare-class line: what is included and what is NOT, so a cheap fare
// can never fool the traveler into thinking a bag is included when it
// is not. The bag fee is the airline's own — it is confirmed at booking
// and FujinTrip adds no markup on bags. The planner's legs are estimates,
// so the line states the inclusions as the tier's definition, never a
// price we have not seen; the live Duffel fares carry the real included
// baggage from the offer (see lib/duffel.ts).
export type FareClass = { name: string; includes: string[]; excludes: string[]; bagNote: string };
export const FARE_CLASSES: FareClass[] = [
  {
    name: 'Basic Economy',
    includes: ['Carry-on only'],
    excludes: ['No checked bag', 'No seat choice', 'No changes'],
    bagNote: 'Add a checked bag: the airline charges its own bag fee at booking, confirmed before you pay — FujinTrip adds no markup on bags.',
  },
  {
    name: 'Standard Economy',
    includes: ['1 checked bag', 'Seat choice'],
    excludes: ['Changes for a fee'],
    bagNote: '1 checked bag and seat choice included.',
  },
  {
    name: 'Flexible Economy',
    includes: ['2 checked bags', 'Seat choice', 'Free changes'],
    excludes: [],
    bagNote: '2 checked bags, seat choice and free changes included.',
  },
];

export function fareClassForTier(tier: number): FareClass {
  return FARE_CLASSES[Math.min(2, Math.max(0, tier))] ?? FARE_CLASSES[1];
}

// The one-line fare-class text for a leg: inclusions, exclusions, bag
// note. This is what a Basic Economy total actually costs.
export function fareClassLine(tier: number): string {
  const c = fareClassForTier(tier);
  const inc = c.includes.join(', ');
  const exc = c.excludes.length ? `; ${c.excludes.join(', ')}` : '';
  return `${c.name}: ${inc}${exc}. ${c.bagNote}`;
}

// The all-in flight total: the flight leg + FujinTrip's service fee for
// the flight order (shown separately at checkout, never hidden in the
// fare). "This is the total you pay" — the fee line is what keeps the
// site's no-hidden-margin promise honest.
export function allInFlightLine(flightLeg: number): string {
  const fee = serviceFee(flightLeg);
  return `Flight $${flightLeg.toLocaleString()} + service fee $${fee.toLocaleString()} (per flight order, shown separately at checkout) = $${(flightLeg + fee).toLocaleString()} all-in — that is the total you pay for the flights.`;
}

/** True when the planner has its own base figure for this destination
 *  (otherwise buildPlan uses its general default). */
export function hasOwnPlannerFigure(destination: string): boolean {
  return Object.prototype.hasOwnProperty.call(BASE, destination);
}

export function buildPlan(destination: string, travelers: number, days = 3, party?: Party): Plan {
  const base = BASE[destination] ?? 1500;
  // The flight leg prices by adult-equivalents (child fares above); the
  // other legs still price per traveler. The total is the all-adult total
  // minus the flight saving, so a no-kids trip keeps its exact old total
  // and a family trip drops by exactly the child-fare saving.
  const flightFactor = flightPassengerFactor(travelers, party);
  const per = (f: number) => Math.round(base * f * travelers);
  const perFlight = (f: number) => Math.round(base * f * flightFactor);
  const flightSaving = (f: number) => per(f) - perFlight(f);
  const options: PlanOption[] = [
    { name: 'Cheapest', total: per(0.64) - flightSaving(0.28), flight: perFlight(0.28), hotel: per(0.22), car: per(0.05), activities: per(0.09), note: 'Budget stays, off-peak flights, free activities first.' },
    { name: 'Best value', total: per(1) - flightSaving(0.42), flight: perFlight(0.42), hotel: per(0.33), car: per(0.08), activities: per(0.17), note: 'Our pick — comfort where it matters, savings where it doesn’t.' },
    { name: 'Premium', total: per(1.64) - flightSaving(0.6), flight: perFlight(0.6), hotel: per(0.62), car: per(0.14), activities: per(0.28), note: 'Top stays, direct flights, private guides.' },
  ].map(fixLegs);
  const dayTitles = ['Arrive & settle in', 'The big day', 'Slow morning, local flavour'];
  // Day copy (UX direction, Nov 21 2026 — round 2, P0-6a): every day
  // reads differently. buildPlan used to write ONE generic morning /
  // afternoon / evening line for every day, so the Trip-of-the-week
  // preview showed Days 1–3 with the same text. Each day now names
  // its own stop city — from the night distribution, so a route's
  // days follow the route — and its own beat: arrive, the big day,
  // slow down, then explore. A single place names the place itself.
  // Nothing here names a specific attraction: the copy stays generic,
  // only the city and the day's beat change.
  const nightPlan = distributeNights(routeKeyForDestination(destination), days);
  const cityForDay = (dayIndex: number): string => {
    let remaining = dayIndex;
    for (const s of nightPlan) {
      if (remaining < s.nights) return s.city;
      remaining -= s.nights;
    }
    return nightPlan.length ? nightPlan[nightPlan.length - 1].city : destination;
  };
  const planDays: DayPlan[] = Array.from({ length: days }, (_, i) => {
    const city = cityForDay(i);
    const beat =
      i === 0
        ? {
            morning: `Arrive in ${city} — settle in at your stay, then a first walk around the neighborhood.`,
            afternoon: `A gentle first look at ${city}: the main square and a local café.`,
            evening: `Dinner at a well-reviewed local spot in ${city}, then an early night.`,
          }
        : i === 1
          ? {
              morning: `The main sight of ${city} before the crowds, then a local café.`,
              afternoon: `Guided walk or activity in ${city}, with time to wander.`,
              evening: `Dinner at a well-reviewed local spot in ${city}, then a quiet evening walk.`,
            }
          : i === 2
            ? {
                morning: `Slow morning in ${city} — a market or a local breakfast, no rush.`,
                afternoon: `A quieter corner of ${city} — a park, a museum, or a local workshop.`,
                evening: `Dinner at a well-reviewed local spot in ${city}, then a quiet evening walk.`,
              }
            : {
                // Day 4 onward rotates through four beats and names
                // the day number, so a 9- or 14-night plan never
                // repeats a day's copy — the same defect the preview
                // showed, one day later.
                morning: `Day ${i + 1} in ${city}: ${['the sights you have not seen yet, at your own pace', 'a neighborhood you have not walked yet', 'slow down — revisit a favorite, or find a new café', 'the trip’s own rhythm by now'][(i - 3) % 4]}.`,
                afternoon: ['More of ' + city + ': a guided walk, a museum, or time to wander.', 'A local experience in ' + city + ' — a class, a market, or a viewpoint.', 'Free time in ' + city + ': shop, rest, or take a short day trip.', 'The last corners of ' + city + ' on your list, at your own pace.'][(i - 3) % 4],
                evening: ['Dinner somewhere new in ' + city + ', then a quiet evening walk.', 'Dinner at a place the locals queue for in ' + city + '.', 'A relaxed dinner in ' + city + ', then an early night.', 'Dinner somewhere new in ' + city + ', then a quiet evening walk.'][(i - 3) % 4],
              };
    return {
      day: i + 1,
      title: dayTitles[i] ?? `Explore ${destination}`,
      ...beat,
      transport: i === 0 ? 'Airport transfer included in the plan' : 'Local bus / rental car — cheapest option shown first.',
      stay: 'Stay picked for location and reviews, not just price.',
    };
  });
  return {
    destination, travelers, options, days: planDays,
    tips: ['Book the flight + hotel together — that’s where most of the saving comes from.', 'Travel midweek when you can; weekend flights cost more for the same seat.', 'Check the hotel’s own website before booking — sometimes it’s cheaper, and we link it.'],
    liked: ['One plan, not seven tabs', 'Clear Cheapest / Best value / Premium choices', 'One booking with FujinTrip — no bouncing between sites'],
    notLiked: ['Live prices need a connected supplier — these are planning estimates for now'],
  };
}

export type TripComparison = {
  destination: string;
  travelers: number;
  best: PlanOption;
  separate: { total: number; flight: number; hotel: number; car: number; activities: number };
  save: number;
  savePercent: number;
};

// Price comparison from the planner — single source of truth for the
// homepage section, the plan cards and the live AI price table.
// "Booking each leg separately" costs about 13% more than the FujinTrip
// Best value plan: each separate leg is the Best value leg / 0.87,
// rounded, then adjusted so the legs sum exactly to the separate total.
// No numbers are invented — everything derives from buildPlan().
// Kyoto, 2 travelers: Best value $3,900 vs separately $4,483, save $583 (~13%).
export function comparisonFor(destination: string, travelers: number, party?: Party): TripComparison {
  const best = buildPlan(destination, travelers, 3, party).options[1];
  const separateTotal = Math.round(best.total / 0.87);
  const legs = [
    { key: 'flight' as const, value: Math.round(best.flight / 0.87) },
    { key: 'hotel' as const, value: Math.round(best.hotel / 0.87) },
    { key: 'car' as const, value: Math.round(best.car / 0.87) },
    { key: 'activities' as const, value: Math.round(best.activities / 0.87) },
  ];
  const diff = separateTotal - legs.reduce((s, l) => s + l.value, 0);
  if (diff !== 0) {
    const biggest = legs.reduce((a, b) => (b.value > a.value ? b : a));
    biggest.value += diff;
  }
  const separate = {
    total: separateTotal,
    flight: legs[0].value,
    hotel: legs[1].value,
    car: legs[2].value,
    activities: legs[3].value,
  };
  const save = separateTotal - best.total;
  return {
    destination,
    travelers,
    best,
    separate,
    save,
    savePercent: Math.round((save / separateTotal) * 100),
  };
}

// Duffel flight service fee — DECIDED by the user Nov 11, 2026 (tiered
// flat fee, option C of the margin model). Charged per flight ORDER (not
// per passenger) on top of the airline fare, and must always be shown
// separately at checkout ("Fare $300 at cost + service $35"), never
// hidden inside the fare — that is what keeps the site's promise honest.
// Duffel itself pays no percentage: FujinTrip pays Duffel $3 per
// confirmed order + 1% Managed Content in live mode + ~2.9% card
// processing, so a % markup alone loses money (3% on $300 = $9 fee vs
// ~$15 costs). The checkout flow (not built yet) calls this to price the
// fee; the planner's trip totals stay fare-only.
export function serviceFee(orderFareTotal: number): number {
  if (orderFareTotal < 250) return 19;
  if (orderFareTotal <= 800) return 35;
  return 49;
}

// Travel-only guardrail (same limit as the live AI system prompt).
// Fujin AI answers only about travel and trip planning. Anything with no
// travel signal gets a short decline and a redirect, never a plan.
const TRAVEL_WORDS = [
  'travel', 'trip', 'flight', 'fly', 'hotel', 'stay', 'holiday', 'vacation',
  'tour', 'cruise', 'car', 'rental', 'bus', 'taxi', 'transfer', 'sightsee',
  'beach', 'island', 'mountain', 'hike', 'surf', 'culture', 'visit', 'plan',
  'book', 'booking', 'destination', 'airport', 'passport', 'visa', 'itinerary',
  'resort', 'getaway', 'honeymoon', 'adventure', 'relax', 'explore', 'food',
  'go to', 'going to',
  // Deal questions are travel too (competitor learning, Nov 29, 2026):
  // "is this flight deal real?" is a prices-and-booking question, and
  // the fallback's DEALS branch answers it. "Sale" also matches
  // "wholesale" — wholesale fares are travel, so that is fine.
  'deal', 'sale', 'discount', 'black friday', 'travel tuesday', 'cyber monday',
  // "Go to" is how travelers most often name a destination ("i want to
  // go to zanzibar") — without it, an unknown place gets declined as
  // off-topic instead of asked about honestly (Nov 11).
  // Food questions are travel (same scope as the live AI prompt) — this
  // matters for on-trip mode, where "where should I eat tonight?" must
  // reach the plan, not a decline.
  'eat', 'eating', 'restaurant', 'dinner', 'lunch', 'cuisine', 'dish',
  'traveler', 'travelers', 'traveller', 'travellers', 'adult', 'adults',
  'person', 'people', 'family', 'kid', 'kids', 'child', 'children',
  'weekend', 'road trip', 'staycation',
];

// Country route map — the fallback's recommend rule. When the traveler
// names a country (or the conversation history names one), propose a
// concrete route through it instead of asking "which city?" again.
// Each route is 1–3 warm sentences with real places and transport/stay
// guidance. Prices come from the planner (Other-destinations row, base
// 1500) via optionsLine() — never invented here. A proposal is a
// suggestion the traveler can change, never a silent default. Exported
// so the extract module can match country names to their routes.
export const COUNTRY_ROUTES: Record<string, { display: string; route: string }> = {
  europe: {
    display: 'Europe',
    route:
      'Lisbon (Portugal) → Madrid → Barcelona (Spain) → Paris (France) → Rome (Italy) → Athens (Greece): five countries, great food at every stop. Fly between cities on low-cost carriers (Ryanair, easyJet, Wizz Air) — that’s where the budget wins. Stay in hostels and family guesthouses, and get around by metro, tram and bus — a day pass beats taxis every time.',
  },
  egypt: {
    display: 'Egypt',
    route:
      'Cairo (Pyramids of Giza, the Egyptian Museum) → Luxor (Valley of the Kings, Karnak Temple) → Aswan (Philae Temple, a felucca ride on the Nile) → Sharm El Sheikh (Red Sea snorkeling). Travel between cities by overnight sleeper train or a short domestic flight, and stay in family-run guesthouses and mid-range hotels near the sights.',
  },
  japan: {
    display: 'Japan',
    route:
      'Tokyo (Shibuya, Tsukiji outer market) → Kyoto (Fushimi Inari shrine, Arashiyama bamboo grove) → Osaka (Dotonbori street food, the castle). Take the bullet train between cities with a JR Pass, use metro day passes inside them, and stay in business hotels and ryokan guesthouses.',
  },
  italy: {
    display: 'Italy',
    route:
      'Rome (Colosseum, Trastevere trattorias) → Florence (Uffizi, a Tuscan day trip) → Venice (canals, cicchetti bars). High-speed trains link the cities, buses and the metro cover Rome, and family-run B&Bs and small hotels keep it affordable.',
  },
  france: {
    display: 'France',
    route:
      'Paris (Eiffel Tower, the Marais, morning markets) → the Loire Valley châteaux → Nice and the Côte d’Azur. TGV trains between cities, a Métro day pass in Paris, and small hotels and guesthouses instead of big chains.',
  },
  spain: {
    display: 'Spain',
    route:
      'Barcelona (Sagrada Família, Gothic Quarter tapas) → Seville (Alcázar, flamenco) → Madrid (Prado, Retiro Park). AVE high-speed trains between cities, metro and bus day passes inside them, and hostels and family guesthouses to stay in.',
  },
  greece: {
    display: 'Greece',
    route:
      'Athens (Acropolis, Plaka tavernas) → Santorini (Oia sunset, the caldera) → Crete (Knossos, the beaches). Ferries link the islands, the metro covers Athens, and family-run pensions and small hotels keep the stay affordable.',
  },
  thailand: {
    display: 'Thailand',
    route:
      'Bangkok (Grand Palace, floating markets, street food) → Chiang Mai (temples, night bazaar) → Krabi (islands, long-tail boats). Take the overnight sleeper train to Chiang Mai, tuk-tuks and the metro in Bangkok, and stay in guesthouses and small hotels.',
  },
  southeastasia: {
    display: 'Southeast Asia',
    route:
      'Bangkok (Grand Palace, floating markets, street food) → Siem Reap (Angkor Wat sunrise, the temples) → Hanoi (Old Quarter, pho, Hoan Kiem Lake). Fly between cities on short domestic flights, and stay in social hostels and guesthouses — the best value and the most local way to travel.',
  },
  turkey: {
    display: 'Turkey',
    route:
      'Istanbul (Hagia Sophia, Grand Bazaar) → Cappadocia (hot-air balloons, cave hotels) → Antalya (the Turquoise Coast). Domestic flights between cities, the tram in Istanbul, and cave hotels and family pensions to stay in.',
  },
  morocco: {
    display: 'Morocco',
    route:
      'Marrakech (Jemaa el-Fnaa, the souks) → the Atlas Mountains → Fes (the medina, the tanneries) → Chefchaouen (the blue city). Trains and shared taxis between cities, and riads and guesthouses — the best value and the most local way to stay.',
  },
  india: {
    display: 'India',
    route:
      'Delhi (Old Delhi food walk, Red Fort) → Agra (Taj Mahal at sunrise) → Jaipur (the Pink City, Amber Fort) — the Golden Triangle. Trains and private drivers between cities, the metro in Delhi, and heritage guesthouses and family hotels to stay in.',
  },
  portugal: {
    display: 'Portugal',
    route:
      'Lisbon (Alfama, tram 28, pastéis de nata) → Porto (Douro wine, the riverside) → Sintra (fairytale palaces). Trains between cities, metro and tram day passes inside them, and hostels and family guesthouses to stay in.',
  },
  uk: {
    display: 'UK',
    route:
      'London (the Tower, Borough Market, the West End) → Bath (Roman Baths, Georgian streets) → Edinburgh (the Castle, the Royal Mile). Trains between cities, a Tube day pass in London, and hostels and small hotels to stay in.',
  },
  mexico: {
    display: 'Mexico',
    route:
      'Mexico City (Zócalo, Frida Kahlo Museum, street tacos) → Oaxaca (markets, mezcal) → Tulum (Mayan ruins, cenotes). Domestic flights or ADO buses between cities, the metro in Mexico City, and guesthouses and boutique hotels to stay in.',
  },
  usa: {
    display: 'USA',
    route:
      'New York (Central Park, food from every corner of the world) → San Francisco (the Bay, cable cars) → Los Angeles (beaches, studios). Domestic flights between cities, the subway in New York, and motels and budget hotels to keep the stay affordable.',
  },
  centraleurope: {
    display: 'Central Europe',
    route:
      'Prague (Old Town, Prague Castle) → Vienna (Schönbrunn Palace, coffee houses) → Budapest (thermal baths, ruin bars, the Danube). Trains between cities (Prague → Vienna about 4 hours, Vienna → Budapest about 2.5), metro and tram day passes inside them, and social hostels and family guesthouses to stay in.',
  },
};

// Aliases that point at a route-map key (checked the same way as the key).
const COUNTRY_ALIASES: Record<string, string> = {
  england: 'uk',
  britain: 'uk',
  'united states': 'usa',
  america: 'usa',
  'united kingdom': 'uk',
  'central europe': 'centraleurope',
  'eastern europe': 'centraleurope',
  'southeast asia': 'southeastasia',
  'south east asia': 'southeastasia',
};

// Well-known cities — the traveler names a city, not a country, and the
// fallback must not ask "which city?" when one was already given (Nov 10
// overnight campaign: "book a flight to paris" looped on the ask). Each
// city maps to its country's route; the destination stays the city the
// traveler named.
const CITY_TO_COUNTRY: Record<string, { country: string; display: string }> = {
  paris: { country: 'france', display: 'Paris' },
  rome: { country: 'italy', display: 'Rome' },
  london: { country: 'uk', display: 'London' },
  tokyo: { country: 'japan', display: 'Tokyo' },
  kyoto: { country: 'japan', display: 'Kyoto' },
  bangkok: { country: 'thailand', display: 'Bangkok' },
  cairo: { country: 'egypt', display: 'Cairo' },
  barcelona: { country: 'spain', display: 'Barcelona' },
  madrid: { country: 'spain', display: 'Madrid' },
  athens: { country: 'greece', display: 'Athens' },
  lisbon: { country: 'portugal', display: 'Lisbon' },
  istanbul: { country: 'turkey', display: 'Istanbul' },
  marrakech: { country: 'morocco', display: 'Marrakech' },
  delhi: { country: 'india', display: 'Delhi' },
  mumbai: { country: 'india', display: 'Mumbai' },
  'mexico city': { country: 'mexico', display: 'Mexico City' },
  'new york': { country: 'usa', display: 'New York' },
  'los angeles': { country: 'usa', display: 'Los Angeles' },
  'san francisco': { country: 'usa', display: 'San Francisco' },
  venice: { country: 'italy', display: 'Venice' },
  florence: { country: 'italy', display: 'Florence' },
  seville: { country: 'spain', display: 'Seville' },
  osaka: { country: 'japan', display: 'Osaka' },
  luxor: { country: 'egypt', display: 'Luxor' },
  aswan: { country: 'egypt', display: 'Aswan' },
  'sharm el sheikh': { country: 'egypt', display: 'Sharm El Sheikh' },
  prague: { country: 'centraleurope', display: 'Prague' },
  vienna: { country: 'centraleurope', display: 'Vienna' },
  budapest: { country: 'centraleurope', display: 'Budapest' },
  porto: { country: 'portugal', display: 'Porto' },
  sintra: { country: 'portugal', display: 'Sintra' },
};

// Route stops for the trip card (Layla-style): the cities of each route in
// order, with a weight that sets how the nights are shared. The weights
// are the trip card's shape — e.g. Central Europe 4/3/6 nights over
// 13 nights matches the 14-day Layla-style flow exactly. Nights are
// distributed from the trip length (see distributeNights), never invented
// per city. A route key with no stops here renders as a single-city card.
export const ROUTE_STOPS: Record<string, Array<{ city: string; country: string; weight: number }>> = {
  europe: [
    { city: 'Lisbon', country: 'Portugal', weight: 3 },
    { city: 'Madrid', country: 'Spain', weight: 2 },
    { city: 'Barcelona', country: 'Spain', weight: 2 },
    { city: 'Paris', country: 'France', weight: 3 },
    { city: 'Rome', country: 'Italy', weight: 3 },
    { city: 'Athens', country: 'Greece', weight: 2 },
  ],
  centraleurope: [
    { city: 'Prague', country: 'Czech Republic', weight: 4 },
    { city: 'Vienna', country: 'Austria', weight: 3 },
    { city: 'Budapest', country: 'Hungary', weight: 6 },
  ],
  portugal: [
    { city: 'Lisbon', country: 'Portugal', weight: 4 },
    { city: 'Porto', country: 'Portugal', weight: 3 },
    { city: 'Sintra', country: 'Portugal', weight: 2 },
  ],
  egypt: [
    { city: 'Cairo', country: 'Egypt', weight: 3 },
    { city: 'Luxor', country: 'Egypt', weight: 3 },
    { city: 'Aswan', country: 'Egypt', weight: 2 },
    { city: 'Sharm El Sheikh', country: 'Egypt', weight: 3 },
  ],
  japan: [
    { city: 'Tokyo', country: 'Japan', weight: 3 },
    { city: 'Kyoto', country: 'Japan', weight: 4 },
    { city: 'Osaka', country: 'Japan', weight: 2 },
  ],
  italy: [
    { city: 'Rome', country: 'Italy', weight: 4 },
    { city: 'Florence', country: 'Italy', weight: 3 },
    { city: 'Venice', country: 'Italy', weight: 3 },
  ],
  france: [
    { city: 'Paris', country: 'France', weight: 4 },
    { city: 'Loire Valley', country: 'France', weight: 2 },
    { city: 'Nice', country: 'France', weight: 3 },
  ],
  spain: [
    { city: 'Barcelona', country: 'Spain', weight: 3 },
    { city: 'Seville', country: 'Spain', weight: 3 },
    { city: 'Madrid', country: 'Spain', weight: 3 },
  ],
  greece: [
    { city: 'Athens', country: 'Greece', weight: 3 },
    { city: 'Santorini', country: 'Greece', weight: 3 },
    { city: 'Crete', country: 'Greece', weight: 3 },
  ],
  thailand: [
    { city: 'Bangkok', country: 'Thailand', weight: 3 },
    { city: 'Chiang Mai', country: 'Thailand', weight: 3 },
    { city: 'Krabi', country: 'Thailand', weight: 3 },
  ],
  // Warm winter escape (Nov 11): the route the AI recommends for "warm,
  // culture, safe, food, surprise me" — Bangkok 4 / Siem Reap 3 / Hanoi
  // 7 nights over a 15-day trip, matching the sketch the AI gives.
  southeastasia: [
    { city: 'Bangkok', country: 'Thailand', weight: 4 },
    { city: 'Siem Reap', country: 'Cambodia', weight: 3 },
    { city: 'Hanoi', country: 'Vietnam', weight: 8 },
  ],
  turkey: [
    { city: 'Istanbul', country: 'Turkey', weight: 4 },
    { city: 'Cappadocia', country: 'Turkey', weight: 3 },
    { city: 'Antalya', country: 'Turkey', weight: 3 },
  ],
  morocco: [
    { city: 'Marrakech', country: 'Morocco', weight: 3 },
    { city: 'Fes', country: 'Morocco', weight: 3 },
    { city: 'Chefchaouen', country: 'Morocco', weight: 2 },
  ],
  india: [
    { city: 'Delhi', country: 'India', weight: 3 },
    { city: 'Agra', country: 'India', weight: 2 },
    { city: 'Jaipur', country: 'India', weight: 3 },
  ],
  uk: [
    { city: 'London', country: 'United Kingdom', weight: 4 },
    { city: 'Bath', country: 'United Kingdom', weight: 2 },
    { city: 'Edinburgh', country: 'United Kingdom', weight: 3 },
  ],
  mexico: [
    { city: 'Mexico City', country: 'Mexico', weight: 4 },
    { city: 'Oaxaca', country: 'Mexico', weight: 3 },
    { city: 'Tulum', country: 'Mexico', weight: 3 },
  ],
  usa: [
    { city: 'New York', country: 'USA', weight: 3 },
    { city: 'San Francisco', country: 'USA', weight: 3 },
    { city: 'Los Angeles', country: 'USA', weight: 3 },
  ],
};

// The trip's day count — ONE source of truth (plan-mismatch fix,
// Nov 13, 2026). The traveler states a length ("14 days", "a week")
// or the trip has no length yet: every consumer (preview card, built
// card, Trip Summary, panel edits, weather check, plan share, and the
// fallback's own summary/revision math) reads this helper, so the
// summary and the built plan can never disagree on nights, dates or
// totals again. Before this, the preview and the summary assumed 14
// days while build() used 3 when the length was unknown — a Central
// Europe trip showed Prague 4n → Vienna 3n → Budapest 6n, Jan 4–17,
// then built a 3-day plan, Jan 4–6, 1 night per city, and the site's
// own feasibility audit flagged it. The 14-day default is kept: it is
// the preview's long-established default and the Layla-style flow's
// length. Clamped to buildTripCard's own 2–30 window, so the summary
// and the card agree even on an extreme stated length (1 day, 60 days).
export const DEFAULT_TRIP_DAYS = 14;
export function tripDays(durationDays?: number): number {
  const d = durationDays && durationDays > 0 ? durationDays : DEFAULT_TRIP_DAYS;
  return Math.min(30, Math.max(2, d));
}

// Share the trip's nights across the route stops by weight, so the nights
// always add up exactly to days - 1 (a 14-day trip is 13 nights). The
// longest stay absorbs the rounding difference.
export function distributeNights(
  routeKey: string,
  days: number
): Array<{ city: string; country: string; nights: number }> {
  const stops = ROUTE_STOPS[routeKey];
  if (!stops || !stops.length) return [];
  const totalNights = Math.max(stops.length, days - 1);
  const totalW = stops.reduce((s, x) => s + x.weight, 0);
  const nights = stops.map((x) => Math.max(1, Math.round((totalNights * x.weight) / totalW)));
  let diff = totalNights - nights.reduce((s, n) => s + n, 0);
  while (diff > 0) {
    const i = nights.indexOf(Math.max(...nights));
    nights[i] += 1;
    diff -= 1;
  }
  while (diff < 0) {
    const candidates = nights.map((n, i) => (n > 1 ? i : -1)).filter((i) => i >= 0);
    if (!candidates.length) break;
    const i = candidates.reduce((a, b) => (nights[a] >= nights[b] ? a : b));
    nights[i] -= 1;
    diff += 1;
  }
  return stops.map((x, idx) => ({ city: x.city, country: x.country, nights: nights[idx] }));
}

// --- In-chat plan revision (competitor learning, Nov 11: Layla) --------
// A revision is a change to the EXISTING trip — swap / drop / add a stop,
// reorder, slow down, give a city more time, or change the budget tier.
// It never changes the destination, origin or dates unless asked, and it
// never rebuilds the trip from scratch: the route stays the route, with
// the one change applied. Trip stickiness is sacred here — a revision
// message names cities INSIDE the route, so it must never be read as a
// destination change (that is exactly the route-flip bug).
export type RouteOverride = { cities: string[]; weights?: Record<string, number> };

export type Revision =
  | { type: 'swap'; from: string; to: string }
  | { type: 'remove'; city: string }
  | { type: 'add'; city: string }
  | { type: 'reorder'; city: string; before?: string; after?: string; toFront?: boolean }
  | { type: 'slow' }
  | { type: 'moreTime'; city: string }
  | { type: 'lessTime'; city: string }
  | { type: 'nights'; city: string; nights: number }
  | { type: 'tier'; tier: number }
  | { type: 'budget'; amount: number };

// Nights per stop for an explicit stop list (the revision's override),
// with weights: a city's original route weight when it had one, 3 by
// default. Same distribution rule as distributeNights, so the nights
// always add up to days - 1 and the longest stay absorbs the rounding.
export function distributeNightsForStops(
  stops: Array<{ city: string; country: string; weight: number }>,
  days: number
): Array<{ city: string; country: string; nights: number }> {
  if (!stops.length) return [];
  const totalNights = Math.max(stops.length, days - 1);
  const totalW = stops.reduce((s, x) => s + x.weight, 0);
  const nights = stops.map((x) => Math.max(1, Math.round((totalNights * x.weight) / totalW)));
  let diff = totalNights - nights.reduce((s, n) => s + n, 0);
  while (diff > 0) {
    const i = nights.indexOf(Math.max(...nights));
    nights[i] += 1;
    diff -= 1;
  }
  while (diff < 0) {
    const candidates = nights.map((n, i) => (n > 1 ? i : -1)).filter((i) => i >= 0);
    if (!candidates.length) break;
    const i = candidates.reduce((a, b) => (nights[a] >= nights[b] ? a : b));
    nights[i] -= 1;
    diff += 1;
  }
  return stops.map((x, idx) => ({ city: x.city, country: x.country, nights: nights[idx] }));
}

// A city name resolved from a free-text fragment ("swap Vienna for
// Budapest" → "Budapest") — a route city only, never a country or a BASE
// destination like "Japan", which is not a stop you can swap in.
export function resolveCityName(fragment: string): string {
  const cityKey = findCity(fragment.toLowerCase());
  if (!cityKey) return '';
  return CITY_TO_COUNTRY[cityKey].display;
}

// The weighted stop list for a route, honoring a revision override:
// the override's cities in order, each with its original route weight
// when it had one (so a swap keeps the old stop's share of the nights),
// 3 by default — plus any weight override ("more time in Prague").
export function stopsForRoute(
  routeKey: string,
  override?: RouteOverride
): Array<{ city: string; country: string; weight: number }> {
  if (!override) return ROUTE_STOPS[routeKey] ?? [];
  const routeStops = ROUTE_STOPS[routeKey] ?? [];
  return override.cities.map((city) => {
    const known = routeStops.find((s) => s.city === city);
    return {
      city,
      country: known?.country ?? findCountryForCity(city) ?? '',
      weight: override.weights?.[city] ?? known?.weight ?? 3,
    };
  });
}

function findCountryForCity(city: string): string | null {
  for (const stops of Object.values(ROUTE_STOPS)) {
    const found = stops.find((s) => s.city === city);
    if (found) return found.country;
  }
  return null;
}

// Read a revision intent from the CURRENT message only — the message is
// the change; everything before it is the trip it changes. Returns null
// when the message is not a revision (a new destination, an answer to a
// question, a greeting), so normal flow is untouched.
export function parseRevision(text: string): Revision | null {
  const lower = text.toLowerCase();

  // Budget as a number — "change the budget to $2000" — is resolved to a
  // tier by the caller (the nearest tier total); here we only parse it.
  const budgetMatch = lower.match(/\b(?:change|set|make)?\s*(?:the|my)?\s*budget\s*(?:to|at|of)?\s*\$?\s*(\d{3,5})\b/);
  if (budgetMatch) return { type: 'budget', amount: parseInt(budgetMatch[1], 10) };

  // Tier changes — "make it cheaper", "upgrade to premium".
  if (/\bmake it cheaper\b|\bgo cheapest\b|\bcut the budget\b|\bcheapest (?:plan|tier|option)\b/.test(lower)) return { type: 'tier', tier: 0 };
  if (/\bupgrade\b|\bgo premium\b|\bpremium (?:plan|tier|option)\b|\bmake it nicer\b/.test(lower)) return { type: 'tier', tier: 2 };
  if (/\bbest value\b/.test(lower)) return { type: 'tier', tier: 1 };

  // Swap — "swap Vienna for Budapest", "replace Vienna with Budapest".
  const swapMatch = lower.match(/\b(?:swap|replace|switch|trade)\s+(.+?)\s+(?:for|with|to)\s+(.+)/);
  if (swapMatch) {
    const from = resolveCityName(swapMatch[1]);
    const to = resolveCityName(swapMatch[2]);
    if (from && to && from !== to) return { type: 'swap', from, to };
    if (from && to) return null;
    return null;
  }

  // Remove — "drop Athens", "remove Rome", "skip Vienna".
  const removeMatch = lower.match(/\b(?:drop|remove|skip|cut|delete)\s+(.+)/);
  if (removeMatch) {
    const city = resolveCityName(removeMatch[1]);
    if (city) return { type: 'remove', city };
  }

  // Add — "add Porto", "add a stop in Porto", "include Porto".
  const addMatch = lower.match(/\b(?:add|include)\s+(?:a stop (?:in|at)\s+|stops? (?:in|at)\s+|a visit to\s+)?(.+)/);
  if (addMatch) {
    const city = resolveCityName(addMatch[1]);
    if (city) return { type: 'add', city };
  }

  // Reorder — "Budapest before Vienna", "put Budapest first",
  // "move Vienna after Budapest".
  const beforeMatch = lower.match(/\b(.+?)\s+before\s+(.+)/);
  if (beforeMatch) {
    const city = resolveCityName(beforeMatch[1]);
    const before = resolveCityName(beforeMatch[2]);
    if (city && before && city !== before) return { type: 'reorder', city, before };
  }
  const afterMatch = lower.match(/\bmove\s+(.+?)\s+after\s+(.+)/);
  if (afterMatch) {
    const city = resolveCityName(afterMatch[1]);
    const after = resolveCityName(afterMatch[2]);
    if (city && after && city !== after) return { type: 'reorder', city, after };
  }
  const firstMatch = lower.match(/\bput\s+(.+?)\s+(?:first|at the start)\b|\bmove\s+(.+?)\s+(?:to the front|first)\b/);
  if (firstMatch) {
    const city = resolveCityName(firstMatch[1] ?? firstMatch[2] ?? '');
    if (city) return { type: 'reorder', city, toFront: true };
  }

  // Exact nights — "3 nights in Prague", "set Prague to 5 nights",
  // "Prague for 5 nights". The panel's +/- nights buttons send the same
  // revision, so a typed sentence and a tap do the same thing.
  const nightsForms: Array<{ city: string; nights: number }> = [];
  const nightsIn = lower.match(/\b(\d{1,2})\s*nights?\s+(?:in|at)\s+(.+)/);
  if (nightsIn) nightsForms.push({ city: resolveCityName(nightsIn[2]), nights: parseInt(nightsIn[1], 10) });
  const nightsSet = lower.match(/\b(?:give|set)\s+(.+?)\s+(?:to\s+)?(\d{1,2})\s*nights?\b/);
  if (nightsSet) nightsForms.push({ city: resolveCityName(nightsSet[1]), nights: parseInt(nightsSet[2], 10) });
  const nightsFor = lower.match(/\b(.+?)\s+for\s+(\d{1,2})\s*nights?\b/);
  if (nightsFor) nightsForms.push({ city: resolveCityName(nightsFor[1]), nights: parseInt(nightsFor[2], 10) });
  const nightsHit = nightsForms.find((f) => f.city && Number.isFinite(f.nights) && f.nights >= 1);
  if (nightsHit) return { type: 'nights', city: nightsHit.city, nights: nightsHit.nights };

  // More time — "more time in Prague", "an extra night in Prague".
  const moreMatch = lower.match(/\b(?:more time|an extra night|another night|extra (?:day|night))\s+(?:in|at)\s+(.+)/);
  if (moreMatch) {
    const city = resolveCityName(moreMatch[1]);
    if (city) return { type: 'moreTime', city };
  }

  // Less time — "one less night in Prague", "less time in Prague",
  // "Prague, one less night". The mirror of moreTime, for the panel's
  // - nights button and for a typed sentence.
  const lessMatch =
    lower.match(/\b(?:one less night|a night less|less time|one fewer night|fewer nights?)\s+(?:in|at)\s+(.+)/) ||
    lower.match(/\b(.+?)\s+(?:one less night|one fewer night)\b/);
  if (lessMatch) {
    const city = resolveCityName(lessMatch[2] ?? lessMatch[1] ?? '');
    if (city) return { type: 'lessTime', city };
  }

  // Slow down — "slow down", "fewer cities", "less rushed".
  if (/\bslow(?:er)?\s+down\b|\bslow(?:er)? pace\b|\bfewer cities\b|\bless rushed\b|\btoo (?:many|much) (?:cities|stops)\b/.test(lower)) {
    return { type: 'slow' };
  }

  return null;
}

// Set one stop to an exact night count (app-shell round: the trip
// panel's +/- nights buttons, and the "3 nights in Prague" sentence).
// The trip's total nights stay the same: the difference comes from — or
// goes to — the longest other stop, never below 1 night. The result is
// stored as weights equal to the final nights, so
// distributeNightsForStops reproduces them exactly
// (round(total * n / total) === n) — the panel, the trip card and the
// chat read the same numbers, and a later revision starts from the real
// distribution, not the route's default weights.
function setNightsExact(
  currentStops: Array<{ city: string; country: string; weight: number }>,
  days: number,
  city: string,
  nights: number
): { override: RouteOverride; note: string } | null {
  const currentCities = currentStops.map((s) => s.city);
  if (!currentCities.includes(city)) return null;
  const plan = distributeNightsForStops(currentStops, days);
  const total = plan.reduce((s, p) => s + p.nights, 0);
  const idx = plan.findIndex((p) => p.city === city);
  // Every other stop keeps at least 1 night.
  const maxForCity = total - (plan.length - 1);
  const target = Math.max(1, Math.min(nights, maxForCity));
  if (plan[idx].nights === target) return null;
  const final = plan.map((p) => p.nights);
  final[idx] = target;
  let diff = total - final.reduce((s, n) => s + n, 0);
  while (diff > 0) {
    const cands = final.map((n, i) => (i === idx ? -1 : i)).filter((i) => i >= 0);
    const i = cands.reduce((a, b) => (final[a] >= final[b] ? a : b));
    final[i] += 1;
    diff -= 1;
  }
  while (diff < 0) {
    const cands = final.map((n, i) => (i === idx || n <= 1 ? -1 : i)).filter((i) => i >= 0);
    if (!cands.length) break;
    const i = cands.reduce((a, b) => (final[a] >= final[b] ? a : b));
    final[i] -= 1;
    diff += 1;
  }
  const weights: Record<string, number> = {};
  plan.forEach((p, i) => {
    weights[p.city] = final[i];
  });
  const nightsLine = plan.map((p, i) => `${p.city} ${final[i]}n`).join(' · ');
  return {
    override: { cities: currentCities, weights },
    note: `${city} is now ${final[idx]} night${final[idx] > 1 ? 's' : ''} — ${nightsLine}.`,
  };
}

// Apply a revision to the current stop list. Returns the new override +
// a one-line note for the chat reply, or null when it cannot be applied
// honestly (unknown city, a city that is not on the route, a change that
// would leave the trip with no stops). The caller turns a null into a
// clarification question instead of inventing the change.
export function applyRevision(
  currentStops: Array<{ city: string; country: string; weight: number }>,
  revision: Revision,
  days: number
): { override: RouteOverride; note: string } | null {
  const currentCities = currentStops.map((s) => s.city);
  const list = (cities: string[]) => cities.join(' → ');
  switch (revision.type) {
    case 'swap': {
      if (!currentCities.includes(revision.from)) return null;
      if (currentCities.includes(revision.to)) return null;
      const cities = currentCities.map((c) => (c === revision.from ? revision.to : c));
      return { override: { cities }, note: `Swapped ${revision.from} for ${revision.to} — your route is now ${list(cities)}.` };
    }
    case 'remove': {
      if (!currentCities.includes(revision.city)) return null;
      if (currentCities.length < 2) return null;
      const cities = currentCities.filter((c) => c !== revision.city);
      return { override: { cities }, note: `Dropped ${revision.city} — your route is now ${list(cities)}.` };
    }
    case 'add': {
      if (currentCities.includes(revision.city)) return null;
      const cities = [...currentCities, revision.city];
      return { override: { cities }, note: `Added ${revision.city} at the end — your route is now ${list(cities)}.` };
    }
    case 'reorder': {
      if (!currentCities.includes(revision.city)) return null;
      const rest = currentCities.filter((c) => c !== revision.city);
      let cities: string[];
      if (revision.toFront) {
        cities = [revision.city, ...rest];
      } else if (revision.before && rest.includes(revision.before)) {
        const idx = rest.indexOf(revision.before);
        cities = [...rest.slice(0, idx), revision.city, ...rest.slice(idx)];
      } else if (revision.after && rest.includes(revision.after)) {
        const idx = rest.indexOf(revision.after);
        cities = [...rest.slice(0, idx + 1), revision.city, ...rest.slice(idx + 1)];
      } else {
        return null;
      }
      if (cities.join() === currentCities.join()) return null;
      return { override: { cities }, note: `Reordered — your route is now ${list(cities)}.` };
    }
    case 'slow': {
      if (currentCities.length < 3) return null;
      // Drop the stop with the fewest nights in the current distribution,
      // using the real route weights (Budapest holds 6 nights; Vienna 3).
      const plan = distributeNightsForStops(currentStops, days);
      const shortest = plan.reduce((a, b) => (a.nights <= b.nights ? a : b));
      const cities = currentCities.filter((c) => c !== shortest.city);
      return {
        override: { cities },
        note: `Slowed it down — dropped ${shortest.city} (the shortest stop) so the rest of the trip has more breathing room. Your route is now ${list(cities)}.`,
      };
    }
    case 'moreTime': {
      if (!currentCities.includes(revision.city)) return null;
      // A higher weight gives this city more nights when the nights are
      // redistributed; the other stops keep their weight.
      const maxW = Math.max(...currentStops.map((s) => s.weight));
      return {
        override: { cities: currentCities, weights: { [revision.city]: maxW + 3 } },
        note: `Gave ${revision.city} more time — it now gets the longest stay on the trip.`,
      };
    }
    case 'lessTime': {
      if (!currentCities.includes(revision.city)) return null;
      const plan = distributeNightsForStops(currentStops, days);
      const now = plan.find((p) => p.city === revision.city)?.nights ?? 0;
      if (now <= 1) return null;
      return setNightsExact(currentStops, days, revision.city, now - 1);
    }
    case 'nights': {
      return setNightsExact(currentStops, days, revision.city, revision.nights);
    }
    case 'tier':
    case 'budget':
      // These do not change the route; the caller applies the tier.
      return { override: { cities: currentCities }, note: '' };
  }
}

// --- On-trip disruption (competitor learning, Nov 11: TripIt Pro /
// Romie / Layla) ------------------------------------------------------
// A flight number from a free-text message ("my flight UAL123 was
// cancelled") — ICAO preferred, IATA accepted, 2–3 letters + digits.
export function parseFlightIdent(text: string): string {
  const m = text.toUpperCase().match(/\b([A-Z]{2,3}\d{1,4}[A-Z]?)\b/);
  return m ? m[1] : '';
}

// Is the current message a disruption report — a cancelled, delayed,
// missed or diverted flight — rather than a planning question?
export function isDisruptionMessage(text: string): boolean {
  return /\b(my flight|our flight|the flight|my plane|our plane)\b.{0,40}\b(cancel|cancelled|canceled|delay|delayed|missed|diverted)\b|\b(cancel|cancelled|canceled|delayed|missed|diverted)\b.{0,40}\b(flight|plane)\b|\bflight (was )?(cancelled|canceled|delayed|diverted)\b/i.test(
    text
  );
}

// Route key for a destination display name ('Europe' → 'europe',
// 'Central Europe' → 'centraleurope', 'Kyoto' → '' — a single city has
// no multi-stop route). Used by the trip card and the Trip Summary.
export function routeKeyForDestination(destination: string): string {
  const lower = destination.toLowerCase();
  const match = Object.entries(COUNTRY_ROUTES).find(
    ([, v]) => v.display.toLowerCase() === lower
  );
  return match ? match[0] : '';
}

// The route key for a well-known city's country ('Kyoto' → 'japan',
// 'Barcelona' → 'spain') — the best-time panel's fallback when a
// single destination has no route of its own (UX direction, Nov 21
// 2026 — round 2, P0-6c): Kyoto, Tokyo and Barcelona all showed the
// temperate default's "May — mild weather, before the summer crowds"
// instead of their own season.
export function countryRouteKeyForCity(city: string): string {
  return CITY_TO_COUNTRY[city.toLowerCase()]?.country ?? '';
}

// Month names, for the guided flow and the trip card's suggested dates.
export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

// Month of travel (1-12) from the conversation, or 0. Month names win
// over seasons ("this winter in january" is January, not winter);
// a bare season maps to its middle month (winter → January, spring →
// April, summer → July, autumn → October).
export function findMonth(text: string): number {
  const lower = text.toLowerCase();
  const patterns = [
    /\bjan(?:uary)?\b/, /\bfeb(?:ruary)?\b/, /\bmar(?:ch)?\b/, /\bapr(?:il)?\b/,
    /\bmay\b/, /\bjun(?:e)?\b/, /\bjul(?:y)?\b/, /\baug(?:ust)?\b/,
    /\bsep(?:t(?:ember)?)?\b/, /\boct(?:ober)?\b/, /\bnov(?:ember)?\b/, /\bdec(?:ember)?\b/,
  ];
  for (let i = 0; i < patterns.length; i++) if (patterns[i].test(lower)) return i + 1;
  if (/\bwinter\b/.test(lower)) return 1;
  if (/\bspring\b/.test(lower)) return 4;
  if (/\bsummer\b/.test(lower)) return 7;
  if (/\bautumn\b|\bfall\b/.test(lower)) return 10;
  return 0;
}

// Trip length in days, or 0. "14 days" → 14, "2 weeks" → 14, "a week" → 7.
// Hyphenated forms count too: "5-day trip" → 5 (Dec 9 live test — the
// hyphen made the length vanish and the plan defaulted to 14 days).
// Word numbers count: "five days" → 5.
const DURATION_WORDS: Record<string, number> = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
  nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14,
};
export function parseDuration(text: string): number {
  const lower = text.toLowerCase();
  const m = lower.match(/(\d+)\s*-?\s*(?:days?|nights?)\b/);
  if (m) return Math.min(30, Math.max(1, parseInt(m[1], 10)));
  const w = lower.match(/(\d+)\s*-?\s*weeks?\b/);
  if (w) return Math.min(30, Math.max(1, parseInt(w[1], 10) * 7));
  const word = lower.match(/\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen)\s*-?\s*(days?|nights?|weeks?)\b/);
  if (word) {
    const n = DURATION_WORDS[word[1]];
    return Math.min(30, word[2].startsWith('week') ? n * 7 : n);
  }
  if (/\ba week\b|\bone week\b/.test(lower)) return 7;
  return 0;
}

// Early / mid / late month hint (Dec 9 live test: "mid-March" became
// "Suggested start: Mar 1"). Returns the month + which part of it the
// traveler named, or null when no hint was given. The hint drives
// suggestedStart() so the card, the fare dates and the summary agree.
export type MonthDayHint = 'early' | 'mid' | 'late';
export function parseMonthDayHint(text: string): { month: number; hint: MonthDayHint } | null {
  const lower = text.toLowerCase();
  const monthAlt =
    'january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec';
  const m =
    lower.match(new RegExp(`\\b(early|mid|late)[-\\s]+(${monthAlt})\\b`)) ??
    lower.match(new RegExp(`\\b(beginning|start|middle|end)\\s+of\\s+(${monthAlt})\\b`));
  if (!m) return null;
  const month = findMonth(m[2]);
  if (!month) return null;
  const word = m[1];
  const hint: MonthDayHint =
    word === 'early' || word === 'beginning' || word === 'start'
      ? 'early'
      : word === 'late' || word === 'end'
        ? 'late'
        : 'mid';
  return { month, hint };
}

// Explicit tier preference in the traveler's own words (Dec 9 live
// test: "best value" was ignored and Cheapest came pre-selected).
// The tier names are normative — Cheapest / Best value / Premium —
// so naming one is a pick, and it beats the stored budget band and
// any tier the model guesses. "Cheapest flights" is a flight-style
// preference, not a tier pick; "make it cheaper" is a revision.
export function parseTierPreference(text: string): number | null {
  const lower = text.toLowerCase();
  if (/\bbest value\b|\bgood value\b/.test(lower)) return 1;
  if (/\bpremium\b|\bluxury\b/.test(lower)) return 2;
  if (/\bcheapest\b/.test(lower) && !/\bcheapest\s+(flights?|fares?|tickets?)\b/.test(lower)) return 0;
  return null;
}

// Bare-city answer to "where are you flying from?" — the traveler
// answers "yes new york" or just "nyc" instead of "from New York".
// Only for short answers (the current message), never for the joined
// history: a city named anywhere else could be the destination.
const ORIGIN_CITIES = [
  'new york', 'nyc', 'london', 'paris', 'los angeles', 'chicago', 'boston',
  'toronto', 'san francisco', 'miami', 'atlanta', 'dallas', 'houston',
  'seattle', 'denver', 'washington', 'philadelphia', 'dubai', 'singapore',
  'sydney', 'tokyo', 'hong kong', 'amsterdam', 'berlin', 'rome', 'madrid',
];
export function findOriginAnswer(text: string): string {
  const t = text
    .toLowerCase()
    .trim()
    .replace(/^(yes|yeah|yep|sure|ok|okay|from),?\s+/, '');
  if (!t || t.split(/\s+/).length > 4) return '';
  for (const c of ORIGIN_CITIES) {
    if (new RegExp(`\\b${escapeRegExp(c)}\\b`).test(t)) {
      if (c === 'nyc') return 'NYC';
      return c
        .split(' ')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
    }
  }
  return '';
}

// Word-boundary matching for place names: plain substring matching
// false-positives ("paris" inside "comparison", "uk" inside "souk").
function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function lastWordMatch(lower: string, needle: string): number {
  const re = new RegExp(`\\b${escapeRegExp(needle)}\\b`, 'g');
  let idx = -1;
  let m: RegExpExecArray | null;
  while ((m = re.exec(lower))) idx = m.index;
  return idx;
}

// The LAST place mentioned in the conversation wins — "Kyoto, actually
// let's do Thailand instead" means Thailand, not Kyoto. Returns the
// display name ('Egypt', 'Kyoto', 'Europe') or '' when nothing is named.
function lastIndexOfAny(lower: string, needles: string[]): number {
  let best = -1;
  for (const n of needles) {
    const idx = lastWordMatch(lower, n);
    if (idx > best) best = idx;
  }
  return best;
}

export function findCountry(lower: string): string {
  // Every candidate mention with its start and length. The last mention
  // wins — but a multi-word phrase that contains a later single-word
  // match ("central europe" contains "europe") is ONE mention, and the
  // longer phrase wins: without this, "14 days, central europe" resolved
  // to Europe, because the "europe" inside "central europe" starts later.
  type Cand = { key: string; start: number; len: number };
  const cands: Cand[] = [];
  const add = (needle: string, key: string) => {
    const re = new RegExp(`\\b${escapeRegExp(needle)}\\b`, 'g');
    let m: RegExpExecArray | null;
    while ((m = re.exec(lower))) cands.push({ key, start: m.index, len: needle.length });
  };
  for (const key of Object.keys(COUNTRY_ROUTES)) add(key, key);
  for (const [alias, key] of Object.entries(COUNTRY_ALIASES)) add(alias, key);
  if (!cands.length) return '';
  cands.sort((a, b) => b.start - a.start || b.len - a.len);
  const top = cands[0];
  const container = cands.find((c) => c.start < top.start && c.start + c.len >= top.start + top.len);
  return container ? container.key : top.key;
}

export function findCity(lower: string): string {
  let bestKey = '';
  let bestIdx = -1;
  for (const key of Object.keys(CITY_TO_COUNTRY)) {
    const idx = lastWordMatch(lower, key);
    if (idx > bestIdx) {
      bestIdx = idx;
      bestKey = key;
    }
  }
  return bestKey;
}

// Last place mentioned overall: a known planner destination, a country
// from the route map, or a well-known city — or '' — used by the route
// for the voices fetch and the durable trip memory. Bare regions (Asia,
// Africa…) are deliberately NOT returned: they are too vague to plan or
// fetch voices for.
// Origin phrases are NOT destinations: "central europe … from new york"
// names Central Europe, not New York (the origin city must never win
// over the destination named earlier — the same principle as the ORIGIN
// rule for bare-city answers). Strip "from <city>" / "flying from
// <city>" / "out of <city>" / "departing from <city>" before matching,
// so "flights from New York to Paris" resolves to Paris.
export function lastPlaceMentioned(text: string): string {
  const lower = text
    .toLowerCase()
    .replace(/\b(?:flying\s+(?:out of|from)|depart(?:ing|s)?\s+from|leav(?:e|ing)\s+from|out of|from)\s+[a-z]{2,}(?:\s+[a-z]{2,})?/g, ' ');
  const knownIdx = lastIndexOfAny(lower, Object.keys(BASE).map((d) => d.toLowerCase()));
  const countryKey = findCountry(lower);
  const countryIdx = countryKey
    ? lastIndexOfAny(lower, [countryKey, ...Object.entries(COUNTRY_ALIASES).filter(([, k]) => k === countryKey).map(([a]) => a)])
    : -1;
  const cityKey = findCity(lower);
  const cityIdx = cityKey ? lastWordMatch(lower, cityKey) : -1;
  if (knownIdx === -1 && countryIdx === -1 && cityIdx === -1) return '';
  if (knownIdx >= countryIdx && knownIdx >= cityIdx) {
    return Object.keys(BASE).find((d) => lastWordMatch(lower, d.toLowerCase()) === knownIdx) ?? '';
  }
  // On a tie (e.g. "mexico city": country 'mexico' and city 'mexico city'
  // both start at index 0) the more specific match wins — the city.
  if (countryIdx > cityIdx) return COUNTRY_ROUTES[countryKey].display;
  return CITY_TO_COUNTRY[cityKey].display;
}

// Party size: the LAST signal in the conversation wins — "it's just me"
// then "now we're 4" means 4, not 1. Bare numbers count when they are
// clearly a party size ("we're 4", "party of 4", "4 of us").
function parseTravelers(lower: string): number {
  const signals: Array<{ index: number; value: number }> = [];
  const numRe = /(\d+)\s*(people|travelers|traveler|adults|person|of us)/g;
  let m: RegExpExecArray | null;
  while ((m = numRe.exec(lower))) signals.push({ index: m.index, value: parseInt(m[1], 10) });
  const bareRe = /\b(?:we'?re|we are)\s+(\d+)\b|\bparty of\s+(\d+)\b/g;
  while ((m = bareRe.exec(lower))) signals.push({ index: m.index, value: parseInt(m[1] ?? m[2], 10) });
  const wordRes: Array<[RegExp, number]> = [
    [/\bsolo\b|\balone\b|\bjust me\b/g, 1],
    [/\bcouple\b/g, 2],
  ];
  for (const [re, value] of wordRes) {
    const r = new RegExp(re.source, 'g');
    let mm: RegExpExecArray | null;
    while ((mm = r.exec(lower))) signals.push({ index: mm.index, value });
  }
  if (!signals.length) return 2;
  signals.sort((a, b) => a.index - b.index);
  return Math.min(9, Math.max(1, signals[signals.length - 1].value));
}

// --- Family / kids (competitor learning, Nov 11: Yopki) ----------------
// Kids' ages from the conversation: "kids ages 4, 7, 11", "aged 5 and 8",
// "a 4-year-old", "kids 4 and 7". Returns the ages in order, 0–17 only,
// max 6 — never more than a family can plausibly name.
export function parseKidAges(text: string): number[] {
  const lower = text.toLowerCase();
  const ages: number[] = [];
  const push = (n: number) => {
    if (Number.isInteger(n) && n >= 0 && n <= 17 && ages.length < 6 && !ages.includes(n)) ages.push(n);
  };
  const listRe = /\bages?\s*(?:of\s*)?(\d{1,2}(?:\s*(?:,|and|&)\s*\d{1,2})*)/g;
  let m: RegExpExecArray | null;
  while ((m = listRe.exec(lower))) {
    for (const part of m[1].split(/,|and|&/)) push(parseInt(part.trim(), 10));
  }
  const yearOldRe = /(\d{1,2})\s*(?:-|–)?\s*year[ -]?olds?\b/g;
  while ((m = yearOldRe.exec(lower))) push(parseInt(m[1], 10));
  const kidsListRe = /\bkids?\s+(?:aged\s+)?(\d{1,2}(?:\s*(?:,|and|&)\s*\d{1,2})*)/g;
  while ((m = kidsListRe.exec(lower))) {
    for (const part of m[1].split(/,|and|&/)) push(parseInt(part.trim(), 10));
  }
  return ages.sort((a, b) => a - b);
}

// Party composition: adults + kids. "2 adults, 3 kids" is 5 travelers,
// not 2 — parseTravelers alone only sees the "2 adults" signal. Ages win
// when given ("kids ages 4, 7, 11" is 3 kids); a bare count ("3 kids")
// gives the count with ages unknown (the chat then asks for the ages).
// "family of 5" with no breakdown is 5. Everything else falls back to
// parseTravelers, so solo/couple/bare-number behavior is unchanged.
export function parseParty(text: string): { adults: number; kids: number; kidAges: number[]; familyOf?: number } {
  const lower = text.toLowerCase();
  const kidAges = parseKidAges(lower);
  const kidCountM = lower.match(/(\d+)\s*(?:kids?|children)\b/);
  const kids = kidAges.length > 0 ? kidAges.length : kidCountM ? Math.min(6, parseInt(kidCountM[1], 10)) : 0;
  const adultM = lower.match(/(\d+)\s*adults?\b/);
  const adults = adultM ? Math.min(9, parseInt(adultM[1], 10)) : 0;
  const familyOfM = lower.match(/\bfamily of\s+(\d+)\b/);
  return {
    adults,
    kids,
    kidAges,
    ...(familyOfM && !adults && !kids ? { familyOf: Math.min(9, parseInt(familyOfM[1], 10)) } : {}),
  };
}

// Travelers from the party composition. Explicit adults + kids sum;
// otherwise the existing parseTravelers result. A kids-only mention
// ("3 kids") assumes the usual 2 adults + kids unless the traveler says
// solo — the Trip Summary shows the count, so the traveler can correct it.
export function travelersFromParty(text: string): number {
  const party = parseParty(text);
  if (party.adults > 0 && party.kids > 0) return Math.min(9, party.adults + party.kids);
  if (party.familyOf) return party.familyOf;
  if (party.kids > 0) {
    return /\bsolo\b|\balone\b|\bjust me\b/.test(text.toLowerCase())
      ? Math.min(9, 1 + party.kids)
      : Math.min(9, Math.max(parseTravelers(text.toLowerCase()), party.kids + 2));
  }
  return parseTravelers(text.toLowerCase());
}

// Family pace: one honest line for the reply and the trip card, derived
// from the YOUNGEST kid's age — never invented venue names, just the pace
// the plan should keep (activities per day, downtime, walking distance).
export function familyPaceLine(kids: number[]): string {
  if (!kids?.length) return '';
  const youngest = Math.min(...kids);
  const ages = kids.map((a) => String(a)).join(', ');
  if (youngest < 5)
    return `Family pace for kids ages ${ages}: slow days, 2 major activities a day, a nap or downtime after lunch, and kid-friendly restaurants near each stop — stroller-friendly where it matters.`;
  if (youngest <= 11)
    return `Family pace for kids ages ${ages}: 2–3 activities a day with buffers between them, kid-friendly restaurants near each stop, and realistic walking distances.`;
  return `Teen pace for kids ages ${ages}: full days are fine, with a mix of sights and something active.`;
}

// Solo mode (round 3 #4, competitor learning §3 — Layla FAQ,
// MonkeyTravel, Sorom): a solo traveler is not a smaller group. The
// supplement is NAMED, not priced — the planner has no live single
// supplement to quote, so no dollar figure is invented. The workaround
// (hostel private room, no-supplement departures) and the social
// options are the honest S-step; no place is ever labeled safe.
export function soloLine(): string {
  return `Traveling solo: stays are priced per room, so some places add a single supplement — cruises often 50–100% on top of the per-person fare, and hostels charge per bed. A hostel private room is usually the cheapest private option, and some operators run no-supplement departures. Group walking tours, hostel common rooms and lively evenings are the easy ways to meet people on the road.`;
}

// Regions count as travel too — "europe, january" names a place and a
// month, and must reach the recommend rule, not the off-topic decline
// (the Nov 10 Europe bug came back in exactly this form). Bare regions
// are travel signals, but they are NOT destinations: lastPlaceMentioned
// deliberately leaves them out (too vague to plan or fetch voices for).
const REGIONS = ['europe', 'asia', 'africa', 'america', 'caribbean', 'mediterranean', 'oceania', 'middle east', 'southeast asia', 'south east asia'];

// "Open to anything" phrases are travel intent in this chat — the whole
// UI is a travel planner, so "surprise me" means "surprise me with a
// trip". They must pass the travel gate, or the recommend branch below
// can never be reached (Nov 10: "surprise me" was declined as off-topic).
const OPEN_PHRASES =
  /surprise me|whatever you (suggest|recommend)|i'?m open|open to (do )?anything|open to everything|up for anything|anything works/;

// Off-topic is judged on the CURRENT message only (see askFujin). These
// are unambiguous non-travel topics — a bare word like "news" is left out
// ("any news on my flight?" is travel).
const OFF_TOPIC = [
  'election',
  'who will win',
  'homework',
  'coding',
  'python',
  'javascript',
  'politics',
  'president',
  'news today',
  "what's the news",
  'stock market',
  'crypto',
  'bitcoin',
  'write code',
];

// True when a message is unambiguously off-topic — used by the route so
// a decline is never undone by the context-destination override below.
export function isOffTopicMessage(text: string): boolean {
  const lower = text.toLowerCase();
  return OFF_TOPIC.some((w) => lower.includes(w));
}

function isTravel(text: string): boolean {
  const lower = text.toLowerCase();
  if (Object.keys(BASE).some((d) => lower.includes(d.toLowerCase()))) return true;
  if (REGIONS.some((r) => lower.includes(r))) return true;
  if (findCountry(lower)) return true;
  if (findCity(lower)) return true;
  if (OPEN_PHRASES.test(lower)) return true;
  return TRAVEL_WORDS.some((w) => lower.includes(w));
}

// --- Plan PDF helpers -----------------------------------------------------
// Options line: the chat reply must carry real value — the 3 tier prices
// with a clear pick — so the traveler can choose before asking for the
// plan. Used by the built-in fallback (route + page local fallback); the
// live model already quotes the Best value total from its prompt.
// Per-person split of one tier's total (competitor learning round 2
// #8): the flight leg splits by adult-equivalents (a kid's flight is
// childFareFactor × the adult flight), the other legs split evenly per
// traveler. The split always sums to the tier total exactly — the
// rounding remainder (a dollar or two) goes to the first person, so the
// plan view and the chat never disagree about the total.
export type PassengerTotal = { label: string; age?: number; total: number };
export function passengerTotals(option: PlanOption, travelers: number, party?: Party): { people: PassengerTotal[]; total: number } {
  const factor = flightPassengerFactor(travelers, party);
  const flightPerAdult = factor > 0 ? option.flight / factor : 0;
  const otherPerTraveler = travelers > 0 ? (option.hotel + option.car + option.activities) / travelers : 0;
  const ages = (party?.kids ?? []).filter((a) => a >= 0 && a <= 17).slice(0, 6);
  const unknown = Math.max(0, Math.min(6, party?.kidsUnknown ?? 0));
  const adults = Math.max(0, travelers - ages.length - unknown);
  const people: PassengerTotal[] = [];
  for (let i = 0; i < adults; i++) {
    people.push({ label: `Adult ${i + 1}`, total: Math.round(flightPerAdult + otherPerTraveler) });
  }
  ages.forEach((age, i) => {
    people.push({ label: `Kid (age ${age})`, age, total: Math.round(flightPerAdult * childFareFactor(age) + otherPerTraveler) });
  });
  for (let i = 0; i < unknown; i++) {
    people.push({ label: `Kid (age not given)`, total: Math.round(flightPerAdult * 0.75 + otherPerTraveler) });
  }
  const sum = people.reduce((s, p) => s + p.total, 0);
  if (people.length && sum !== option.total) people[0].total += option.total - sum;
  return { people, total: option.total };
}

export function optionsLine(destination: string, travelers: number, party?: Party, days = 3): string {
  const opts = buildPlan(destination, travelers, days, party).options;
  const kids = (party?.kids ?? []).filter((a) => a >= 0 && a <= 17).slice(0, 6);
  const unknown = Math.max(0, Math.min(6, party?.kidsUnknown ?? 0));
  // The child-fare saving, in one line — the family sees WHY the flight
  // leg is cheaper than "4 adults × adult fare", and the saving is the
  // Best-value flight saving (the tier the line leads with).
  let childLine = '';
  if (kids.length || unknown) {
    const saving = buildPlan(destination, travelers, days).options[1].flight - opts[1].flight;
    const who = kids.length
      ? `kids ages ${kids.join(', ')}`
      : `${unknown} kid${unknown > 1 ? 's' : ''} (ages not given yet)`;
    const rate = kids.length ? 'ages 2–11 fly at 75% of the adult fare, under-2s at 10%, 12+ at the adult fare' : 'kids priced at the 2–11 rate (75% of the adult fare) until we know their ages';
    childLine = saving > 0
      ? ` Flights for this party — ${who} — are priced with child fares (${rate}), $${saving.toLocaleString()} less on flights than pricing all ${travelers} as adults.`
      : ` Flights for this party — ${who} — use child fares (${rate}).`;
  }
  // Per-person AND total, always both (round 2 #8): for a party of two
  // or more the reply names what each person pays, not just the total.
  // A family splits per person by age (never "total ÷ travelers" when
  // kids are in the party); an adults-only party splits evenly. When
  // the rounded per-person amounts differ by a dollar, they are listed
  // — "per person $X" must always multiply back to the total exactly.
  let perPersonLine = '';
  if (travelers > 1) {
    const split = passengerTotals(opts[1], travelers, party);
    const amounts = split.people.map((p) => p.total);
    const allEqual = amounts.length > 0 && amounts.every((a) => a === amounts[0]);
    if ((kids.length || unknown || !allEqual) && split.people.length) {
      const byPerson = split.people.map((p) => `${p.label} $${p.total.toLocaleString()}`).join(', ');
      perPersonLine = ` Best value per person: ${byPerson} — $${opts[1].total.toLocaleString()} total for ${travelers} travelers.`;
    } else if (amounts.length) {
      perPersonLine = ` Best value is $${amounts[0].toLocaleString()} per person — $${opts[1].total.toLocaleString()} total for ${travelers} travelers.`;
    }
  }
  return `Your options for ${destination} (${travelers} traveler${travelers > 1 ? 's' : ''}): Cheapest $${opts[0].total.toLocaleString()} · Best value $${opts[1].total.toLocaleString()} ★ our pick · Premium $${opts[2].total.toLocaleString()}.${childLine}${perPersonLine} ${fareClassLine(1)} ${allInFlightLine(opts[1].flight)} Tap Build my plan to pick one.`;
}

// The chat must converse (Dec 9 live test): a full Paris request got
// the identical generic greeting twice while the plan built silently
// in the side pane. The model can misclassify a message that starts
// with "Hi" as a bare greeting and return the greeting line with the
// destination parsed. This guard runs on every model/fallback result:
// when a destination is known but the reply is a generic greeting or
// decline that never mentions it, the reply is replaced with a
// composed acknowledgement that names the trip and asks the next
// question (or shows the options when nothing is missing). A reply
// that mentions the destination is never touched.
const GENERIC_REPLIES = [
  /where are you dreaming of going next/i,
  /i only help with travel and trip planning/i,
];
export function ensureAcknowledgingReply(
  parsed: { destination: string; travelers: number; reply: string; missing?: string[]; kids?: number[] },
  opts?: { days?: number; liveFarePresent?: boolean }
): string {
  const reply = (parsed.reply ?? '').trim();
  if (!parsed.destination) return reply;
  const generic = GENERIC_REPLIES.some((re) => re.test(reply));
  if (!generic) return reply;
  if (reply.toLowerCase().includes(parsed.destination.toLowerCase())) return reply;
  const who = `${parsed.travelers} traveler${parsed.travelers > 1 ? 's' : ''}`;
  const ack = `Got it — ${parsed.destination} for ${who}.`;
  const missing = (parsed.missing ?? []).filter((m) => !/budget|pace/i.test(m));
  if (missing.length) {
    return `${ack} One thing I still need: ${missing[0].toLowerCase()} — tell me and I’ll build the plan.`;
  }
  if (opts?.liveFarePresent) {
    return `${ack} I found live fares for this trip — your plan below shows the all-in total for Cheapest, Best value and Premium with the live fare inside it, plus every resource with its book link.`;
  }
  return `${ack} ${optionsLine(parsed.destination, parsed.travelers, { kids: parsed.kids ?? [] }, opts?.days ?? 3)}`;
}

// Departure city (origin): the flight fare depends on where the traveler
// flies from, so the AI must ask for it when it is missing (Nov 11 review:
// a Europe plan was priced without ever asking where the traveler flies
// from). Matches "from NYC", "from New York", "flying out of London",
// "departing from Paris". Returns '' when nothing was said.
const ORIGIN_STOPWORDS = new Set(['me', 'us', 'there', 'home', 'here', 'scratch', 'now', 'today', 'tomorrow']);
const ORIGIN_TRAILING = new Set([
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december',
  'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec', 'next', 'this', 'in', 'on', 'at',
]);

export function findOrigin(text: string): string {
  const lower = text.toLowerCase();
  const m = lower.match(/\b(?:from|out of|depart(?:ing|s)? from|leav(?:e|ing) from)\s+([a-z]+(?:\s+[a-z]+)?)/);
  if (!m) return '';
  const words = m[1].trim().split(/\s+/);
  while (words.length > 1 && ORIGIN_TRAILING.has(words[words.length - 1])) words.pop();
  if (words.length === 0 || ORIGIN_STOPWORDS.has(words[0])) return '';
  if (words.length === 1 && /^[a-z]{2,4}$/.test(words[0])) return words[0].toUpperCase();
  return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

export function askFujin(
  text: string,
  defaultTravelers = 2,
  contextDestination = '',
  currentMessage = '',
  contextOrigin = '',
  // The trip's current route override (from a previous revision): the
  // ordered cities + any weight override, so the summary and a new
  // revision keep building on the revised route instead of the original.
  contextOverride?: RouteOverride,
  // Kids' ages from an earlier turn (tripState — the live model may have
  // collected them in a turn that has scrolled out of the history
  // window) and the tier the traveler already picked, so a revision can
  // state the new total AND the delta vs the plan they had.
  contextKids?: number[],
  contextTier?: number
): { destination: string; travelers: number; reply: string; missing: string[]; needsMore: boolean; kids?: number[]; routeOverride?: RouteOverride; tier?: number } {
  // Off-topic is judged on the CURRENT message only. The joined history
  // would make any message look like travel — "who will win the election?"
  // after an Egypt chat came back as an Egypt route (Nov 10 overnight
  // campaign). A follow-up like "make it cheaper" has no travel words of
  // its own, so the travel gate below still uses the joined text.
  const current = (currentMessage || text).toLowerCase();
  // A greeting is not off-topic — it is how a new visitor starts. Answer
  // warmly and ask where they want to go, instead of the cold travel-only
  // decline (Nov 11: a pasted live chat opened with "hello" and got told
  // off). No trip yet, so the destination stays empty. BUT a greeting
  // followed by a trip request ("Hi, plan a 5-day trip to Paris…") is a
  // request, not a greeting (Dec 9 live test — it got the bare greeting
  // back and the trip was ignored): any destination or travel word in
  // the message falls through to normal planning.
  const greetingOnly =
    /^(hi|hello|hey|good (morning|afternoon|evening)|yo)\b/.test(current.trim()) &&
    !lastPlaceMentioned(current) &&
    !/\b(trip|travel|flights?|hotels?|visit|days?|nights?|weeks?|plan|holiday|vacation)\b/.test(current);
  if (greetingOnly && !contextDestination) {
    return {
      destination: '',
      travelers: 2,
      reply: "Hi there! I'm Fujin AI, your travel planner. Where are you dreaming of going next?",
      missing: ['Destination'],
      needsMore: true,
    };
  }
  if (OFF_TOPIC.some((w) => current.includes(w))) {
    return {
      destination: '',
      travelers: 2,
      reply: 'I only help with travel and trip planning — where would you like to go?',
      missing: ['Destination'],
      needsMore: false,
    };
  }
  if (!isTravel(text)) {
    return {
      destination: '',
      travelers: 2,
      reply: 'I only help with travel and trip planning — where would you like to go?',
      missing: ['Destination'],
      needsMore: false,
    };
  }
  const lower = text.toLowerCase();
  // The LAST place mentioned wins — "Egypt, actually let's do Thailand"
  // means Thailand. contextDestination is the trip already established
  // (from tripState): it fills in only when this message and the visible
  // history name nothing, so a 10+ turn conversation never loses the trip.
  // Trip stickiness: an established trip does NOT flip because a follow-up
  // mentions a city inside it ("hotels in Lisbon?" on a Europe trip stays
  // Europe). Only an explicit switch ("actually let's do Thailand
  // instead") changes the destination.
  const currentLower = (currentMessage || text).toLowerCase();
  const isSwitch =
    /\bactually\b|\binstead\b|\bchange\b|\bswitch\b|\blet'?s do\b|\brather\b/.test(currentLower);
  const place = lastPlaceMentioned(lower);
  // Answering the region question ("Central Europe or Portugal?") with
  // "central europe" is not a trip switch — but it IS the answer, so it
  // must win over the bare "Europe" the context holds. A city follow-up
  // ("hotels in Lisbon?") must not: only a region-level answer (a
  // country/region display name) overrides the context.
  const currentPlace = currentMessage ? lastPlaceMentioned(currentMessage.toLowerCase()) : '';
  const isRegionAnswer =
    contextDestination === 'Europe' &&
    currentPlace !== '' &&
    Object.values(COUNTRY_ROUTES).some((v) => v.display === currentPlace);
  const effectivePlace = contextDestination && currentMessage && !isSwitch && !isRegionAnswer ? '' : place;
  let known = effectivePlace && Object.keys(BASE).includes(effectivePlace) ? effectivePlace : '';
  let routeKey = '';
  let display = '';
  const resolvePlace = (p: string) => {
    if (!p || known || routeKey) return;
    const ck = Object.keys(COUNTRY_ROUTES).find((k) => COUNTRY_ROUTES[k].display === p);
    if (ck) {
      routeKey = ck;
      display = p;
      return;
    }
    const cityK = Object.keys(CITY_TO_COUNTRY).find((k) => CITY_TO_COUNTRY[k].display === p);
    if (cityK) {
      routeKey = CITY_TO_COUNTRY[cityK].country;
      display = p;
    }
  };
  resolvePlace(effectivePlace);
  if (!effectivePlace && contextDestination) {
    const ctxPlace = lastPlaceMentioned(contextDestination.toLowerCase());
    if (ctxPlace && Object.keys(BASE).includes(ctxPlace)) known = ctxPlace;
    else resolvePlace(ctxPlace);
  }
  const hasPartySignal =
    /(\d+)\s*(people|travelers|traveler|adults|person|of us)|\b(?:we'?re|we are)\s+\d+\b|\bparty of\s+\d+\b|\bsolo\b|\balone\b|\bjust me\b|\bcouple\b/.test(
      lower
    );
  // Family: adults + kids sum ("2 adults, 3 kids" is 5 travelers), ages
  // set the pace. travelersFromParty falls back to the existing parser,
  // so solo/couple/bare-number behavior is unchanged.
  const party = parseParty(lower);
  // Kids' ages: this message's first, else the trip's already-known ages
  // (a long conversation must not lose them when the turn scrolls out of
  // the history window).
  const kidAges = party.kidAges.length ? party.kidAges : (contextKids ?? []);
  const kidCount = party.kids;
  const hasKids = kidCount > 0;
  const travelers = hasPartySignal || hasKids ? travelersFromParty(lower) : defaultTravelers;
  const familyNote = familyPaceLine(kidAges);
  // Guided slots (Layla-style, Nov 11): the month, the trip length and
  // the departure city are what the trip card is built from, so the
  // conversation collects them one question at a time instead of dumping
  // a full plan over a half-known trip.
  const month = findMonth(lower);
  const duration = parseDuration(lower);
  // Origin: from the conversation ("from NYC"), from a bare-city answer
  // ("yes new york"), or from the trip state the page/server already
  // collected. The origin is passed as context, never appended to the
  // text: appending "(flying from New York)" put New York at the END of
  // the text, so lastPlaceMentioned made it the DESTINATION (Nov 11).
  const origin =
    findOrigin(text) ||
    (currentMessage ? findOriginAnswer(currentMessage) : '') ||
    (contextOrigin || '');
  const hasBudget = /\$\s?\d|budget|economy|cheapest|affordable|cheap/.test(lower);
  // Europe with no scope ("5 countries", "central europe", "portugal")
  // still needs a choice: Central Europe or Portugal. A scoped request
  // ("5 main countries") already has its route — don't narrow it.
  const regionQuestion =
    display === 'Europe' &&
    !/\b\d+\s*(countries|stops|cities)\b/.test(lower) &&
    !/central europe|eastern europe|portugal|lisbon|porto|sintra/.test(lower);
  const missing: string[] = [];
  if (!month) missing.push('Dates');
  if (!hasBudget) missing.push('Budget');
  if (!/slow|fast|relax|adventure|food|surf|hike|culture/.test(lower)) missing.push('Pace');
  // Kids' ages: the ages set the pace (nap times for under-5s, 2–3
  // activities a day for older kids), so ask them once the party has
  // kids but no ages were given.
  if (hasKids && kidAges.length === 0) missing.push("Kids' ages");
  // Departure city: the flight fare depends on where the traveler flies
  // from, so ask for it when planning a trip and it was never said
  // (Nov 11 review: a Europe plan was priced without ever asking).
  // Not for on-trip questions ("where should I eat tonight?") — those
  // need no departure city.
  const planningTrip = /plan|trip|flight|fly to|go to|travel to|visit|book|itinerary|holiday|vacation/.test(lower);
  const onTripNow = /tonight|right now|open now|where should (i|we) eat/.test(lower);
  if (planningTrip && !onTripNow && !origin) missing.push('Departure city');
  // Duration gates the trip card (nights per city), so it is a real
  // missing item when planning — but never for a food/on-trip question.
  const needsDuration = planningTrip && !onTripNow && (known || routeKey) && !duration;
  if (needsDuration) missing.push('Duration');
  // One question at a time, in Layla's order: region (Europe only),
  // when + how long, flying from, budget when unknown. Never a wall of
  // text or a full plan before the details exist. Kids' ages come right
  // after the region choice — the pace depends on them.
  const nextQuestion = (): string => {
    if (regionQuestion)
      return `Europe on a solo budget? Absolutely — we can stretch those dollars and still hit incredible historic sights, buzzing hostels, and top-tier street food. Which vibe sounds better for you — Central Europe (Prague, Vienna, Budapest: winter wonderland, thermal baths, dirt-cheap beer and food) or sunny Portugal (Lisbon & Porto: mild winter, great food, coastal viewpoints)?`;
    if (hasKids && kidAges.length === 0)
      return `How old are the kids? (For example: 4, 7 and 11 — the ages set the pace: nap times and downtime for the little ones, 2–3 activities a day for older kids.)`;
    if (!month && !duration)
      return `When are you thinking of going, and for how long? (For example: January, 14 days.)`;
    if (!month) return `When are you thinking of going? (For example: January, or next spring.)`;
    if (!duration) return `How many days would you like your trip to be? (For example: 7, 10, or 14 days?)`;
    if (!origin) return `Where will you be flying out from?`;
    if (!hasBudget) return `Roughly what budget do you have in mind for the trip?`;
    return '';
  };
  // Trip Summary (Layla's "Does this sound like the dream winter
  // route?"): route, dates, style, travelers — then the traveler confirms
  // and taps Build my plan. Nights come from distributeNights, so the
  // summary and the trip card always agree. The separator between cities
  // is the way you travel between them (trains in Europe, flights in
  // Southeast Asia) — the trip card's LEG_MODE says the same, mirrored
  // here because planner.ts must not import tripCard.ts (circular).
  const ROUTE_SEPARATOR: Record<string, string> = {
    southeastasia: '✈️',
    turkey: '✈️',
    mexico: '✈️',
    greece: '⛴️',
  };
  const tripSummary = (dest: string, route: string): string => {
    // A revised route (from an earlier revision) is what the summary
    // shows — its nights, not the original route's.
    const legs =
      contextOverride?.cities.length
        ? distributeNightsForStops(stopsForRoute(route, contextOverride), tripDays(duration))
        : route
          ? distributeNights(route, tripDays(duration))
          : [];
    const sep = (ROUTE_SEPARATOR[route] ?? '🚆');
    const routeLine =
      legs.length > 1
        ? `${origin ? `${origin} ✈️ ` : ''}${legs.map((l) => `${l.city} (${l.nights} nights)`).join(` ${sep} `)}${origin ? ` ✈️ ${origin}` : ''}`
        : legs.length === 1
          ? `${origin ? `${origin} ✈️ ` : ''}${legs[0].city}`
          : dest;
    const monthName = month ? MONTH_NAMES[month - 1] : '';
    return `Here is your trip — ${routeLine}\n${monthName ? `${monthName} · ` : ''}${tripDays(duration)} days · ${travelers} traveler${travelers > 1 ? 's' : ''}${origin ? ` · flying from ${origin}` : ''} · budget style, hostels and guesthouses, public transport.${familyNote ? ` ${familyNote}` : ''}${travelers === 1 ? ` ${soloLine()}` : ''} Does this sound right? Tap Build my plan to generate the full trip card — then pick your flights and stays on the map next to the chat.`;
  };
  const isConfirmation = /^(yes|yeah|yep|sure|ok|okay|looks great|looks good|perfect|sounds good|sounds great|build it|let'?s build|go ahead|do it|great|love it)\b/.test(
    currentLower.trim()
  );
  // REVISION — the traveler is changing the trip they already have
  // ("swap Vienna for Budapest", "make it cheaper", "more time in
  // Prague"). This runs BEFORE the normal flow, because a revision
  // message names cities INSIDE the route — reading them as a new
  // destination is exactly the route-flip bug (Nov 11). Only when a
  // trip is already established; without one there is nothing to revise.
  if (contextDestination && currentMessage) {
    const revision = parseRevision(currentMessage);
    if (revision) {
      const dest = known || contextDestination;
      const rk = routeKey && ROUTE_STOPS[routeKey] ? routeKey : routeKeyForDestination(dest);
      const stops = contextOverride?.cities.length
        ? stopsForRoute(rk, contextOverride)
        : (ROUTE_STOPS[rk] ?? []);
      if (stops.length) {
        const TIER_NAMES = ['Cheapest', 'Best value', 'Premium'];
        // Revision reply shape (Layla pattern, training notes): confirm
        // what changed, state what did NOT change, then the new total
        // AND the delta vs the plan they had. A route change never moves
        // the total (totals depend on destination/travelers/days, not
        // stops) — say so. A tier/budget change re-prices with child
        // fares when the party has kids.
        const partyForTotals: Party = { kids: kidAges };
        const planTotals = buildPlan(dest, travelers, tripDays(duration), partyForTotals).options.map((o) => o.total);
        const oldTier = Math.min(2, Math.max(0, contextTier ?? 1));
        const deltaLine = (newTier: number): string => {
          const d = planTotals[newTier] - planTotals[oldTier];
          if (newTier === oldTier || d === 0) return `Total stays $${planTotals[newTier].toLocaleString()} — the same as the ${TIER_NAMES[oldTier]} plan you had.`;
          return `New total $${planTotals[newTier].toLocaleString()} — $${Math.abs(d).toLocaleString()} ${d < 0 ? 'less' : 'more'} than the ${TIER_NAMES[oldTier]} plan ($${planTotals[oldTier].toLocaleString()}).`;
        };
        if (revision.type === 'tier') {
          return {
            destination: dest,
            travelers,
            reply: `Got it — switched to the ${TIER_NAMES[revision.tier]} plan. Your route stays ${stops.map((s) => s.city).join(' → ')}, and the trip card prices update to the new tier. ${deltaLine(revision.tier)} Tap Build my plan to see it.`,
            missing,
            needsMore: false,
            kids: kidAges,
            tier: revision.tier,
          };
        }
        if (revision.type === 'budget') {
          // The highest tier whose whole-trip total fits the budget —
          // the plan must fit what the traveler said, not the closest
          // number above it.
          const totals = planTotals;
          let tier = 0;
          totals.forEach((total, i) => {
            if (total <= revision.amount) tier = i;
          });
          return {
            destination: dest,
            travelers,
            reply: `Your $${revision.amount.toLocaleString()} budget fits the ${TIER_NAMES[tier]} plan ($${totals[tier].toLocaleString()} for the whole trip, flights, stays, transport between cities and activities included). Your route stays ${stops.map((s) => s.city).join(' → ')}. ${deltaLine(tier)} Tap Build my plan to see it.`,
            missing,
            needsMore: false,
            kids: kidAges,
            tier,
          };
        }
        const applied = applyRevision(stops, revision, tripDays(duration));
        if (applied) {
          const nights = distributeNightsForStops(stopsForRoute(rk, applied.override), tripDays(duration));
          const routeLine = nights.map((n) => `${n.city} (${n.nights} nights)`).join(' → ');
          return {
            destination: dest,
            travelers,
            reply: `${applied.note} The nights are now ${routeLine} — everything else (dates, origin, budget) stays the same. Total unchanged at $${planTotals[oldTier].toLocaleString()} (${TIER_NAMES[oldTier]}). Tap Build my plan to see the updated trip card.`,
            missing,
            needsMore: false,
            kids: kidAges,
            routeOverride: applied.override,
          };
        }
        // Swapping in a city that is already a stop is not a swap — it
        // is really "drop the other one and spend more time here". Say
        // so instead of a generic clarification.
        if (revision.type === 'swap' && stops.some((s) => s.city === revision.to)) {
          return {
            destination: dest,
            travelers,
            reply: `${revision.to} is already one of your stops (${stops.map((s) => s.city).join(' → ')}). Did you mean to drop ${revision.from} and spend more time in ${revision.to}? Say "drop ${revision.from}" and I'll give ${revision.to} the extra nights.`,
            missing,
            needsMore: false,
            kids: kidAges,
          };
        }
        // Could not apply it honestly — ask, don't invent the change.
        return {
          destination: dest,
          travelers,
          reply: `I couldn't make that change as written — your stops right now are ${stops.map((s) => s.city).join(', ')}. Which city should I swap out, or which one should I add?`,
          missing,
          needsMore: false,
          kids: kidAges,
        };
      }
    }
  }
  // DISRUPTION — the traveler's flight was cancelled, delayed, missed
  // or diverted. This is not a planning question and not a revision:
  // acknowledge it, point at the confirmed status (the "Check my
  // flight" box — the chat never invents a status), and let the live
  // fares below the reply be the rebooking options. The server's
  // fallback appends the live fares when they exist; this reply never
  // promises them when they don't.
  if (contextDestination && currentMessage && isDisruptionMessage(currentMessage)) {
    const ident = parseFlightIdent(currentMessage);
    return {
      destination: known || contextDestination,
      travelers,
      reply: `I'm really sorry — a disrupted flight is the worst start to a trip.${ident ? ` For ${ident}, check the live status in the "Check my flight" box below the chat — it shows the confirmed status, the new times, the gate and the baggage claim, so you know what's actually happening. I don't invent a flight status here.` : ` Check the live status in the "Check my flight" box below the chat — it shows the confirmed status, the new times, the gate and the baggage claim, so you know what's actually happening. I don't invent a flight status here.`} For rebooking: the live fares below, when they're listed, are the flights you can move onto with FujinTrip on this same route. If no live fare is listed, save a booking request in My Trips and the FujinTrip team will look into the next available flight.`,
      missing,
      needsMore: false,
      kids: kidAges,
    };
  }
  // DEALS — the traveler asks about a sale, a deal, Black Friday
  // or Travel Tuesday prices (competitor learning, Nov 29, 2026).
  // Answer with the deal-veracity explainer: what FujinTrip can
  // check (today's live fares) and cannot (30-day price history).
  // No destination is needed, and no verdict from history is ever
  // given — the reply asks for the price they saw, so it can be
  // compared with the live fare for the trip.
  if (/\bsale\b|\bdiscount\b|black friday|travel tuesday|cyber monday|is (this|that|it) (a )?real|is (this|that|it) a deal|\b(real|good|great) deal\b/.test(lower)) {
    return {
      destination: known || contextDestination,
      travelers,
      reply: `${dealVeracityExplainer()} Tell me the price you saw and where you want to go, and I will compare it with the cheapest live fare for that trip.`,
      missing,
      needsMore: true,
      kids: kidAges,
    };
  }
  if (!known) {
    // RECOMMEND — the traveler gave constraints but no destination, or said
    // they have nothing in mind / are open to anything. Propose a route
    // that fits instead of asking again or declining (Nov 10 Europe bug,
    // Nov 10 Egypt bug: both were declined or asked in a loop).
    // A proposal is not a silent default: the reply says it's a suggestion
    // the traveler can change.
    const noIdea =
      /nothing in mind|don'?t know|no idea|anywhere|not sure|don'?t mind|first time|first timer|first trip|open to (do )?anything|open to everything|whatever you (suggest|recommend)|surprise me|i'?m open|up for anything|anything works/.test(
        lower
      );
    const wantsCheap = /budget|cheap|affordable|low cost|economy|cheapest/.test(lower);
    if (routeKey) {
      // Bare "Europe" still needs the region choice before any route is
      // proposed — proposing the 5-country loop AND asking Central vs
      // Portugal in the same breath would contradict itself.
      if (regionQuestion) {
        return { destination: display, travelers, reply: nextQuestion(), missing, needsMore: true, kids: kidAges };
      }
      const route = COUNTRY_ROUTES[routeKey];
      let routeText = route.route;
      // A revised route replaces the canned route text — the traveler
      // is looking at THEIR route, not the template, while the last
      // slots are still being collected.
      if (contextOverride?.cities.length) {
        const nights = distributeNightsForStops(stopsForRoute(routeKey, contextOverride), tripDays(duration));
        routeText = nights.map((n) => `${n.city} (${n.nights} nights)`).join(' → ');
      }
      // Season notes, only when the traveler named the month — a January
      // line on a July trip would be wrong.
      if (routeKey === 'europe' && /\bjan/.test(lower))
        routeText = `January is actually a smart choice for a first trip: fewer crowds, lower prices, and the south stays mild. ${routeText}`;
      if (routeKey === 'egypt' && /\bmar/.test(lower))
        routeText = `March is a great month for Egypt — warm days, cool evenings, and the desert is not too hot for the tombs yet. ${routeText}`;
      const q = nextQuestion();
      if (q) {
        return {
          destination: display,
          travelers,
          reply: `Here's a route that fits — ${routeText}${wantsCheap ? ' Since you asked for affordable, I’ll lead with the Cheapest option — hostels and guesthouses, public transport, and low-cost flights where they help.' : ''}${familyNote ? ` ${familyNote}` : ''} ${q}`,
          missing,
          needsMore: true,
          kids: kidAges,
        };
      }
      return {
        destination: display,
        travelers,
        reply: tripSummary(display, routeKey),
        missing,
        needsMore: false,
        kids: kidAges,
      };
    }
    if (noIdea) {
      // "Surprise me" / "open to anything" / "nothing in mind" is a
      // request to recommend, not to ask again. Best fit with no
      // destination anywhere: Bali (affordable + great food) — framed as
      // a suggestion the traveler can change. Except when the traveler
      // asked for WARMTH (Nov 11: "warm place... surprise me" got Bali,
      // which is fine, but the live model picked the warmer, more
      // cultural Southeast Asia route — the fallback should match it):
      // Bangkok → Siem Reap → Hanoi, warm in winter, rich culture, safe,
      // great food.
      const wantsWarm = /warm|warmth|winter sun|escape (the )?cold|sunny|hot weather|tropical/.test(lower);
      const q = nextQuestion();
      // Price-led recommendation (competitor learning, Nov 29,
      // 2026): when the traveler wants affordable and did NOT ask
      // for warmth, the biggest price drops are the price-led
      // answer. Warmth-seekers get the warm route only — a winter
      // Bilbao suggestion would contradict it.
      const drops = wantsCheap && !wantsWarm ? ` ${priceDropsChatLine()}` : '';
      if (wantsWarm) {
        const proposal = `Here's a great first pick for warmth and culture — Southeast Asia: Bangkok (Grand Palace, floating markets, street food) → Siem Reap (Angkor Wat sunrise) → Hanoi (Old Quarter, pho). Warm in winter, safe to travel, and some of the best local food anywhere. Stay in social hostels and guesthouses, and get around by metro, tuk-tuk and short domestic flights.`;
        if (q) {
          return { destination: 'Southeast Asia', travelers, reply: `${proposal}${familyNote ? ` ${familyNote}` : ''} ${q}`, missing, needsMore: true, kids: kidAges };
        }
        return { destination: 'Southeast Asia', travelers, reply: tripSummary('Southeast Asia', 'southeastasia'), missing, needsMore: false, kids: kidAges };
      }
      const proposal = `Here's a great first pick — Bali: affordable flights and stays, and some of the best local food anywhere (warungs, night markets, Ubud). Stay in guesthouses and small hotels, and get around by scooter or Gojek/Grab instead of private cars — it's cheaper, and it's how locals travel.`;
      if (q) {
        return { destination: 'Bali', travelers, reply: `${proposal}${drops}${familyNote ? ` ${familyNote}` : ''} ${q}`, missing, needsMore: true, kids: kidAges };
      }
      return { destination: 'Bali', travelers, reply: `${tripSummary('Bali', '')}${drops}`, missing, needsMore: false, kids: kidAges };
    }
    // No constraints to recommend from — ask which city or country.
    return {
      destination: '',
      travelers,
      reply: `Got it — a trip for ${travelers} traveler${travelers > 1 ? 's' : ''}. Which city or country would you like to go to?`,
      missing: ['Destination', ...missing],
      needsMore: true,
    };
  }
  // Known destination (Kyoto, Bali, Paris...): still guided — ask the one
  // missing slot instead of dumping the plan over a half-known trip.
  const q = nextQuestion();
  if (q) {
    return {
      destination: known,
      travelers,
      reply: `Got it — ${known} for ${travelers} traveler${travelers > 1 ? 's' : ''}. ${q}`,
      missing,
      needsMore: true,
      kids: kidAges,
    };
  }
  if (isConfirmation) {
    return {
      destination: known,
      travelers,
      reply: `Great — your trip is set. Tap Build my plan below to generate the full trip card, then pick your flights and stays on the map next to the chat.`,
      missing,
      needsMore: false,
      kids: kidAges,
    };
  }
  return {
    destination: known,
    travelers,
    reply: tripSummary(known, ''),
    missing,
    needsMore: false,
    kids: kidAges,
  };
}
