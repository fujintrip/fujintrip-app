// Real passenger rail lines between places people put on one trip (Dec 19,
// 2026). Owner rule: the ground step never shows only a car or a transfer
// when a real train runs there; a Saudi plan was missing the Haramain High
// Speed Railway. A line is listed only when its trains run today and its
// official site answered when checked. No fares here: they change by date,
// so a card shows the planner's estimate or no price, never a copied one.
//
// Links: Omio (tracked) where Omio sells the trains, else the railway's own
// site, labelled as the official site, earning Fujin nothing.
import { normPlace } from './normPlace';
import type { TripPlan, Way } from './tripPlan';
import { endsAtStart } from './tripLogic';

export type RailLine = {
  id: string;
  name: string; // as travelers know it
  site: string; // "the official … site"
  url: string | null; // null: Omio only
  omio: boolean;
  countries: RegExp;
  cities: string[][]; // each place with its other spellings, first one shown
  look: string; // what to look up for the photo
  facts: string[];
};

const EUROPE = /^(portugal|spain|france|italy|united kingdom|uk|england|scotland|wales|great britain|belgium|netherlands|the netherlands|luxembourg|germany|austria|switzerland|czechia|czech republic|slovakia|hungary|poland|slovenia|croatia|denmark|sweden|norway|finland|ireland)$/;
const USA = /^(usa|us|united states|united states of america)$/;
const one = (names: string) => names.split(', ').map((n) => n.split('/'));
const line = (id: string, name: string, site: string, url: string | null, countries: RegExp, cities: string, look: string, facts: string[] = []): RailLine => ({ id, name, site, url, omio: url === null, countries, cities: one(cities), look, facts });

export const RAIL_LINES: RailLine[] = [
  line('haramain', 'Haramain High Speed Railway', 'Haramain railway', 'https://sar.hhr.sa/', /saudi/, 'Jeddah/Jiddah, Makkah/Mecca, Madinah/Medina/Al Madinah, King Abdullah Economic City/KAEC/Rabigh', 'Haramain High Speed Railway', ['Jeddah city and airport stations']),
  line('sar-east', 'SAR East Train', 'Saudi Arabia Railways', 'https://www.sar.com.sa/', /saudi/, 'Riyadh, Hofuf/Al Hofuf/Hufuf/Al Ahsa/Al Hasa, Abqaiq, Dammam', 'Saudi Arabia Railways'),
  line('sar-north', 'SAR North Train', 'Saudi Arabia Railways', 'https://www.sar.com.sa/', /saudi/, 'Riyadh, Majmaah/Al Majmaah, Buraydah/Qassim/Al Qassim, Hail/Ha il, Al Jouf/Al Jawf/Sakaka, Qurayyat/Al Qurayyat', 'Saudi Arabia Railways'),
  line('tokaido', 'Tokaido-Sanyo-Kyushu Shinkansen', 'Shinkansen smartEX', 'https://smart-ex.jp/en/', /japan/, 'Tokyo, Yokohama, Nagoya, Kyoto, Osaka, Kobe, Himeji, Okayama, Hiroshima, Fukuoka/Hakata, Kumamoto, Kagoshima', 'Shinkansen'),
  line('jr-east', 'JR East Shinkansen', 'JR East', 'https://www.eki-net.com/en/jreast-train-reservation/Top/Index', /japan/, 'Tokyo, Nagano, Kanazawa, Sendai, Morioka, Aomori, Niigata', 'Shinkansen'),
  line('ktx', 'KTX', 'Korail', 'https://www.korail.com/global/eng/main', /korea/, 'Seoul, Daejeon, Daegu, Gyeongju, Busan, Jeonju, Gangneung, Mokpo, Yeosu', 'Korea Train Express'),
  line('thsr', 'Taiwan High Speed Rail', 'Taiwan High Speed Rail', 'https://en.thsrc.com.tw/', /taiwan/, 'Taipei, Taoyuan, Hsinchu, Taichung, Chiayi, Tainan, Kaohsiung', 'Taiwan High Speed Rail'),
  line('china', 'China high-speed rail', 'China Railway 12306', 'https://www.12306.cn/en/index.html', /china|hong kong/, "Beijing, Tianjin, Shanghai, Suzhou, Hangzhou, Nanjing, Xi'an/Xian, Chengdu, Chongqing, Wuhan, Guilin, Guangzhou, Shenzhen, Hong Kong", 'High-speed rail in China'),
  line('oncf', 'ONCF and Al Boraq trains', 'ONCF', 'https://www.oncf-voyages.ma/', /morocco/, 'Tangier/Tanger, Kenitra, Rabat, Casablanca, Marrakesh/Marrakech, Meknes, Fez/Fes', 'Al Boraq'),
  line('srt', 'State Railway of Thailand', 'State Railway of Thailand', 'https://www.dticket.railway.co.th/', /thailand/, 'Bangkok, Ayutthaya, Phitsanulok, Lampang, Chiang Mai, Hua Hin, Surat Thani, Hat Yai', 'State Railway of Thailand'),
  line('vietnam', 'Vietnam Railways', 'Vietnam Railways', 'https://dsvn.vn/', /vietnam|viet nam/, 'Hanoi/Ha Noi, Ninh Binh, Dong Hoi, Hue, Da Nang/Danang, Nha Trang, Ho Chi Minh City/Saigon', 'Vietnam Railways'),
  line('india', 'Indian Railways', 'Indian Railways (IRCTC)', 'https://www.irctc.co.in/', /india/, 'Delhi/New Delhi, Agra, Jaipur, Jodhpur, Udaipur, Varanasi, Mumbai, Ahmedabad, Amritsar, Kolkata, Chennai, Bengaluru/Bangalore', 'Indian Railways'),
  line('whoosh', 'Whoosh high-speed train', 'Whoosh', 'https://ticket.kcic.co.id/', /indonesia/, 'Jakarta, Bandung', 'Whoosh (high-speed rail)'),
  line('kai', 'Kereta Api intercity trains', 'Kereta Api Indonesia', 'https://booking.kai.id/', /indonesia/, 'Jakarta, Bandung, Yogyakarta/Jogja, Surakarta/Solo, Semarang, Surabaya, Malang', 'Kereta Api Indonesia'),
  line('yht', 'YHT high-speed trains', 'TCDD', 'https://ebilet.tcddtasimacilik.gov.tr/', /turk/, 'Istanbul, Eskisehir, Ankara, Konya, Sivas', 'Yüksek Hızlı Tren'),
  line('ktm', 'KTM ETS trains', 'KTM', 'https://online.ktmb.com.my/', /malaysia/, 'Kuala Lumpur, Ipoh, Butterworth', 'KTM ETS'),
  line('srilanka', 'Sri Lanka Railways', 'Sri Lanka Railways', 'https://seatreservation.railway.gov.lk/', /sri lanka/, 'Colombo, Kandy, Nuwara Eliya/Nanu Oya, Ella, Galle', 'Sri Lanka Railways'),
  line('perurail', 'PeruRail', 'PeruRail', 'https://www.perurail.com/', /peru/, 'Cusco/Cuzco, Ollantaytambo, Machu Picchu/Aguas Calientes/Machu Picchu Pueblo', 'PeruRail'),
  line('kenya', 'Madaraka Express', 'Kenya Railways', 'https://metickets.krc.co.ke/', /kenya/, 'Nairobi, Voi, Mombasa', 'Mombasa–Nairobi Standard Gauge Railway'),
  line('israel', 'Israel Railways', 'Israel Railways', 'https://www.rail.co.il/en', /israel/, 'Tel Aviv, Jerusalem, Haifa, Acre/Akko', 'Israel Railways'),
  line('brightline', 'Brightline', 'Brightline', 'https://www.gobrightline.com/', USA, 'Miami, Aventura, Fort Lauderdale, Boca Raton, West Palm Beach, Orlando', 'Brightline'),
  line('amtrak-ne', 'Amtrak Northeast Corridor', 'Amtrak', null, USA, 'Boston, Providence, New Haven, New York/New York City/NYC, Philadelphia, Baltimore, Washington/Washington DC/Washington D C', 'Northeast Corridor'),
  line('surfliner', 'Amtrak Pacific Surfliner', 'Amtrak', null, USA, 'San Diego, Los Angeles, Santa Barbara, San Luis Obispo', 'Pacific Surfliner'),
  line('cascades', 'Amtrak Cascades', 'Amtrak', null, USA, 'Seattle, Tacoma, Portland, Eugene', 'Amtrak Cascades'),
  line('via', 'VIA Rail', 'VIA Rail', null, /canada/, 'Toronto, Kingston, Ottawa, Montreal, Quebec City/Quebec', 'Via Rail'),
  // Europe, by networks with direct trains or one easy change.
  line('pt', 'CP trains', 'CP', null, /portugal/, 'Lisbon/Lisboa, Sintra, Coimbra, Aveiro, Porto, Braga, Guimaraes, Evora, Faro, Lagos', 'Comboios de Portugal'),
  line('es', 'Spanish high-speed trains', 'Renfe', null, /spain/, 'Madrid, Barcelona, Girona, Zaragoza, Valencia, Alicante, Toledo, Segovia, Cordoba, Seville/Sevilla, Malaga, Granada, Bilbao, San Sebastian', 'AVE'),
  line('it', 'Italian high-speed trains', 'Trenitalia', null, /italy/, 'Rome/Roma, Florence/Firenze, Bologna, Venice/Venezia, Milan/Milano, Turin/Torino, Naples/Napoli, Pisa, Verona, Salerno, Genoa/Genova, Bari', 'High-speed rail in Italy'),
  line('gb', 'British trains', 'National Rail', null, /united kingdom|^uk$|england|scotland|wales|britain/, 'London, Oxford, Cambridge, Bath, Bristol, Cardiff, York, Manchester, Liverpool, Edinburgh, Glasgow, Inverness', 'Rail transport in Great Britain'),
  line('ie', 'Irish Rail', 'Irish Rail', null, /ireland/, 'Dublin, Cork, Galway, Limerick, Killarney, Belfast', 'Iarnród Éireann'),
  line('fr', 'TGV and Eurostar', 'SNCF', null, EUROPE, 'Paris, Lyon, Marseille, Avignon, Nice, Bordeaux, Strasbourg, Lille, Nantes, Rennes, London, Brussels, Bruges, Ghent, Antwerp, Rotterdam, Amsterdam', 'TGV'),
  line('central', 'Intercity trains', 'the national railways', null, EUROPE, 'Amsterdam, Brussels, Cologne, Frankfurt, Hamburg, Berlin, Dresden, Leipzig, Nuremberg, Munich, Stuttgart, Salzburg, Innsbruck, Vienna, Graz, Bratislava, Budapest, Prague, Brno, Warsaw, Krakow, Wroclaw, Zurich, Basel, Bern, Lucerne, Interlaken, Geneva', 'Intercity Express'),
  line('nordic', 'Scandinavian trains', 'the national railways', null, /denmark|sweden|norway/, 'Copenhagen, Malmo, Gothenburg, Stockholm, Uppsala, Oslo, Bergen', 'Rail transport in Sweden'),
  line('paris-milan', 'Paris to Milan trains', 'SNCF and Trenitalia', null, /france|italy/, 'Paris, Lyon, Turin, Milan', 'TGV'),
  line('paris-barcelona', 'Paris to Barcelona trains', 'SNCF', null, /france|spain/, 'Paris, Nimes, Montpellier, Perpignan, Girona, Barcelona', 'TGV'),
];

export const TRAIN = /\b(trains?|rail|railway|haramain|shinkansen|ktx|tgv|eurostar|amtrak|brightline|bullet)\b/i;

/**
 * Omio names Europe, the US, Canada, Southeast Asia and Brazil as where it
 * sells. Countries plainly outside that get no Omio link; a name we can't
 * read (another language) keeps it.
 */
const NOT_OMIO = /saudi|emirates|^uae$|qatar|oman|kuwait|bahrain|jordan|israel|egypt|morocco|tunisia|kenya|tanzania|south africa|namibia|japan|korea|china|hong kong|taiwan|india|sri lanka|nepal|uzbekistan|kazakhstan|georgia|australia|new zealand|peru|chile|argentina|bolivia|colombia|ecuador|mexico|costa rica|cuba/;
export const omioSells = (country: string): boolean => !NOT_OMIO.test(normPlace(country));

const has = (text: string, name: string) => ` ${normPlace(text)} `.includes(` ${normPlace(name)} `);
const cityOn = (l: RailLine, city: string) => l.cities.find((names) => names.some((n) => has(city, n)))?.[0] ?? null;

export type RailLeg = { line: RailLine; from: string; to: string };
type Route = Pick<TripPlan, 'stops'>;

/** The trip's legs a real train covers. */
export function railLegs(trip: Route | null): RailLeg[] {
  if (!trip) return [];
  const out: RailLeg[] = [];
  for (const l of RAIL_LINES) {
    const at = trip.stops.map((s) => (!s.country || l.countries.test(normPlace(s.country)) ? cityOn(l, s.city) : null));
    let found = false;
    for (let i = 1; i < at.length; i++) {
      const [from, to] = [at[i - 1], at[i]];
      if (from && to && from !== to) {
        out.push({ line: l, from, to });
        found = true;
      }
    }
    if (found || l.id !== 'haramain') continue;
    // One city on the Haramain line is enough: its train is how people go on
    // from there. Towards AlUla it covers the way to Madinah.
    const only = at.find(Boolean);
    if (!only) continue;
    const alula = trip.stops.some((s) => /\bal ?ula\b/.test(normPlace(s.city)));
    const to = only === 'Madinah' || only === 'Makkah' ? only : alula ? 'Madinah' : 'Makkah';
    out.push({ line: l, from: only === to ? 'Jeddah' : only, to });
  }
  return out;
}

/** The train a card or line is about: the leg its words name, else the trip's first one. */
export function railFor(trip: Route | null, text = ''): RailLeg | null {
  const legs = railLegs(trip);
  const score = (g: RailLeg) => (has(text, g.line.name) ? 4 : 0) + (has(text, g.from) ? 1 : 0) + (has(text, g.to) ? 1 : 0);
  const best = [...legs].sort((a, b) => score(b) - score(a))[0] ?? null;
  if (!best) return null;
  // "Makkah to Jeddah" is the way back, whatever way the route runs.
  const at = (city: string) => ` ${normPlace(text)} `.indexOf(` ${normPlace(city)} `);
  const [a, b] = [at(best.from), at(best.to)];
  return a >= 0 && b >= 0 && b < a ? { ...best, from: best.to, to: best.from } : best;
}

/** "Getting around" is a step with two or more stops, or where a train leads on from the only one. */
export const hasGround = (trip: Route | null): boolean => (trip?.stops.length ?? 0) > 1 || railLegs(trip).length > 0;

export const railTitle = (g: RailLeg) => (g.line.id === 'haramain' ? `${g.line.name}, ${g.from} to ${g.to}` : `${g.from} to ${g.to} by train`);
export const railFacts = (g: RailLeg) => [...(g.line.id === 'haramain' && [g.from, g.to].includes('Makkah') ? ['Makkah: entry for Muslims only'] : []), ...g.line.facts];

/** The place a train card carries: its line's name, which has real photos. */
export const isRailLook = (place: string | null | undefined): boolean => Boolean(place) && RAIL_LINES.some((l) => l.look === place);

/**
 * What a ground price has to cover: there and back when the train is a day
 * out from the only base (or the route comes back), else one way.
 */
export function groundWay(trip: Route): Way {
  const beds = trip.stops.filter((s) => s.nights > 0);
  const [first, last] = [beds[0], beds[beds.length - 1]];
  // A route that already comes back, or never leaves, is there and back too.
  // Open-jaw (Dec 25 2026): two or more cities fly home from the last one, so each ground leg is one way.
  return !first || beds.length < 2 || normPlace(first.city) === normPlace(last.city) || endsAtStart(trip) ? 'round_trip' : 'one_way';
}

type Card = { way?: Way; estUsd?: number; label: string; detail: string; kind?: string; place?: string; city?: string; facts?: string[] };
/** Is this card the train of this leg? One named after a stop the line doesn't reach is not. */
function isTrainOf(o: Card, g: RailLeg, trip: Route): boolean {
  if (!TRAIN.test(`${o.label} ${o.place ?? ''}`)) return false;
  return !trip.stops.some((s) => !cityOn(g.line, s.city) && has(o.label, s.city));
}

const WORDS: Record<Way, string> = { one_way: 'one way', round_trip: 'round trip' };
/** Why these ground cards can't be shown yet (sent back once), or null. */
export function railProblem(options: Card[], trip: Route | null): string | null {
  const g = railFor(trip);
  if (!g || !trip) return null;
  const way = groundWay(trip);
  const train = options.find((o) => isTrainOf(o, railFor(trip, o.label) ?? g, trip));
  if (train && (train.way === way || train.estUsd === undefined)) return null;
  const ask = `Call offer_options for ground again with three options, each with trip_type "${way}" and est_usd for the whole party ${WORDS[way]}`;
  if (train) return `No train card shown: the price of "${train.label}" doesn't say what it covers. This trip needs it ${WORDS[way]}. ${ask}.`;
  return `No train card: a real train runs here, the ${g.line.name} from ${g.from} to ${g.to}. ${ask}, one of them "${railTitle(g)}" (kind ground, place "${g.line.look}"), next to the car or transfer.`;
}

/** The cards with the train among them: the model's own card with the line's facts, else one without a price. */
export function withRail<T extends Card>(options: T[], trip: Route | null): T[] {
  const first = railFor(trip);
  if (!first || !trip) return options;
  let found = false;
  const out = options.map((o) => {
    const g = railFor(trip, o.label) ?? first;
    if (!isTrainOf(o, g, trip)) return o;
    found = true;
    const facts = [...railFacts(g), ...(o.facts ?? []).filter((f) => !railFacts(g).includes(f))].slice(0, 3);
    // A price that doesn't say one way or round trip is no price.
    const { estUsd, tier, ...rest } = o as T & { tier?: string };
    const known = o.way && estUsd !== undefined ? { estUsd, ...(tier ? { tier } : {}) } : {};
    return { ...rest, ...known, way: o.way ?? groundWay(trip), kind: 'ground', label: g.line.id === 'haramain' && !/haramain/i.test(o.label) ? railTitle(g) : o.label, place: g.line.look, ...(facts.length ? { facts } : {}) } as unknown as T;
  });
  if (found) return out;
  const card = { label: railTitle(first), detail: `A real train on this route. Fares change by date, so check yours ${first.line.omio ? 'on Omio' : 'on the official site'}.`, kind: 'ground', way: groundWay(trip), place: first.line.look, city: first.from, facts: railFacts(first) } as T;
  return [...out.slice(0, 2), card];
}
