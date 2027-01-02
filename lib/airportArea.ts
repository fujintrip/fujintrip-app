// Client-safe: which airport codes serve the same city (P0, Jan 2 2027).
// Used to check that a fare flies the leg that was searched.
/** Airports that serve one city, keyed by the city's metro code. */
const METRO_AIRPORTS: Record<string, string[]> = {
  NYC: ['JFK', 'EWR', 'LGA'], LON: ['LHR', 'LGW', 'STN', 'LTN', 'LCY', 'SEN'], PAR: ['CDG', 'ORY', 'BVA'],
  MIL: ['MXP', 'LIN', 'BGY'], ROM: ['FCO', 'CIA'], TYO: ['HND', 'NRT'], OSA: ['KIX', 'ITM'], SEL: ['ICN', 'GMP'],
  BJS: ['PEK', 'PKX'], SHA: ['PVG', 'SHA'], CHI: ['ORD', 'MDW'], WAS: ['IAD', 'DCA', 'BWI'], MOW: ['SVO', 'DME', 'VKO'],
  STO: ['ARN', 'BMA', 'NYO'], BUE: ['EZE', 'AEP'], SAO: ['GRU', 'CGH', 'VCP'], RIO: ['GIG', 'SDU'], YTO: ['YYZ', 'YTZ'],
  YMQ: ['YUL'], BER: ['BER'], IST: ['IST', 'SAW'], DXB: ['DXB', 'DWC'], BKK: ['BKK', 'DMK'], JKT: ['CGK', 'HLP'],
  OSL: ['OSL', 'TRF', 'RYG'], LAX: ['LAX', 'BUR', 'LGB', 'SNA', 'ONT'], SFO: ['SFO', 'OAK', 'SJC'], MIA: ['MIA', 'FLL'],
  HOU: ['IAH', 'HOU'], DFW: ['DFW', 'DAL'], BRU: ['BRU', 'CRL'], VCE: ['VCE', 'TSF'], BCN: ['BCN'], CAI: ['CAI', 'SPX'],
};
const METRO_OF = new Map<string, string>();
for (const [metro, codes] of Object.entries(METRO_AIRPORTS)) for (const c of codes) if (!METRO_OF.has(c)) METRO_OF.set(c, metro);

/** Same airport, or two airports of the same city (JFK and EWR for NYC). */
export function sameAirportArea(a: string, b: string): boolean {
  const x = a.trim().toUpperCase();
  const y = b.trim().toUpperCase();
  if (!x || !y) return false;
  if (x === y) return true;
  const mx = METRO_AIRPORTS[x] ? x : METRO_OF.get(x);
  const my = METRO_AIRPORTS[y] ? y : METRO_OF.get(y);
  return Boolean(mx && my && mx === my);
}

