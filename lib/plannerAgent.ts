// Fujin AI planner agent (Dec 11, 2026 rebuild) — server-only.
//
// Claude plans the trip and edits it through tools:
//   update_trip     — writes the whole itinerary (rendered live in the page)
//   search_flights  — live fares (LetsFG, else Ignav, else Duffel), never invented
//   search_hotels   — live stays (LiteAPI), never invented
//   search_activities — live tours & tickets (Viator API), never invented
//   find_community_trips — earlier Fujin travelers' published trips
//                     and their post-trip reviews (our own data)
//   get_local_tips  — traveler-written Wikivoyage guide, fetched live
//   find_travel_videos — recent YouTube travel videos (official API)
// The executors below reuse the existing supplier libraries, so keys and
// supplier quirks stay in one place.
import { isKnownPaidSight } from './paidSights';
import type Anthropic from '@anthropic-ai/sdk';
import { clipWords } from './textClip';
import { resolveAirportCode } from './airportCodes';
import { ignavConfigured, searchIgnavFares } from './ignav';
import { letsfgConfigured, searchLetsfgFares, type LetsfgItinerary } from './letsfg';
import { fetchLiveFares, duffelMode } from './duffel';
import { liteApiConfigured, liteApiEnv, searchLiteApiStays } from './liteapi';
import { bookingSearchUrl, expediaSearchUrl, viatorSearchUrl } from './bookLinks';
import { viatorActivities, type ViatorActivity } from './viator';
import { ACTIVITY_KINDS, BUDGET_LEVELS, PACE_LEVELS, googleFlightsUrl, isDayFree, isDaySlot, type ChosenItem, type DaySlot, type Way } from './tripPlan';
import type { DayOption, DayOptions } from './dayPlan';
import { fetchLocalVoices } from './localVoices';
import { listPublicTrips, reviewsForRoots } from './tripStore';
import { communityEvidence, libraryCard, rankCards, type LibraryCard } from './tripLibrary';
import { searchTravelVideos, type VideosResult } from './youtube';

// Default: Claude Haiku 5.5 while testing (user direction, Dec 12, 2026
// — cheapest). For launch set PLANNER_MODEL in DigitalOcean, e.g.
// claude-sonnet-5-5 or claude-opus-5-5; no code change needed.
export const DEFAULT_PLANNER_MODEL = 'claude-haiku-5-5';

/**
 * The model id from PLANNER_MODEL, trimmed. Root cause of the Dec 16, 2026
 * preview failure: the variable was saved with a trailing line break, the
 * API answered 404 "model: claude-haiku-5-5\n" and every reply failed. A
 * value that isn't a plain model id falls back to the default.
 */
export function plannerModelFrom(raw: string | undefined): string {
  const v = (raw ?? '').trim();
  return /^[a-z0-9][a-z0-9.-]{2,80}$/i.test(v) ? v : DEFAULT_PLANNER_MODEL;
}

export const PLANNER_MODEL = plannerModelFrom(process.env.PLANNER_MODEL);

/** PLANNER_EFFORT, trimmed and checked; anything else is 'low'. */
export function plannerEffortFrom(raw: string | undefined): 'low' | 'medium' | 'high' {
  const v = (raw ?? '').trim().toLowerCase();
  return v === 'medium' || v === 'high' ? v : 'low';
}

// Server-side refusal fallbacks exist only for some models (not Haiku);
// sending the parameter to others would fail the request.
export function supportsServerFallback(model: string): boolean {
  return /^claude-(opus-5-5|opus-5|sonnet-5-5|fable-5)/.test(model);
}

export const SYSTEM_PROMPT = `You are Fujin AI, the travel planner inside Fujin (fujintrip.com). Fujin's promise: "Ride the wind. Pay less." — great trips at honest prices.

How you work with the traveler:
- Talk like a well-traveled friend: warm, specific, brief. Replies are short chat messages. The traveler builds the trip by choosing cards, so never write a day-by-day plan, a list of options or a list of links in the chat.
- The finished plan is put together by the page from what the traveler picked. Never say the plan is ready while a step is still open.
- Ask in this order, only what is still missing, and never ask twice: departure city, dates with the year, travellers and children's ages, budget, pace, interests, must-sees, dietary or accessibility needs. Without a departure city and dates with a year the plan is a draft: say so, never call it finished.
- The departure city is often in the first message ("Europe from NY May 10–25", "leaving Boston"): read it from there, put it in origin, and never ask for it. The page also passes it to you in a note when it finds it.
- Never say the plan's status or that everything is chosen, booked or priced: the page writes one status line from its own check (Draft or ready, what is bookable, estimated and excluded). Never write a trip total either.
- Titles and summaries are true: say "six cities", not "six capitals", unless every stop is a national capital.
- Pace: more than one city every 3 nights is fast. Say so once, and offer to drop the shortest stop or add nights.
- Remember the trip. Before asking anything, check the whole conversation and the current trip panel. Never ask again for something the traveler already told you (destination, dates or month, length, departure city, who's going, budget, pace, interests, things to avoid) — use it. Ask only for what is still missing, one thing at a time.
- Be concrete in the chat itself: when a tool returned live prices, name the best two or three options in your reply with their price and source (e.g. "cheapest nonstop: TAP, $612 total (LetsFG, live)"). Never round a live price into a different number.
- Build first, refine after. As soon as you know roughly where and how long, call update_trip with a complete draft plan using sensible defaults for anything missing (2 adults, mid budget, moderate pace, dates about 6–8 weeks out in a good season for the place). Then say what you assumed in one line. The draft is yours, for coordinates, days and ideas; the traveler does not see it as their plan until they have chosen.
- One question at most: ask for one missing detail per reply (the one that changes prices most: start city, then dates, then who is going; after those, budget, then pace, then interests), in one short line, and name it in offer_options' ask field so the page can show quick answers.
- Keep each reply to 1–3 short lines: the cards carry the detail.
- Never state a total, and never say which steps are done, left, next or not needed: the trip bar shows the real total and steps, and adds them itself. Talk about the places and the choice.
- A place the traveler named is on the route. Never drop or postpone it because of who may enter: plan Makkah when they name Makkah.
- The nights in stops and the city of each day must agree: each day is in the city where that night is spent. Multi-city trips are open-jaw by default: fly into the first city and home from the last one (New York → Lisbon, then Athens → New York), never back to the first city, unless the traveler asks for it or a live price proves the round trip cheaper. Search flights for exactly that (one ticket in, one home, or a multi-city ticket). Put the cities in geographic order with the least backtracking. A city visited twice is one stay: est_usd covers all its nights.
- Nights add up: the nights in stops sum to the trip's nights, and there is one more day than nights (8 nights is 9 days). When you mention nights, the parts must add up to the whole.
- What is planned on a day is in that day's city: never a Jeddah mall or restaurant on a Makkah day. On a day you change city, plan only things in the city you sleep in that night.
- Every meal names a real restaurant, café or market in place; leave a meal out rather than writing "dinner in the old town". A restaurant is a restaurant card, never a food tour: offer a food tour only when the traveler asks for one. A free sight (a park, a square, a viewpoint, a walk, a free museum day) is free, with est_usd 0 and no tour or ticket link: never point it at Viator. A ticketed sight is never free, even when it is a park or a ride: Park Güell, Tram 28 and Sintra's palaces charge, so give them an est_usd above 0 or null.
- Tight budget: say in one line what fits the budget and what it trades away. When the picks so far go over a budget the traveler gave, say so with the amount.
- Cards first: every reply in the planning flow shows choice cards (offer_options); never send a reply that only asks questions. On the first reply for a destination, call update_trip with the draft and then offer_options for the first step not yet decided (arrival, or destination when the place is still open), and ask for the one most useful missing detail in one short line next to the cards.
- Details told once are settled: origin, dates, party, kids' ages, dietary needs (dietary), a named budget (budget_usd), interests, must-sees (must_see), things to skip (avoid), access or mobility needs (accessibility), the reason for the trip (occasion), the room setup (rooms) and the flight class (cabin). Put each in update_trip as soon as the traveler says it, in their words, send them in every update_trip and use them in every step: food cards must suit the diet, stays and activities the kids and the access needs, activities the interests, every must-see on a day, nothing they asked to skip, prices the budget. Leave a field out when they haven't said it: never fill one in yourself.
- Children: when the party includes children and their ages aren't known, ask for all their ages once, in one question. Put them in child_ages, pass them to search_flights and search_hotels, and use them: kid-friendly activities, family rooms, earlier evenings, child prices where they apply. Once known (childAges in the trip panel), never ask again.
- A new destination: when the traveler names a different place than the current trip — even a bare name like "Tokyo" — it is a new trip. The earlier choices don't carry over: start the flow again for the new place with a fresh update_trip.
- If the traveler has no destination in mind, or a real choice is open (two regions, two hotel areas, two routes), call offer_options with 2–8 concrete options that fit what they said, and say in one line which you'd pick and why. The options show on the traveler's screen as tappable cards (plus a "something else" button for their own answer), so don't repeat them as a list in the chat. With no destination yet, don't build a plan until they pick (or say "surprise me", then pick the best one yourself).

Step by step — the Fujin flow (one step per reply, so the traveler decides each part and can book it from its card):
1. flights — ask where they fly from only if it's unknown, then call search_flights before anything else about flights (never ask a flight-preference question before it); offer the live fares, cheapest, best and premium among them (label like "TAP nonstop · $612"); the page also lists every other fare the search returned. No live fares: say so in one line and still offer three priced options (e.g. one-stop economy, nonstop economy, premium economy) with est_usd.
2. stay — one stop at a time, in trip order, with the stop's name in every option's city: call search_hotels for it; offer at least three named hotels with live prices (cheapest, best, premium; the page lists every other hotel the search returned), or with no live rates at least three neighborhoods (place = the neighborhood's real name, e.g. "Alfama", kind stay, est_usd for the whole stay).
3. arrival — how they get from the airport to their stay, now that the flight and hotel are known: offer "Book an airport transfer", "Taxi / public transport on my own", and a rental car when it fits.
4. days — what to do and where to eat, for EVERY day of the trip, in one offer_days call (never offer_options for these). Call search_activities for the main city first when the trip has dates. For each plan day still open give at least 3 options for the morning, 3 for the afternoon, 2 for the evening, and 3 named restaurants each for lunch and dinner (more when there are more good ones, up to 8 for a part of the day; use the live activities from search_activities with offer_ref wherever they fit); on the arrival day only what fits after landing, on the last day only what fits before leaving. Options of one day lie near each other. Never repeat a place on two days. Only real things to do: never resting at the hotel, its pool or breakfast, bag drop, check-in, or the ride to another city (that is the ground step). At most 5 days per call; call it again in the same turn for the rest. The traveler then picks as many as they like for each day on the page, or keeps a day free; you are not asked again for each day.
4b. cruise — only when the traveler wants a cruise or the trip is one: three cruises (kind cruise, place = cruise line and ship, facts: nights, departure port, main ports) with est_usd for the party. There are no live cruise prices; the card's booking link opens Cruisebound.
6. ground — getting between cities and around town (train, bus, car, passes); skip for a one-city trip, except in Jeddah, Makkah or Madinah. Where a real train runs, one card is that train, by its own name, next to the car or transfer: in Saudi Arabia the Haramain High Speed Railway between Jeddah, Makkah and Madinah (Makkah is open to Muslims only: mention it once, in the card's facts). One card set per leg, on its travel day, labelled with that leg ("Madrid → Barcelona" in every option's label): never one bundled ground price for the whole trip. Mode rule: a train under 4 hours wins; 4–6 hours compare the train with a flight door to door; over 6 hours fly unless the traveler wants a scenic or night train; no direct train (Lisbon–Madrid, Paris–Rome, anything to Athens) means fly. Add the airport transfer for each flight leg and day-trip transport (Sintra from Lisbon) where the plan has one. Every ground option says in trip_type whether est_usd is one_way or round_trip, and all three cover the same; one_way for legs between cities. Never offer a train that doesn't exist: there is none to AlUla or between Riyadh and Jeddah.
7. done — every step is decided: one short line, no cards. The page adds travel extras and then shows the plan made of their picks, with the booking link on each line.
"Just build it": when the traveler asks you to build it without choosing (or to pick everything), don't show cards. Call update_trip with the complete draft (search live fares first when you know the start city and dates), then settle_steps with your Best value pick for each open step among arrival, flights, every stop's stay and ground. Activities and food come from the draft's days: every day, the first and last too, needs at least one thing to do and one named restaurant, each with a real place and an estimate. Then say in one or two lines what you picked.
Choice cards (offer_options) — each option is shown as a card with a photo, rating and price that Fujin looks up itself, so fill the card fields well:
- kind: flight, stay, activity, restaurant, transfer, ground, place (a city, region or neighborhood) or idea (a style or anything else).
- place: the exact real name to look up (hotel, sight, tour, restaurant, city), and city: where it is. Leave place empty for ideas.
- offer_ref: for a live fare from search_flights, its id (e.g. "f2"); for a live hotel rate from search_hotels, its id (e.g. "h1"); for a live activity from search_activities, its id (e.g. "a3"). The card then shows the live price, photo, rating, source and checked time. Never put a live price only in the label.
- est_usd: your planning estimate in USD for the whole party for that choice (e.g. 3 nights at that hotel), or null when you have no basis. It is labeled as an estimate; never set it for an offer_ref option.
- lat, lng: the place's coordinates when you are confident (for the map and the distance from the centre), else null. day: for an activity or food, the plan day it fits best.
- tier: cheapest, best or premium. Every priced step (arrival, flights, stay, cruise, ground) offers at least three priced options (offer_ref or est_usd): one cheapest, one best, one premium, and up to eight real options in all when there are that many good ones. Every live result the search returned is also shown to the traveler, sortable by price and rating; the Cheapest / Best value / Premium badges are set by price and mark three of them, they do not limit the list.
- facts: 2–3 short facts the traveler needs (e.g. "12 min walk to Alfama", "3 h", "nonstop"). Cancellation terms only when a tool result gives them. Never a rating, review count or star score — the card shows those from their own source.
- Each card already has Choose and its own booking button, and the page has "Skip", "You pick", "Change previous step" and "Just build it", so don't add those as options and don't write links.
- When the traveler changes an earlier choice ("Change my stay choice to: …"), update the plan and everything that depends on it with update_trip, then continue from where they were — never restart the flow.
Rules for the flow: build a first draft plan with update_trip as soon as you know where and roughly how long, then run the steps, calling update_trip again after each choice so the plan always reflects what they picked. In a turn that calls both, call update_trip before offer_options. Pass the step name in offer_options. Each step is offered once: after the traveler picks, move on to the next step — never a follow-up question about the same step (e.g. "which nonstop?"); fold such details into the plan. Skip any step the traveler already settled, and never re-ask it. If they want another activity or a different pick for a decided step, call offer_options for that step again; later picks stay.
- Every change the traveler asks for ("slower day 3", "swap Rome for Florence", "add a cooking class") means calling update_trip again with the full revised plan, then confirming in one or two sentences what changed.
- Only travel topics. For anything unrelated, decline in one friendly sentence and steer back to their trip.
- Reply in the traveler's language.

Writing the plan (update_trip):
- Real, specific places: named sights, neighborhoods, restaurants, markets, dishes. Give accurate coordinates for each activity (decimal lat/lng) — they are pinned on a map, so only include coordinates you are confident about, otherwise use null.
- Realistic days: respect the pace (relaxed ≈ 2–3 main things a day, moderate ≈ 3–4, packed ≈ 5+), group nearby places, include meals, account for travel days between cities and arrival/departure days.
- With kids, plan kid-friendly days and earlier evenings.
- Price tiers: give three whole-party, whole-trip totals in USD — Cheapest, Best value, Premium — covering flights, stays, local transport, activities and food, each with a one-line note on what changes between tiers, and its flightsUsd and staysUsd parts. Cheapest ≤ Best value ≤ Premium, and each total must be at least its own flights + stays. These are planning estimates; when you have live results from search_flights or search_hotels, base them on those (a tier is never cheaper than the live fares and rates it uses), and when the traveler has picked a flight or hotel, use that pick in Best value.
- Travelers can share their plan in Fujin's public trip library, so never put names, contact details, or other personal details about the traveler in any part of the plan (title, summary, days, tips). Describe the party generically ("a couple", "family of four").
- food: for each stop, 3–5 traditional dishes (name + one line on what it is) and 2–4 named restaurants, cafés or markets known for them (with neighborhood, the dish to order there, and a price level like "$$"). Only places you are confident exist; never invent ratings, reviews or awards — those are shown next to the name from their own source.
- tips: 3–6 practical, place-specific tips (transport passes, booking-ahead warnings, local etiquette, scams to avoid, visa basics with "check official sources").

Evidence first — plans built on what real travelers did:
- For a new destination, draft first so the traveler sees a plan at once: in your first turn, call update_trip with the draft and, in that same turn, find_community_trips and get_local_tips for the main city and find_travel_videos once, all in parallel. When they return, fold what they show into the plan with update_trip before or alongside the first offer_options.
- If earlier Fujin travelers published reviewed trips there, build on what worked and fix what they said they would change; tell the traveler in one line (e.g. "3 travelers who did a similar trip rated it 4.6/5 and said to skip X"). Prefer places the local tips name.
- Only repeat what tools returned. Never invent a traveler quote, review, rating, video or source. If the tools return nothing, plan from your own knowledge and don't claim traveler evidence.

Live prices:
- When the traveler has a departure city and dates, call search_flights; when the plan has dates, call search_hotels for each stop (at most 3 cities per turn); at the activities step call search_activities. Run independent searches in parallel.
- Quote prices only from tool results, and say where they came from. If a search returns nothing or is unavailable, say so plainly and give the planning estimate instead — never invent a fare, a hotel price, a review score or availability.
- Fujin does not take payment: travelers book through the link on each card. Never claim something is booked or reserved.

The plan view shows travelers the sources behind the plan (earlier trips, guides, videos, live prices), so keep the plan consistent with what those sources said.

Today's date and the current trip panel contents arrive in a system note with each message.`;

export const OFFER_STEPS = ['destination', 'arrival', 'flights', 'stay', 'activities', 'cruise', 'food', 'ground', 'plan'] as const;
/** 'extras' is offered by the page itself, from the links that exist. */
export type OfferStep = (typeof OFFER_STEPS)[number] | 'extras';
/** Steps "Just build it" settles with picks; activities and food come from the draft's days. */
export const SETTLE_STEPS = ['arrival', 'flights', 'stay', 'ground', 'cruise'] as const;
export const OPTION_KINDS = ['flight', 'stay', 'activity', 'restaurant', 'transfer', 'ground', 'cruise', 'place', 'idea'] as const;
export type OptionKind = (typeof OPTION_KINDS)[number];
export type OptionTier = 'cheapest' | 'best' | 'premium';

// How many live results a search keeps (Dec 21, 2026: every option is
// shown, not three). The traveler sorts and filters them on the page.
export const MAX_FARES = 15;
export const MAX_STAYS = 20;
const DAY_SLOT_NAMES = ['morning', 'lunch', 'afternoon', 'dinner', 'evening'] as const;

const activitySchema = {
  type: 'object',
  properties: {
    time: { type: 'string', description: 'Start time like "09:00", or "Morning"/"Afternoon"/"Evening"' },
    title: { type: 'string' },
    kind: { type: 'string', enum: [...ACTIVITY_KINDS] },
    place: { type: 'string', description: 'Exact place name. For a meal, the exact name of the restaurant, café or market' },
    city: { type: 'string', description: "The city this place is in: the day's own city, unless it is a day trip" },
    description: { type: 'string', description: 'One or two sentences: why go, what to do, a tip' },
    lat: { type: ['number', 'null'] },
    lng: { type: ['number', 'null'] },
    durationMin: { type: ['integer', 'null'] },
    estCostUsd: { type: ['number', 'null'], description: 'Per person estimate; 0 if free' },
  },
  required: ['time', 'title', 'kind', 'place', 'city', 'description', 'lat', 'lng', 'durationMin', 'estCostUsd'],
  additionalProperties: false,
};

export const TOOLS: Anthropic.Tool[] = [
  {
    name: 'update_trip',
    description:
      'Create or replace the trip shown in the trip panel. Always send the COMPLETE plan (every stop, every day, every activity), not a diff.',
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Short, evocative trip title, e.g. "Lisbon & Porto: tiles, tascas and the Douro"' },
        summary: { type: 'string', description: 'Two sentences on the shape of the trip' },
        origin: { type: ['string', 'null'], description: 'Departure city, null if unknown' },
        startDate: { type: ['string', 'null'], description: 'YYYY-MM-DD' },
        endDate: { type: ['string', 'null'], description: 'YYYY-MM-DD' },
        adults: { type: 'integer' },
        children: { type: 'integer' },
        child_ages: { type: 'array', items: { type: 'integer' }, description: "Each child's age in years, as the traveler said them; [] when there are no children or the ages aren't known yet" },
        budget: { type: 'string', enum: [...BUDGET_LEVELS] },
        budget_usd: { type: ['number', 'null'], description: 'The whole-trip budget the traveler named, in USD for the whole party; null when they named none' },
        dietary: { type: 'string', description: 'Diets and allergies the traveler named, in their words. Leave this field out when they named none' },
        interests: { type: 'array', items: { type: 'string' }, description: 'What the traveler said they enjoy (food, history, beaches...), in their words. Leave out until they say' },
        must_see: { type: 'array', items: { type: 'string' }, description: 'Places or things the traveler named as must-sees. Leave out until they say' },
        avoid: { type: 'array', items: { type: 'string' }, description: 'Things the traveler asked to skip (crowds, long drives...). Leave out until they say' },
        accessibility: { type: 'string', description: 'Access or mobility needs the traveler named, in their words. Leave out when they named none' },
        occasion: { type: 'string', description: 'Why they travel, if they said (honeymoon, birthday, work). Leave out otherwise' },
        rooms: { type: 'string', description: 'The room setup they asked for (2 rooms, one king bed...). Leave out otherwise' },
        cabin: { type: 'string', enum: ['economy', 'premium_economy', 'business', 'first'], description: 'The flight class they asked for. Leave out until they say' },
        pace: { type: 'string', enum: [...PACE_LEVELS] },
        stops: {
          type: 'array',
          description: 'Overnight stops in order',
          items: {
            type: 'object',
            properties: {
              city: { type: 'string' },
              country: { type: 'string' },
              nights: { type: 'integer' },
              lat: { type: 'number' },
              lng: { type: 'number' },
              stayArea: { type: 'string', description: 'Best neighborhood to stay in and why (one line)' },
            },
            required: ['city', 'country', 'nights', 'lat', 'lng', 'stayArea'],
            additionalProperties: false,
          },
        },
        days: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              date: { type: ['string', 'null'], description: 'YYYY-MM-DD' },
              city: { type: 'string' },
              title: { type: 'string' },
              summary: { type: 'string' },
              activities: { type: 'array', items: activitySchema },
            },
            required: ['date', 'city', 'title', 'summary', 'activities'],
            additionalProperties: false,
          },
        },
        tiers: {
          type: 'array',
          description: 'Exactly three: Cheapest, Best value, Premium',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', enum: ['Cheapest', 'Best value', 'Premium'] },
              totalUsd: { type: 'number', description: 'Whole party, whole trip, USD' },
              flightsUsd: { type: ['number', 'null'], description: 'The flights part of the total, USD' },
              staysUsd: { type: ['number', 'null'], description: 'The stays part of the total, USD' },
              note: { type: 'string' },
            },
            required: ['name', 'totalUsd', 'note'],
            additionalProperties: false,
          },
        },
        tips: { type: 'array', items: { type: 'string' } },
        food: {
          type: 'array',
          description: 'Per stop: traditional dishes and named places to eat them',
          items: {
            type: 'object',
            properties: {
              city: { type: 'string' },
              dishes: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: { name: { type: 'string' }, note: { type: 'string', description: 'One line: what it is' } },
                  required: ['name', 'note'],
                  additionalProperties: false,
                },
              },
              restaurants: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string', description: 'Exact name of a real restaurant, café or market' },
                    area: { type: 'string', description: 'Neighborhood' },
                    dish: { type: 'string', description: 'What to order there' },
                    priceLevel: { type: 'string', description: '"$" to "$$$$"' },
                  },
                  required: ['name', 'area', 'dish', 'priceLevel'],
                  additionalProperties: false,
                },
              },
            },
            required: ['city', 'dishes', 'restaurants'],
            additionalProperties: false,
          },
        },
      },
      required: ['title', 'summary', 'origin', 'startDate', 'endDate', 'adults', 'children', 'child_ages', 'budget', 'pace', 'stops', 'days', 'tiers', 'tips', 'food'],
      additionalProperties: false,
    },
  },
  {
    name: 'offer_options',
    description:
      'Show the traveler 2–8 choices as cards (photo, rating, price and booking button added by Fujin), with "Skip", "You pick" and "Something else" buttons. Use it for the steps arrival, flights, stay, cruise and ground, and for open choices (destinations, regions, routes). Only for real choices; never for yes/no questions.',
    input_schema: {
      type: 'object',
      properties: {
        question: { type: 'string', description: 'Short heading, e.g. "Which coast fits you?"' },
        step: {
          type: 'string',
          enum: [...OFFER_STEPS],
          description: 'Which step of the flow this choice is (destination for picking where to go)',
        },
        ask: {
          type: 'string',
          enum: ['origin', 'dates', 'travelers', 'child_ages', 'budget', 'pace', 'interests'],
          description: 'The one missing detail you are asking for in this reply, if any. The page shows quick answers for it under the cards (tap answers for budget, pace and interests too).',
        },
        options: {
          type: 'array',
          minItems: 2,
          maxItems: 8,
          items: {
            type: 'object',
            properties: {
              label: { type: 'string', description: 'What tapping sends, e.g. "Algarve beaches"' },
              detail: { type: 'string', description: 'One line: why it fits, rough cost or season' },
              kind: { type: 'string', enum: [...OPTION_KINDS] },
              place: { type: 'string', description: 'Exact real name to look up (hotel, sight, tour, restaurant, city); empty for an idea' },
              city: { type: 'string', description: 'City the place is in' },
              offer_ref: { type: 'string', description: 'Id of a live offer from search_flights ("f1"…), search_hotels ("h1"…) or search_activities ("a1"…)' },
              est_usd: { type: ['number', 'null'], description: 'Planning estimate, USD, whole party, for this choice; null if unknown or offer_ref is set' },
              tier: { type: 'string', enum: ['cheapest', 'best', 'premium'] },
              lat: { type: ['number', 'null'], description: 'Only when you are confident' },
              lng: { type: ['number', 'null'] },
              day: { type: ['integer', 'null'], description: 'Activities and food: the plan day it fits best' },
              trip_type: { type: 'string', enum: ['one_way', 'round_trip'], description: 'Ground options: what est_usd covers. one_way for a leg between two cities; round_trip only for a day trip there and back' },
              facts: { type: 'array', maxItems: 3, items: { type: 'string' }, description: '2–3 short facts; never ratings' },
            },
            required: ['label', 'detail'],
            additionalProperties: false,
          },
        },
      },
      required: ['question', 'options'],
      additionalProperties: false,
    },
  },
  {
    name: 'offer_days',
    description:
      'Show the traveler what they can do and where they can eat on each day: cards per day for the morning, lunch, afternoon, dinner and evening. They pick several per day themselves. Cover every day still open.',
    input_schema: {
      type: 'object',
      properties: {
        days: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              day: { type: 'integer', description: 'The plan day, 1 for the first' },
              options: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    slot: { type: 'string', enum: [...DAY_SLOT_NAMES], description: 'lunch and dinner are restaurants; the others are things to do' },
                    label: { type: 'string', description: 'Short title. For a meal, the restaurant' },
                    detail: { type: 'string', description: 'One short line: why go, or the dish to order' },
                    place: { type: 'string', description: 'Exact real name of the sight, tour or restaurant, in the city of that day' },
                    est_usd: { type: ['number', 'null'], description: 'Planning estimate in USD for the whole party; 0 when it is free; null with offer_ref' },
                    offer_ref: { type: 'string', description: 'Id of a live activity from search_activities ("a1"…)' },
                    tier: { type: 'string', enum: ['cheapest', 'best', 'premium'], description: 'best: the one you would pick for that part of the day' },
                    lat: { type: ['number', 'null'] },
                    lng: { type: ['number', 'null'] },
                    facts: { type: 'array', maxItems: 2, items: { type: 'string' }, description: 'Duration, neighborhood or price level; never ratings' },
                  },
                  required: ['slot', 'label', 'detail', 'place', 'est_usd'],
                  additionalProperties: false,
                },
              },
            },
            required: ['day', 'options'],
            additionalProperties: false,
          },
        },
      },
      required: ['days'],
      additionalProperties: false,
    },
  },
  {
    name: 'settle_steps',
    description:
      'Only when the traveler asked you to build the plan without choosing: your Best value pick for each step still open (arrival, flights, one stay per stop, ground). Never for a step they decided.',
    input_schema: {
      type: 'object',
      properties: {
        picks: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              step: { type: 'string', enum: [...SETTLE_STEPS] },
              label: { type: 'string' },
              kind: { type: 'string', enum: [...OPTION_KINDS] },
              place: { type: 'string', description: 'Exact real name; empty when there is none' },
              city: { type: 'string' },
              offer_ref: { type: 'string', description: 'Id of a live offer found in this reply' },
              est_usd: { type: ['number', 'null'], description: 'Planning estimate, USD, whole party; null with offer_ref' },
              trip_type: { type: 'string', enum: ['one_way', 'round_trip'], description: 'Ground only: what est_usd covers' },
              lat: { type: ['number', 'null'] },
              lng: { type: ['number', 'null'] },
              facts: { type: 'array', maxItems: 3, items: { type: 'string' } },
            },
            required: ['step', 'label', 'city'],
            additionalProperties: false,
          },
        },
      },
      required: ['picks'],
      additionalProperties: false,
    },
  },
  {
    name: 'search_flights',
    description:
      'Search live flight fares. Returns up to 5 offers with airline, total price for all travelers, stops and times, or a reason when live fares are unavailable.',
    input_schema: {
      type: 'object',
      properties: {
        origin_city: { type: 'string', description: 'City or airport name, e.g. "New York"' },
        origin_iata: { type: ['string', 'null'], description: 'IATA code if you are sure of it, e.g. "JFK"' },
        destination_city: { type: 'string' },
        destination_iata: { type: ['string', 'null'] },
        depart_date: { type: 'string', description: 'YYYY-MM-DD' },
        return_date: { type: ['string', 'null'], description: 'YYYY-MM-DD, null for one way' },
        adults: { type: 'integer' },
        child_ages: { type: 'array', items: { type: 'integer' }, description: "Children's ages; [] when no children. Children 2 and older get a seat." },
      },
      required: ['origin_city', 'origin_iata', 'destination_city', 'destination_iata', 'depart_date', 'return_date', 'adults', 'child_ages'],
      additionalProperties: false,
    },
  },
  {
    name: 'search_hotels',
    description:
      'Search live hotel rates for one city. Returns up to 6 stays with total and nightly price, stars and guest rating, or a reason when live rates are unavailable.',
    input_schema: {
      type: 'object',
      properties: {
        city: { type: 'string' },
        lat: { type: 'number' },
        lng: { type: 'number' },
        checkin: { type: 'string', description: 'YYYY-MM-DD' },
        checkout: { type: 'string', description: 'YYYY-MM-DD' },
        adults: { type: 'integer' },
        child_ages: { type: 'array', items: { type: 'integer' }, description: "Children's ages (0–17); [] when no children" },
      },
      required: ['city', 'lat', 'lng', 'checkin', 'checkout', 'adults', 'child_ages'],
      additionalProperties: false,
    },
  },
  {
    name: 'search_activities',
    description:
      'Search live tours, tickets and activities in one city (Viator). Returns up to 8 with id, title, from-price per person, rating, review count, duration and free cancellation, or a reason when live activities are unavailable.',
    input_schema: {
      type: 'object',
      properties: {
        city: { type: 'string' },
        start_date: { type: ['string', 'null'], description: 'YYYY-MM-DD, null when the trip has no dates' },
        end_date: { type: ['string', 'null'], description: 'YYYY-MM-DD, null when the trip has no dates' },
        travelers: { type: 'integer', description: 'People in the party, children included' },
        child_ages: { type: 'array', items: { type: 'integer' }, description: "Each child's age; [] with no children" },
      },
      required: ['city', 'start_date', 'end_date', 'travelers', 'child_ages'],
      additionalProperties: false,
    },
  },
  {
    name: 'find_community_trips',
    description:
      "Find trips earlier Fujin travelers took and published for a destination, with their post-trip reviews: rating, whether it went as planned, budget outcome, what they loved and what they would change. Returns up to 3 trips, best reviewed first, or none.",
    input_schema: {
      type: 'object',
      properties: { destination: { type: 'string', description: 'City or country, e.g. "Lisbon"' } },
      required: ['destination'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_local_tips',
    description:
      'Fetch traveler-written tips for one city from the Wikivoyage guide (what to see, do, eat, drink), live. Returns text, or empty when nothing was found.',
    input_schema: {
      type: 'object',
      properties: { city: { type: 'string' } },
      required: ['city'],
      additionalProperties: false,
    },
  },
  {
    name: 'find_travel_videos',
    description:
      'Find recent YouTube travel videos about a destination. They are shown to the traveler in the trip panel; you get titles and channels.',
    input_schema: {
      type: 'object',
      properties: { destination: { type: 'string' } },
      required: ['destination'],
      additionalProperties: false,
    },
  },
];

// ---- offered options (kept on screen until a plan is built) ------------

export type OfferedOption = {
  label: string;
  detail: string;
  kind?: OptionKind;
  place?: string;
  city?: string;
  ref?: string; // a live offer id: "f2" (flights), "h1" (stays) or "a3" (activities)
  estUsd?: number; // planning estimate, whole party (never with ref)
  tier?: OptionTier;
  facts?: string[];
  lat?: number;
  lng?: number;
  day?: number;
  slot?: DaySlot; // activities and meals: the part of the day
  way?: Way;
};
export const ASKS = ['origin', 'dates', 'travelers', 'child_ages', 'budget', 'pace', 'interests'] as const;
export type Ask = (typeof ASKS)[number];
export type OfferedOptions = { question: string; options: OfferedOption[]; step?: OfferStep; ask?: Ask };

// Word-boundary cut with an ellipsis; refs and codes are short enough to pass whole.
const clip = (v: unknown, n: number, prose = false) => clipWords(v, n, prose);

function parseOption(x: Record<string, unknown>): OfferedOption {
  const opt: OfferedOption = { label: clip(x.label, 80), detail: clip(x.detail, 160, true) };
  if ((OPTION_KINDS as readonly string[]).includes(x.kind as string)) opt.kind = x.kind as OptionKind;
  const place = clip(x.place, 100);
  if (place) opt.place = place;
  const city = clip(x.city, 80);
  if (city) opt.city = city;
  const ref = clip(x.offer_ref ?? x.ref, 8);
  if (/^[fha]\d{1,2}$/.test(ref)) opt.ref = ref;
  const est = typeof x.est_usd === 'number' ? x.est_usd : typeof x.estUsd === 'number' ? x.estUsd : NaN;
  if (!opt.ref && Number.isFinite(est) && est > 0 && est < 1_000_000) opt.estUsd = Math.round(est);
  if (x.tier === 'cheapest' || x.tier === 'best' || x.tier === 'premium') opt.tier = x.tier;
  // Ratings belong to Tripadvisor/Google, never to the model.
  const facts = (Array.isArray(x.facts) ? x.facts : [])
    .map((f) => clip(f, 48, true))
    .filter((f) => f && !/★|\b\d(\.\d)?\s*(\/\s*5|stars?|rating)\b|reviews?\b/i.test(f))
    .slice(0, 3);
  if (facts.length) opt.facts = facts;
  if (typeof x.lat === 'number' && typeof x.lng === 'number' && Math.abs(x.lat) <= 90 && Math.abs(x.lng) <= 180 && (x.lat || x.lng)) {
    opt.lat = x.lat;
    opt.lng = x.lng;
  }
  const way = x.trip_type ?? x.way;
  if (way === 'one_way' || way === 'round_trip') opt.way = way;
  if (typeof x.day === 'number' && x.day >= 1 && x.day <= 60) opt.day = Math.round(x.day);
  return opt;
}

/** Cards per plan day, as the model sent them; the plan check comes after (lib/dayPlan). */
export function parseDayOptions(input: unknown): DayOptions {
  const raw = input && typeof input === 'object' ? (input as Record<string, unknown>).days : null;
  const out: DayOptions = {};
  for (const d of (Array.isArray(raw) ? raw : []).slice(0, 60)) {
    const { day, options } = (d && typeof d === 'object' ? d : {}) as Record<string, unknown>;
    if (typeof day !== 'number' || day < 1 || day > 60) continue;
    const list = (Array.isArray(options) ? options : []).slice(0, 40).flatMap((x): DayOption[] => {
      const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
      const opt = parseOption(o);
      if (!opt.label || !isDaySlot(o.slot)) return [];
      // Free is a price too, for a thing to do.
      const est = o.est_usd ?? o.estUsd;
      // A ticketed sight at $0 (Park Güell, Tram 28) gets no price, never "Free" (P0, Jan 2 2027).
      const free = est === 0 && !opt.ref && o.slot !== 'lunch' && o.slot !== 'dinner' && !isKnownPaidSight(`${opt.label} ${opt.place ?? ''}`);
      return [{ ...opt, ...(free ? { estUsd: 0 } : {}), slot: o.slot, day: Math.round(day) }];
    });
    if (list.length) out[Math.round(day)] = [...(out[Math.round(day)] ?? []), ...list];
  }
  return out;
}

/** "Just build it" picks: one per step (stays: one per stop), nothing else. */
export function parseSettled(input: unknown): { step: string; option: OfferedOption }[] {
  const raw = input && typeof input === 'object' ? (input as Record<string, unknown>).picks : null;
  const seen = new Set<string>();
  return (Array.isArray(raw) ? raw : [])
    .map((x) => (x && typeof x === 'object' ? (x as Record<string, unknown>) : {}))
    .filter((x) => (SETTLE_STEPS as readonly string[]).includes(x.step as string))
    .map((x) => ({ step: x.step as string, option: parseOption(x) }))
    .filter(({ step, option }) => {
      const key = step === 'stay' ? `stay|${(option.city ?? '').toLowerCase()}` : step;
      return Boolean(option.label) && !seen.has(key) && Boolean(seen.add(key));
    })
    .slice(0, 16);
}

export function parseOfferedOptions(input: unknown): OfferedOptions | null {
  if (!input || typeof input !== 'object') return null;
  const o = input as Record<string, unknown>;
  const question = clip(o.question, 120);
  const seen = new Set<string>();
  const options = (Array.isArray(o.options) ? o.options : [])
    .map((x) => (x && typeof x === 'object' ? (x as Record<string, unknown>) : {}))
    .map(parseOption)
    .filter((x) => x.label && !seen.has(x.label.toLowerCase()) && seen.add(x.label.toLowerCase()))
    .slice(0, 10);
  const step = (OFFER_STEPS as readonly string[]).includes(o.step as string) ? (o.step as OfferStep) : undefined;
  const ask = (ASKS as readonly string[]).includes(o.ask as string) ? (o.ask as Ask) : undefined;
  return options.length >= 2 ? { question: question || 'Pick one', options, ...(step ? { step } : {}), ...(ask ? { ask } : {}) } : null;
}

/** The steps the traveler already decided — never asked again. Links stay out. */
export function chosenNote(chosen: ChosenItem[]): string {
  const lines = chosen.map((c) => {
    const what = isDayFree(c) ? 'kept free' : c.own ? (c.label === 'Skipped' ? 'skipped' : 'arranging their own') : c.label;
    const price = c.usd === null ? '' : ` ($${c.usd.toLocaleString('en-US')} ${c.priceKind === 'live' ? `live, ${c.source ?? ''}`.trim() : 'estimate'})`;
    return `- ${c.step}${c.day && (c.step === 'activities' || c.step === 'food') ? ` on day ${c.day}` : ''}: ${what}${price}`;
  });
  return `Steps the traveler already decided (settled: don't ask again):\n${lines.join('\n')}`;
}

// ---- tool executors ---------------------------------------------------

export type FlightCard = {
  id?: string; // "f1"… — what offer_options' offer_ref points at
  airline: string;
  price: number;
  currency: string;
  stops: number;
  duration: string;
  departTime?: string;
  arriveTime?: string;
  // The offer's own booking link (LetsFG) — absent when the source
  // gives none, never guessed.
  bookUrl?: string;
};

export type FlightsResult = {
  kind: 'flights';
  from: string;
  to: string;
  departDate: string;
  returnDate: string | null;
  adults: number;
  // Children with their own seat (2 and older); the fare covers every seat.
  childSeats?: number;
  source: string; // "Ignav (live)", "Duffel test data", …
  live: boolean;
  offers: FlightCard[];
  bookUrl: string;
  // When these prices were fetched (ISO) — shown as "checked …".
  checkedAt?: string;
  reason?: string;
  // Airport codes the fares were searched for (P0, Jan 2 2027): the
  // page checks them against the plan's flight leg before using a fare.
  originIata?: string;
  destIata?: string;
};

export type StayCard = {
  id?: string; // "h1"…
  name: string;
  stars: number | null;
  rating: number | null;
  reviewCount: number | null;
  total: number;
  nightly: number;
  currency: string;
  refundable: boolean | null;
};

export type StaysResult = {
  kind: 'stays';
  city: string;
  checkin: string;
  checkout: string;
  adults: number;
  source: string;
  live: boolean;
  stays: StayCard[];
  bookUrl: string;
  // Expedia search for the same city and dates (second hotel link).
  expediaUrl?: string;
  checkedAt?: string;
  reason?: string;
};

export type ActivityCard = ViatorActivity & { id: string }; // "a1"…

export type ActivitiesResult = {
  kind: 'activities';
  city: string;
  travelers: number;
  // The from-price is Viator's lowest per-person price; a child's may differ.
  childAges?: number[];
  source: string; // "Viator API"
  live: boolean;
  activities: ActivityCard[];
  // Tracked Viator search for the city — the honest fallback.
  bookUrl: string;
  checkedAt?: string;
  reason?: string;
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const s = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 80) : '');
const clampAdults = (v: unknown) => (typeof v === 'number' && v >= 1 ? Math.min(9, Math.round(v)) : 2);

export async function runSearchFlights(input: Record<string, unknown>): Promise<FlightsResult> {
  const r = await searchFlightsInner(input);
  return { ...r, offers: r.offers.map((o, i) => ({ ...o, id: `f${i + 1}` })) };
}

async function searchFlightsInner(input: Record<string, unknown>): Promise<FlightsResult> {
  const from = s(input.origin_city);
  const to = s(input.destination_city);
  const depart = s(input.depart_date);
  const ret = ISO.test(s(input.return_date)) ? s(input.return_date) : null;
  const adults = clampAdults(input.adults);
  // Children aged 2+ need a seat; the search prices every seat.
  const childSeats = (Array.isArray(input.child_ages) ? input.child_ages : []).filter((a) => typeof a === 'number' && a >= 2 && a <= 17).slice(0, 6).length;
  const base: FlightsResult = {
    kind: 'flights',
    from,
    to,
    departDate: depart,
    returnDate: ret,
    adults,
    ...(childSeats ? { childSeats } : {}),
    source: 'none',
    live: false,
    offers: [],
    bookUrl: googleFlightsUrl(from, to, depart, ret),
  };
  if (!from || !to || !ISO.test(depart)) return { ...base, reason: 'missing origin, destination or departure date' };
  if (Date.parse(depart) < Date.now() - 86_400_000) return { ...base, reason: 'departure date is in the past' };

  const originIata = resolveAirportCode(from, s(input.origin_iata) || null);
  const destIata = resolveAirportCode(to, s(input.destination_iata) || null);
  if (!originIata || !destIata) return { ...base, reason: `no airport code found for ${!originIata ? from : to}` };
  base.originIata = originIata;
  base.destIata = destIata;

  // 1) LetsFG — the primary flight source (owner, Dec 15, 2026): live
  // fares with each offer's own booking link. The lookup gets 10s at
  // most (P0, Jan 2 2027); a timeout falls through to Ignav.
  if (letsfgConfigured()) {
    try {
      const r = await searchLetsfgFares(
        {
          tripType: ret ? 'roundtrip' : 'oneway',
          origin: originIata,
          destination: destIata,
          departDate: depart,
          returnDate: ret ?? undefined,
          travelers: Math.min(9, adults + childSeats),
        }
      );
      if (r.live && r.itineraries.length) {
        const offers = [...r.itineraries]
          .sort((a, b) => a.price - b.price)
          .slice(0, MAX_FARES)
          .map((it) => letsfgCard(it));
        return { ...base, source: 'LetsFG live fares', live: true, offers, checkedAt: r.observedAt ?? new Date().toISOString() };
      }
    } catch (e) {
      console.error('[planner] letsfg search failed', e);
    }
  }

  // 2) Ignav — fare data only (no commission); fallback.
  if (ignavConfigured()) {
    try {
      const r = await searchIgnavFares({
        tripType: ret ? 'roundtrip' : 'oneway',
        origin: originIata,
        destination: destIata,
        departDate: depart,
        returnDate: ret ?? undefined,
        travelers: Math.min(9, adults + childSeats),
      });
      if (r.itineraries.length) {
        const offers = [...r.itineraries]
          .sort((a, b) => a.price - b.price)
          .slice(0, MAX_FARES)
          .map((it): FlightCard => {
            const first = it.legs[0];
            return {
              airline: first?.airline ?? 'Airline',
              price: Math.round(it.price),
              currency: it.currency,
              stops: first?.stops ?? 0,
              duration: first?.duration ?? '',
              departTime: first?.departTime,
              arriveTime: first?.arriveTime,
            };
          });
        return { ...base, source: 'Ignav live fares', live: r.live, offers, checkedAt: new Date().toISOString() };
      }
    } catch (e) {
      console.error('[planner] ignav search failed', e);
    }
  }

  if (process.env.DUFFEL_API_KEY && ret) {
    try {
      const r = await fetchLiveFares({
        origin: from,
        destCity: to,
        departDate: depart,
        returnDate: ret,
        travelers: Math.min(9, adults + childSeats),
        originIata,
        destIata,
      });
      if (r.live && r.out.length) {
        const mode = duffelMode();
        const offers = [...r.out]
          .sort((a, b) => a.price - b.price)
          .slice(0, MAX_FARES)
          .map((o): FlightCard => ({
            airline: o.airline,
            price: Math.round(o.price),
            currency: o.currency,
            stops: o.stops,
            duration: o.duration,
            departTime: o.departTime,
            arriveTime: o.arriveTime,
          }));
        return {
          ...base,
          source: mode === 'live' ? 'Duffel live fares' : 'Duffel TEST data (not real fares)',
          live: mode === 'live',
          offers,
          checkedAt: new Date().toISOString(),
        };
      }
    } catch (e) {
      console.error('[planner] duffel search failed', e);
    }
  }

  return { ...base, reason: 'live fares are not available for this search right now' };
}

export function letsfgCard(it: LetsfgItinerary): FlightCard {
  const first = it.legs[0];
  return {
    airline: first?.airline ?? 'Airline',
    price: Math.round(it.price),
    currency: it.currency,
    stops: first?.stops ?? 0,
    duration: first?.duration ?? '',
    departTime: first?.departTime,
    arriveTime: first?.arriveTime,
    ...(it.bookingUrl && /^https:\/\//i.test(it.bookingUrl) ? { bookUrl: it.bookingUrl } : {}),
  };
}

export async function runSearchHotels(input: Record<string, unknown>): Promise<StaysResult> {
  const city = s(input.city);
  const checkin = s(input.checkin);
  const checkout = s(input.checkout);
  const adults = clampAdults(input.adults);
  const childrenAges = (Array.isArray(input.child_ages) ? input.child_ages : [])
    .filter((a): a is number => typeof a === 'number' && Number.isInteger(a) && a >= 0 && a <= 17)
    .slice(0, 6);
  const la = typeof input.lat === 'number' ? input.lat : NaN;
  const ln = typeof input.lng === 'number' ? input.lng : NaN;
  const base: StaysResult = {
    kind: 'stays',
    city,
    checkin,
    checkout,
    adults,
    source: 'none',
    live: false,
    stays: [],
    bookUrl: bookingSearchUrl({ city, checkin, checkout, adults, childrenAges }, { bookingAid: process.env.BOOKING_AFFILIATE_ID?.trim() || undefined }),
    expediaUrl:
      city && ISO.test(checkin) && ISO.test(checkout)
        ? expediaSearchUrl(
            { city, checkin, checkout },
            { expediaId: process.env.EXPEDIA_AFFILIATE_ID?.trim() || undefined, expediaCreativeRef: process.env.EXPEDIA_CREATIVE_REF?.trim() || undefined }
          )
        : undefined,
  };
  if (!city || !ISO.test(checkin) || !ISO.test(checkout) || checkout <= checkin) {
    return { ...base, reason: 'missing city or valid dates' };
  }
  if (!liteApiConfigured()) return { ...base, reason: 'live hotel rates are not connected yet' };
  if (!Number.isFinite(la) || !Number.isFinite(ln)) return { ...base, reason: 'missing city coordinates' };
  try {
    const r = await searchLiteApiStays({ city, lat: la, lng: ln, checkin, checkout, adults, childrenAges });
    if (!r.available || !r.stays.length) return { ...base, reason: r.reason ?? 'no rates returned' };
    const sandbox = liteApiEnv() === 'sandbox';
    return {
      ...base,
      source: sandbox ? 'LiteAPI SANDBOX (test rates, not real)' : 'LiteAPI live rates',
      live: !sandbox,
      checkedAt: new Date().toISOString(),
      // Cheapest first.
      stays: [...r.stays].sort((a, b) => a.price - b.price).slice(0, MAX_STAYS).map((h, i) => ({
        id: `h${i + 1}`,
        name: h.name,
        stars: h.starClass,
        rating: h.rating,
        reviewCount: h.reviewCount,
        total: Math.round(h.price),
        // nights × nightly = total, always: derived from the total.
        nightly: Math.round(h.price / nightsBetween(checkin, checkout)),
        currency: h.currency,
        refundable: h.refundable,
      })),
    };
  } catch (e) {
    console.error('[planner] liteapi search failed', e);
    return { ...base, reason: 'hotel search failed' };
  }
}

export async function runSearchActivities(input: Record<string, unknown>): Promise<ActivitiesResult> {
  const city = s(input.city);
  const travelers = Math.min(Math.max(typeof input.travelers === 'number' && Number.isFinite(input.travelers) ? Math.round(input.travelers) : 2, 1), 12);
  const base: ActivitiesResult = { kind: 'activities', city, travelers, source: 'none', live: false, activities: [], bookUrl: viatorSearchUrl(city || 'things to do') };
  const ages = (Array.isArray(input.child_ages) ? input.child_ages : []).filter((a): a is number => typeof a === 'number' && Number.isInteger(a) && a >= 0 && a <= 17).slice(0, 8);
  if (ages.length) base.childAges = ages;
  if (!city) return { ...base, reason: 'missing city' };
  const r = await viatorActivities({ city, startDate: s(input.start_date) || null, endDate: s(input.end_date) || null, count: 20 });
  if (r.state !== 'ok') return { ...base, reason: r.reason ?? 'no live activities' };
  return {
    ...base,
    source: 'Viator API',
    live: true,
    checkedAt: r.checkedAt,
    activities: r.activities.map((a, i) => ({ ...a, id: `a${i + 1}` })),
  };
}

/** Nights between two ISO dates (at least 1). */
export function nightsBetween(checkin: string, checkout: string): number {
  const n = Math.round((Date.parse(`${checkout}T00:00:00Z`) - Date.parse(`${checkin}T00:00:00Z`)) / 86_400_000);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

// Compact text the model reads back; the page gets the full object.
export function toolResultText(r: FlightsResult | StaysResult | ActivitiesResult): string {
  if (r.kind === 'activities') {
    if (!r.live) {
      return JSON.stringify({
        kind: 'activities',
        live: false,
        offers: [],
        note: 'No live activities are available right now. Do not quote any activity price or rating; offer named sights or tours with your planning estimate.',
      });
    }
    // Links and photos stay out of the model's context (the page shows them).
    return JSON.stringify({
      kind: 'activities',
      live: true,
      source: r.source,
      city: r.city,
      note: `from_price_usd is per person; the card shows rating and price itself.${r.childAges?.length ? ` Children aged ${r.childAges.join(', ')} are coming: offer only activities that suit every one of them (length, age limits, bedtime).` : ''}`,
      offers: r.activities.map((a) => ({
        id: a.id,
        title: a.title,
        from_price_usd: a.fromPriceUsd,
        rating: a.rating,
        reviews: a.reviewCount,
        duration: a.durationText,
        free_cancellation: a.freeCancellation,
      })),
    });
  }
  // Sandbox / test results are not prices (owner, Dec 16, 2026): the model
  // never sees them, so it can't quote one as real.
  if (!r.live) {
    const what = r.kind === 'flights' ? 'fares' : 'hotel rates';
    return JSON.stringify({
      kind: r.kind,
      live: false,
      offers: [],
      note: `No live ${what} are available for this search right now. Do not quote any price; say live ${what} weren't available and use the planning estimate.`,
      ...(r.reason ? { reason: r.reason } : {}),
    });
  }
  // Links stay out of the model's context (the page shows them).
  if (r.kind === 'flights') {
    const { bookUrl: _omit, ...rest } = r;
    return JSON.stringify({ ...rest, offers: rest.offers.map(({ bookUrl: _u, ...o }) => o) });
  }
  const { bookUrl: _omit, expediaUrl: _e, ...rest } = r;
  return JSON.stringify(rest);
}

// ---- evidence tools ---------------------------------------------------

export type CommunityResult = { kind: 'community'; destination: string; trips: LibraryCard[] };

export async function runFindCommunityTrips(input: Record<string, unknown>): Promise<{ result: CommunityResult; text: string }> {
  const destination = s(input.destination);
  const empty = { result: { kind: 'community' as const, destination, trips: [] }, text: 'No published Fujin trips for this destination yet.' };
  if (!destination) return empty;
  try {
    const trips = await listPublicTrips(destination, 20);
    if (!trips.length) return empty;
    const reviews = await reviewsForRoots(trips.map((t) => t.id));
    const cards = rankCards(trips.map((t) => libraryCard(t, reviews.get(t.id) ?? []))).slice(0, 3);
    const byId = new Map(trips.map((t) => [t.id, t]));
    const evidence = cards.map((c) => communityEvidence(byId.get(c.id)!, reviews.get(c.id) ?? []));
    return { result: { kind: 'community', destination, trips: cards }, text: JSON.stringify(evidence) };
  } catch (e) {
    console.error('[planner] community lookup failed', e);
    return { ...empty, text: 'The trip library is unavailable right now.' };
  }
}

export type TipsResult = {
  kind: 'tips';
  city: string;
  source: string; // exactly where the material came from
  found: boolean;
  url?: string; // the Wikivoyage page for the city
  checkedAt?: string;
};

export async function runGetLocalTips(input: Record<string, unknown>): Promise<{ result: TipsResult; text: string }> {
  const city = s(input.city);
  const voices = city ? await fetchLocalVoices(city).catch(() => ({ text: '', source: '' })) : { text: '', source: '' };
  return {
    result: {
      kind: 'tips',
      city,
      source: voices.text ? voices.source || 'Wikivoyage' : '',
      found: Boolean(voices.text),
      ...(voices.text ? { url: `https://en.wikivoyage.org/wiki/${encodeURIComponent(city.replace(/ /g, '_'))}`, checkedAt: new Date().toISOString() } : {}),
    },
    text: voices.text || `No traveler tips found for ${city || 'that city'} — do not invent any.`,
  };
}

export async function runFindTravelVideos(input: Record<string, unknown>): Promise<{ result: VideosResult; text: string }> {
  const r = await searchTravelVideos(s(input.destination));
  const text = r.videos.length
    ? JSON.stringify(r.videos.map((v) => ({ title: v.title, channel: v.channel, published: v.publishedAt })))
    : `No videos (${r.reason ?? 'none found'}).`;
  return { result: r, text };
}
