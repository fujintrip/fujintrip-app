// The traveller-facing brand (owner, Dec 25 2026): the site is called
// "Fujin". The domain (fujintrip.com), contact email, affiliate IDs
// (aid=fujintrip, markers, partner IDs), routes, env vars, database
// names and outbound User-Agent strings keep their FujinTrip spelling.
// "Fujin AI" stays the planner assistant's name.

export const BRAND = 'Fujin';
export const BRAND_AI = 'Fujin AI';
export const BRAND_URL = 'https://fujintrip.com';
export const LEGAL_ENTITY = 'Car Source LLC';
export const OPERATED_BY = `${BRAND} is operated by ${LEGAL_ENTITY}.`;
export const SLOGAN = 'Travel globally, act locally.';

/** Page titles: "Fujin — {page}". */
export function brandTitle(page: string): string {
  const p = page.trim();
  return p ? `${BRAND} — ${p}` : BRAND;
}

/** Site-wide structured data (home page): name Fujin, url fujintrip.com. */
export function siteJsonLd(): string {
  const data = [
    { '@context': 'https://schema.org', '@type': 'Organization', name: BRAND, url: BRAND_URL, legalName: LEGAL_ENTITY, logo: `${BRAND_URL}/images/fujin-wind-god.jpg` },
    { '@context': 'https://schema.org', '@type': 'WebSite', name: BRAND, url: BRAND_URL },
  ];
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
