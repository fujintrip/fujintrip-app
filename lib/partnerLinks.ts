// Travelpayouts partner links (owner, Dec 20, 2026: "active").
//
// Each is the tracked short link the Travelpayouts dashboard made for one
// brand (tp.st). They open the partner's site, not a search for this trip,
// so every one is labelled exactly "Search on <brand>" (owner rule: no
// homepage link dressed up as a booking link). No price is ever claimed.
//
// Programs still pending (Headout, Rail Europe, Hostelworld, Eatwith,
// TheFork, Walks, Agoda, Booking APAC, Expedia CJ, Civitatis, all Awin
// programs) have no entry: no link and no commission claim until approved.
// Kiwi.com is active but no link was given, so it is not here either.

export const TP_PARTNERS = {
  kiwitaxi: { name: 'Kiwitaxi', url: 'https://kiwitaxi.tp.st/6oOXeQwS', what: 'Airport and city transfers, booked ahead' },
  gettransfer: { name: 'GetTransfer', url: 'https://gettransfer.tp.st/DCBgXpNH', what: 'Private transfers: drivers send offers' },
  yesim: { name: 'Yesim', url: 'https://yesim.tp.st/bx6plj4b', what: 'Travel eSIM' },
  saily: { name: 'Saily', url: 'https://saily.tp.st/ONY59uor', what: 'Travel eSIM' },
  gocity: { name: 'Go City', url: 'https://gocity.tp.st/CNivzu4J', what: 'City passes: many sights for one price' },
  radicalstorage: { name: 'Radical Storage', url: 'https://radicalstorage.tp.st/A5BJvSES', what: 'Luggage storage near the sights' },
  kkday: { name: 'KKday', url: 'https://kkday.tp.st/2FctccNu', what: 'Tours, tickets and day trips' },
  wegotrip: { name: 'WeGoTrip', url: 'https://wegotrip.tp.st/fujQtcUb', what: 'Self-guided audio tours' },
  airhelp: { name: 'AirHelp', url: 'https://airhelp.tp.st/QGYyqWmf', what: 'Compensation for a delayed or cancelled flight' },
  compensair: { name: 'Compensair', url: 'https://compensair.tp.st/gFO4EAOq', what: 'Compensation for a delayed or cancelled flight' },
  economybookings: { name: 'Economybookings', url: 'https://economybookings.tp.st/BX90IVn9', what: 'Rental cars from many companies' },
  autoeurope: { name: 'AutoEurope', url: 'https://autoeurope.tp.st/fH3Lfsez', what: 'Rental cars' },
  qeeq: { name: 'QEEQ', url: 'https://qeeq.tp.st/sv7HDsoU', what: 'Rental cars' },
  localrent: { name: 'Localrent', url: 'https://localrent.tp.st/cHqDELo8', what: 'Rental cars from local companies' },
  bikesbooking: { name: 'BikesBooking', url: 'https://bikesbooking.tp.st/yLkmluSl', what: 'Scooter, motorbike and bike rental' },
} as const;

export type TpPartner = keyof typeof TP_PARTNERS;

export const TP_PARTNER_IDS = Object.keys(TP_PARTNERS) as TpPartner[];

/** Only a Travelpayouts short link counts as tracked. */
export function isTpShortLink(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && /^[a-z0-9]+\.tp\.st$/i.test(u.hostname) && /^\/[A-Za-z0-9]{6,12}$/.test(u.pathname);
  } catch {
    return false;
  }
}

export const tpLabel = (id: TpPartner) => `Search on ${TP_PARTNERS[id].name} ↗`;

export const tpDisclosure = (id: TpPartner) =>
  `You book and pay on ${TP_PARTNERS[id].name}. FujinTrip may earn a commission if you book through this link — it costs you nothing extra.`;

/** The partners a category page or a chat card offers, in order. */
export const TP_BY_CATEGORY: Record<string, TpPartner[]> = {
  transfers: ['kiwitaxi', 'gettransfer'],
  activities: ['kkday', 'wegotrip', 'gocity'],
  cars: ['economybookings', 'autoeurope', 'qeeq', 'localrent', 'bikesbooking'],
  esim: ['yesim', 'saily'],
  luggage: ['radicalstorage'],
  claims: ['airhelp', 'compensair'],
};
