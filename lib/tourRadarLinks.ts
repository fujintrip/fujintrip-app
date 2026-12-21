// TourRadar curated Share links (Dec 15, 2026).
//
// TourRadar commission only tracks through Share Adventure links that
// the agent dashboard generates for one specific tour (partner
// fujintrip-car-source-llc). There is NO generic tracked link, so the
// app shows a TourRadar link only when a curated link for that
// destination is listed below — otherwise nothing.
//
// To add one: for each tour worth recommending, open the TourRadar
// agent dashboard → the tour → "Share Adventure", copy the generated
// link, and add an entry here: { destination, title, url, days }.
// destination is matched against the plan's cities and countries
// (case-insensitive). Only https://www.tourradar.com/... or
// https://tourradar.com/... links are accepted.
export type TourRadarShareLink = {
  destination: string; // city or country, e.g. "Peru" or "Lisbon"
  title: string; // tour name as shown on TourRadar
  url: string; // dashboard-generated Share Adventure link
  operator?: string;
  days?: number;
  commissionPct?: number; // for the status page, never shown to travelers
};

// Dec 20, 2026: the owner's curated Share links. Tour names and operators
// as TourRadar's own pages give them (read Dec 20, 2026). The links open
// the tour directly (HTTP 200) and set TourRadar's landing cookie; the
// dashboard's cbpid parameter is not in them, so attribution rests on the
// partner utm_source — to be confirmed in the TourRadar dashboard.
export const TOURRADAR_SHARE_LINKS: TourRadarShareLink[] = [
  { destination: 'Italy', title: 'Italian Discovery', operator: 'Eskapas', url: 'https://travelagents.tourradar.com/t/194025?utm_source=partner-traveller-1478799&utm_medium=tourradar_web&utm_campaign=share_tdp', commissionPct: 14 },
  { destination: 'Egypt', title: 'Pharaohs Nile Cruise Adventure', operator: 'Beyond The Nile Tours', url: 'https://travelagents.tourradar.com/t/111022?utm_source=partner-traveller-1478799&utm_medium=tourradar_web&utm_campaign=share_tdp', commissionPct: 13 },
  { destination: 'Japan', title: 'Japan Classic 10 Day', operator: 'One Life Adventures', url: 'https://travelagents.tourradar.com/t/111527?utm_source=partner-traveller-1478799&utm_medium=tourradar_web&utm_campaign=share_tdp', days: 10, commissionPct: 10 },
  { destination: 'Morocco', title: 'Morocco Kasbahs & Desert', operator: 'G Adventures', url: 'https://travelagents.tourradar.com/t/5136?utm_source=partner-traveller-1478799&utm_medium=tourradar_web&utm_campaign=share_tdp', commissionPct: 11 },
  { destination: 'Iceland', title: '5 Days Land of Northern Lights', operator: 'GJ Travel', url: 'https://travelagents.tourradar.com/t/98112?utm_source=partner-traveller-1478799&utm_medium=tourradar_web&utm_campaign=share_tdp', days: 5, commissionPct: 13 },
  { destination: 'Peru', title: 'Inca Adventures - 7 Days', operator: 'Waman Adventures', url: 'https://travelagents.tourradar.com/t/187845?utm_source=partner-traveller-1478799&utm_medium=tourradar_web&utm_campaign=share_tdp', days: 7, commissionPct: 14 },
  { destination: 'Thailand', title: 'Amazing Thailand In 9 Days', operator: 'Realistic Asia', url: 'https://travelagents.tourradar.com/t/185625?utm_source=partner-traveller-1478799&utm_medium=tourradar_web&utm_campaign=share_tdp', days: 9, commissionPct: 13 },
  { destination: 'Spain', title: 'Spain in Style (Small Group)', operator: 'Eskapas', url: 'https://travelagents.tourradar.com/t/222483?utm_source=partner-traveller-1478799&utm_medium=tourradar_web&utm_campaign=share_tdp', commissionPct: 14 },
];

const isTourRadarUrl = (u: string) => {
  try {
    const url = new URL(u);
    return url.protocol === 'https:' && /(^|\.)tourradar\.com$/i.test(url.hostname);
  } catch {
    return false;
  }
};

export function tourRadarLinksFor(
  places: string[],
  list: TourRadarShareLink[] = TOURRADAR_SHARE_LINKS
): TourRadarShareLink[] {
  const wanted = places.map((p) => p.trim().toLowerCase()).filter(Boolean);
  return list
    .filter((l) => isTourRadarUrl(l.url) && wanted.includes(l.destination.trim().toLowerCase()))
    .slice(0, 3);
}
