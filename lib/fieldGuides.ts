// The guide section at the bottom of each category page (owner, Dec 26
// 2026): one of the owner's mascot illustrations where it shows that
// very thing (the airplane on Flights, the train on Trains, the car on
// Cars, Paris on Activities, Egypt on Packages; the emblem elsewhere, so
// no alt text ever describes something the picture does not show), and
// original, useful text: a short guide, tips, how Fujin helps, and FAQs.
// Written for travellers first; keywords only where they read naturally.
// Every claim matches what the site does: live prices only where a
// partner shares them, estimates labelled as estimates, and you always
// book and pay on the partner's site.
import type { SceneId } from './brandArt';
import type { FieldId } from './fieldPhotos';

export type FieldGuide = {
  scene: SceneId | null; // null → the Fujin emblem
  heading: string;
  intro: string[];
  tips: string[];
  helps: string[];
  faqs: { q: string; a: string }[];
};

// Taxis has a guide but no field photo of its own (its page opens on a
// city photo), so guides are keyed a little wider than photos.
export type GuideId = FieldId | 'taxis';

export const FIELD_GUIDES: Record<GuideId, FieldGuide> = {
  flights: {
    scene: 'flights',
    heading: 'How to find a good flight without the guesswork',
    intro: [
      'Fares move with the day of the week, the season and how full the plane is. The cheapest ticket is rarely the best one once you add bags, a long layover or an airport far from town, so it pays to compare the whole trip, not just the headline number.',
      'Start with flexible dates if you can. Moving a departure by a day or two often changes the price more than switching airline does.',
    ],
    tips: [
      'Check the fare calendar first: it shows the cheapest one-way fares seen for each day of the month, so you can spot the low days before you search.',
      'Compare nonstop and one-stop options side by side. A short connection can save money; a very long one usually costs you a day.',
      'Look at what the fare includes. Cabin bags, checked bags and seat choice vary by airline and fare type.',
      'Flying into one city and home from another (open-jaw) often saves a long trip back across the country.',
    ],
    helps: [
      'Searches several fare sources at once and shows each price with where it came from and when it was checked.',
      'Labels every price as live, cached or an estimate, so you know what you are looking at.',
      'Sends you to the airline or travel site to book: you pay them directly, never Fujin.',
    ],
    faqs: [
      { q: 'Are the prices on Fujin final?', a: 'No. A live price was seen on the partner’s site when it was checked; fares change, so the price you pay is the one the booking site shows. Cached and estimated prices are labelled as such.' },
      { q: 'Do I book my flight on Fujin?', a: 'No. Fujin compares and links you to the airline or travel site, where you book and pay.' },
      { q: 'What is the fare calendar?', a: 'A month view of the cheapest one-way fares already seen for your route, each with its source and check date. Use it to pick dates, then search for current fares.' },
    ],
  },
  stays: {
    scene: null,
    heading: 'Choosing where to stay: area first, then the hotel',
    intro: [
      'Where you sleep shapes the whole trip. A cheaper room far from the sights can cost more in taxis and time than a slightly dearer one you can walk home to.',
      'Pick the neighbourhood that fits your days first, then compare hotels and apartments within it.',
    ],
    tips: [
      'Compare the total for your dates, including taxes and fees, not the nightly rate alone.',
      'Read the cancellation terms before you book. Free cancellation is worth a little more if your plans might change.',
      'Recent reviews say more than the overall score: look for comments on noise, cleanliness and the bed.',
      'For longer stays, an apartment with a kitchen can lower your food costs.',
    ],
    helps: [
      'Suggests areas to stay in that suit your plan and pace.',
      'Shows live room prices where a partner shares them, and a labelled estimate where it does not.',
      'Links you to the booking site, where you book and pay.',
    ],
    faqs: [
      { q: 'Why does the price change when I click through?', a: 'Room prices change with availability. Fujin shows when each price was checked; the booking site shows the current one.' },
      { q: 'Does Fujin charge a booking fee?', a: 'No. You book and pay on the partner’s site at its price.' },
      { q: 'Can Fujin plan stays across several cities?', a: 'Yes. The AI Planner splits your nights between cities and suggests a stay for each.' },
    ],
  },
  cars: {
    scene: 'cars',
    heading: 'Renting a car abroad: what to check before you drive',
    intro: [
      'A rental car turns a city break into a road trip, but the price you see first is rarely the whole cost. Insurance, fuel policy, one-way fees and young-driver charges all add up.',
      'Compare like with like: the same pick-up place, the same dates and the same cover.',
    ],
    tips: [
      'Choose a full-to-full fuel policy so you only pay for the fuel you use.',
      'Check what the included insurance covers and what the excess is before you add extra cover.',
      'Picking up at an airport is convenient but sometimes dearer than a city office.',
      'Bring the licence and card in the main driver’s name; many countries also ask for an International Driving Permit.',
    ],
    helps: [
      'Tells you whether a car makes sense for each part of your trip, or whether trains are easier.',
      'Links to car rental comparison sites with your city filled in where the site allows it.',
      'Keeps the car days in your day-by-day plan, so pick-up and drop-off fit the route.',
    ],
    faqs: [
      { q: 'Do I need a car for my trip?', a: 'In big cities usually not; for countryside, coasts and national parks often yes. The AI Planner suggests the easiest way for each leg.' },
      { q: 'Where do I book the car?', a: 'On the rental or comparison site Fujin links to. You book and pay there.' },
      { q: 'Can I drop the car in another city?', a: 'Often, for a one-way fee. Check it on the booking site before you confirm.' },
    ],
  },
  trains: {
    scene: 'trains',
    heading: 'Travelling by train between cities',
    intro: [
      'Trains take you from city centre to city centre, with no airport security and room to move. For trips of up to four or five hours they are often as quick as flying, door to door.',
      'High-speed lines in Europe and Asia sell cheaper tickets ahead; regional trains usually cost the same whenever you buy.',
    ],
    tips: [
      'Book high-speed trains early for the lowest fares; regional tickets can wait.',
      'Check which station you arrive at: some cities have several.',
      'Rail passes pay off only with many long journeys; compare with single tickets first.',
      'Night trains save a hotel night and a travel day on long routes.',
    ],
    helps: [
      'Plans the train between each pair of cities in your trip, with the real line and about how long it takes.',
      'Links to the railway’s own site, or a tracked rail search where one is available.',
      'Shows train fares as estimates until you see the price on the booking site.',
    ],
    faqs: [
      { q: 'Are train prices on Fujin live?', a: 'Usually not: train fares are estimates and say so. The booking site shows the real fare.' },
      { q: 'Train or plane?', a: 'Under about five hours by train, the train is often as fast door to door. Fujin suggests one per leg and tells you why.' },
      { q: 'Do I need to reserve a seat?', a: 'On most high-speed and night trains yes; on many regional trains no. The railway’s site says which.' },
    ],
  },
  buses: {
    scene: null,
    heading: 'Getting around by bus and coach',
    intro: [
      'Long-distance coaches are often the cheapest way between cities, and in some regions the only public option. Modern coaches have reclining seats, power and luggage space.',
      'In cities, local buses and airport express buses are usually far cheaper than taxis.',
    ],
    tips: [
      'Book long-distance coaches ahead in busy seasons; fares rise as seats fill.',
      'Allow extra time for traffic, especially around big cities.',
      'Check the luggage allowance: large or extra bags can cost more.',
      'For airports, an express bus or shuttle is often the best value into town.',
    ],
    helps: [
      'Suggests a bus or coach where it is the sensible choice for a leg of your trip.',
      'Links to bus and coach search sites; you book and pay there.',
      'Labels bus fares as estimates until you see them on the booking site.',
    ],
    faqs: [
      { q: 'Is the bus cheaper than the train?', a: 'Often, but slower. Fujin shows both where they exist so you can choose.' },
      { q: 'Can I book a bus on Fujin?', a: 'No. Fujin links to the bus or comparison site, where you book and pay.' },
      { q: 'Are airport buses included in plans?', a: 'Yes, the AI Planner suggests how to get from the airport to your stay.' },
    ],
  },
  activities: {
    scene: 'paris',
    heading: 'Planning things to do: tickets, tours and free sights',
    intro: [
      'Big sights sell out, especially in high season, and timed tickets keep queues short. A little planning turns a day of waiting into a day of seeing.',
      'Mix booked visits with free ones: many churches, parks, markets and viewpoints cost nothing.',
    ],
    tips: [
      'Book timed entry for the most famous sights as soon as your dates are set.',
      'Group sights by neighbourhood to cut travel time between them.',
      'Leave a free half-day: the best moments are often unplanned.',
      'City passes help only if you will visit several paid sights they include.',
    ],
    helps: [
      'Builds each day around the sights you care about, in a sensible order.',
      'Shows tickets and tours from partners with their price and rating where the partner shares them.',
      'Marks free sights as free and links them on the map.',
    ],
    faqs: [
      { q: 'Where do I buy tickets?', a: 'On the partner site Fujin links to, or the attraction’s own site. You pay there.' },
      { q: 'Are the ratings real?', a: 'Ratings come from the partner that sells the activity and show their source. If there is no rating, none is shown.' },
      { q: 'Can I change an activity in my plan?', a: 'Yes. Tap Change on any activity in the AI Planner to see other options.' },
    ],
  },
  food: {
    scene: 'food',
    heading: 'Eating well when you travel',
    intro: [
      'Food is one of the best ways into a place. The local dish at a busy neighbourhood spot usually beats the menu with photos by the main square.',
      'A food tour early in the trip is a quick way to learn what to order for the rest of it.',
    ],
    tips: [
      'Eat where locals queue, and at local meal times.',
      'Learn the names of two or three regional dishes before you go.',
      'Markets are good for breakfast and lunch on a budget.',
      'Book well-known restaurants ahead, especially for dinner at weekends.',
    ],
    helps: [
      'Suggests local dishes and places to try in each city of your plan.',
      'Links food tours from partners, and map links for places to eat.',
      'Keeps meals in your day plan near where you will be.',
    ],
    faqs: [
      { q: 'Does Fujin book restaurants?', a: 'No. It suggests places and links to the map or the restaurant; food tours are booked on the partner’s site.' },
      { q: 'Can it plan for dietary needs?', a: 'Tell the AI Planner, for example vegetarian or halal, and it will take it into account.' },
      { q: 'Are meal costs included in my plan total?', a: 'Only where a priced item such as a food tour is chosen; everyday meals are not added.' },
    ],
  },
  packages: {
    scene: 'egypt',
    heading: 'Packages and guided tours: when they make sense',
    intro: [
      'A guided tour package bundles hotels, transport and visits into one booking with one operator. It is a good fit for complex routes, far-off regions or when you would rather not plan the details.',
      'Planning it yourself gives more freedom and can cost less. Fujin lets you compare both.',
    ],
    tips: [
      'Check exactly what is included: meals, entrance fees, transfers and tips vary.',
      'Look at group size and pace; a small group feels very different from a coach of fifty.',
      'Read recent reviews of the operator, not only the tour.',
      'Compare the package price with a self-planned version of the same route.',
    ],
    helps: [
      'Shows partner tour packages with what is included and not included.',
      'Plans a do-it-yourself version of the same trip so you can compare.',
      'Lets you start from a saved plan another traveller finished, with no AI needed.',
    ],
    faqs: [
      { q: 'Who runs the tour?', a: 'A tour operator, named on each package. You book and pay on the partner’s site.' },
      { q: 'Why are there no prices on some packages?', a: 'Prices and dates change by departure, so they are shown on the partner’s site rather than guessed here.' },
      { q: 'Can I customise a package?', a: 'Use Customise with Fujin AI to plan a similar trip your way.' },
    ],
  },
  cruises: {
    scene: null,
    heading: 'Choosing a cruise',
    intro: [
      'A cruise is a moving hotel: you unpack once and wake up somewhere new. The right ship matters as much as the route, from big resort ships to small expedition vessels.',
      'Compare the total for your cabin, including port fees, taxes and gratuities, not the lead-in price alone.',
    ],
    tips: [
      'Check how long the ship stays in each port and whether it docks or uses tenders.',
      'Inside cabins are cheapest; a balcony matters most on scenic routes.',
      'Book shore excursions early in popular ports, or plan your own.',
      'Fly in a day early so a delayed flight does not mean a missed ship.',
    ],
    helps: [
      'Links to cruise sites from Fujin’s partners, where you compare sailings and book.',
      'Can plan days before and after the cruise around the departure port.',
      'Keeps prices honest: shown only where a partner shares them.',
    ],
    faqs: [
      { q: 'Can I book a cruise on Fujin?', a: 'No. Fujin links to the cruise site, where you book and pay.' },
      { q: 'What does a cruise fare include?', a: 'Usually the cabin, most meals and onboard entertainment; drinks, excursions and gratuities often cost extra. Check the cruise site.' },
      { q: 'Can Fujin plan the city before my cruise?', a: 'Yes. Ask the AI Planner for a day or two in the departure port.' },
    ],
  },
  taxis: {
    scene: null,
    heading: 'Taxis and airport transfers without the stress',
    intro: [
      'The ride from the airport is the first thing you do in a new place, often tired and with bags. Knowing in advance how you will get to your stay, and roughly what it costs, takes most of the stress out of arriving.',
      'A pre-booked transfer gives you a fixed price and a driver waiting at arrivals. A taxi from the official rank is usually fine too; it is the unofficial offers in the arrivals hall that are worth avoiding.',
    ],
    tips: [
      'Compare a pre-booked transfer with the airport train or express bus; for one or two people the train is often cheaper, for a family with bags a transfer can win.',
      'Give the transfer company your flight number so the driver can follow delays.',
      'Check what is included: waiting time, luggage, child seats and tolls can differ.',
      'Use the official taxi rank or a licensed app if you have not booked ahead.',
    ],
    helps: [
      'Suggests how to get from the airport to your stay as part of your plan.',
      'Links to transfer and taxi sites such as Booking.com taxis, Kiwitaxi and GetTransfer; you book and pay there.',
      'Labels transfer prices as estimates until you see them on the booking site.',
    ],
    faqs: [
      { q: 'Can I book a taxi on Fujin?', a: 'No. Fujin links to the transfer or taxi site, where you book and pay.' },
      { q: 'Is a pre-booked transfer more expensive than a taxi?', a: 'Sometimes, but the price is fixed and agreed before you travel. Compare both, and the train, for your airport.' },
      { q: 'Does Fujin earn money on transfer links?', a: 'Fujin may earn a commission on some partner links; it costs you nothing extra.' },
    ],
  },
};
