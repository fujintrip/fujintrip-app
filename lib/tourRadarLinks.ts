// TourRadar curated Share links (Dec 15, 2026).
//
// TourRadar commission only tracks through Share Adventure links that
// the agent dashboard generates for one specific tour (partner
// fujintrip-car-source-llc). There is NO generic tracked link, so the
// app shows a TourRadar link only when a curated link for that
// destination is listed below — otherwise nothing.
//
// TODO(Muse/owner): for each tour worth recommending, open the TourRadar
// agent dashboard → the tour → "Share Adventure", copy the generated
// link, and add an entry here: { destination, title, url, days }.
// destination is matched against the plan's cities and countries
// (case-insensitive). Only https://www.tourradar.com/... or
// https://tourradar.com/... links are accepted.
export type TourRadarShareLink = {
  destination: string; // city or country, e.g. "Peru" or "Lisbon"
  title: string; // tour name as shown on TourRadar
  url: string; // dashboard-generated Share Adventure link
  days?: number;
};

export const TOURRADAR_SHARE_LINKS: TourRadarShareLink[] = [
  // Empty until dashboard Share links are generated — see TODO above.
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
