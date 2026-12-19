// Wikipedia + Wikimedia Commons (Dec 16, 2026) — landmark descriptions,
// landmarks near a point, and photos WITH author + licence. Free, no
// key; Wikimedia asks API clients for a descriptive User-Agent.
//
// Verified against live responses Dec 16, 2026:
//  - GET https://en.wikipedia.org/api/rest_v1/page/summary/{title}
//    → { type, title, extract, content_urls.desktop.page, thumbnail }
//  - action=query&prop=pageimages&piprop=name → pages[0].pageimage
//  - commons action=query&prop=imageinfo&iiprop=extmetadata|url
//    &iiurlwidth=… → imageinfo[0].{thumburl, descriptionurl,
//    extmetadata.{Artist, LicenseShortName, LicenseUrl}.value}
//  - action=query&list=geosearch&gscoord=lat|lng&gsradius=m
//    → query.geosearch[].{title, lat, lon, dist}
//
// Text is CC BY-SA (link the article). A photo is shown only when
// Commons gives both an author and a licence name — otherwise none.
// Results may be cached (the content is openly licensed); in memory
// for 7 days here.

const UA = 'FujinTrip/1.0 (https://fujintrip.com)';
const WIKI = 'https://en.wikipedia.org';
const COMMONS = 'https://commons.wikimedia.org/w/api.php';
const CACHE_MS = 7 * 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 5000;

export type WikiPhoto = { url: string; author: string; license: string; licenseUrl: string | null; fileUrl: string };
export type WikiLandmark = {
  title: string;
  extract: string;
  url: string;
  photo: WikiPhoto | null;
  checkedAt: string;
};
export type NearbyLandmark = { title: string; lat: number; lng: number; distanceM: number };

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown) => (typeof v === 'string' ? v : '');

// Commons "Artist" is HTML (a user link) — keep the text only.
export function plainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

// Cut long text at the last full sentence inside the limit.
export function trimToSentence(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  return end > max * 0.4 ? cut.slice(0, end + 1) : `${cut.replace(/\s+\S*$/, '')}…`;
}

export function parseSummary(payload: unknown): { title: string; extract: string; url: string } | null {
  const p = rec(payload);
  if (str(p.type) !== 'standard') return null; // disambiguation / not found
  const title = str(p.title);
  const extract = str(p.extract).trim();
  const url = str(rec(rec(p.content_urls).desktop).page);
  if (!title || !extract || !/^https:\/\//.test(url)) return null;
  return { title, extract: trimToSentence(extract, 600), url };
}

export function parseCommonsImage(payload: unknown): WikiPhoto | null {
  const pages = rec(rec(payload).query).pages;
  const page = rec(Array.isArray(pages) ? pages[0] : null);
  const infos = page.imageinfo;
  const info = rec(Array.isArray(infos) ? infos[0] : null);
  const meta = rec(info.extmetadata);
  const author = plainText(str(rec(meta.Artist).value)).slice(0, 120);
  const license = plainText(str(rec(meta.LicenseShortName).value)).slice(0, 60);
  const licenseUrl = str(rec(meta.LicenseUrl).value);
  const url = str(info.thumburl) || str(info.url);
  const fileUrl = str(info.descriptionurl);
  if (!author || !license || !/^https:\/\//.test(url) || !/^https:\/\//.test(fileUrl)) return null;
  return { url, author, license, licenseUrl: /^https?:\/\//.test(licenseUrl) ? licenseUrl : null, fileUrl };
}

/** JPEG files of an article, its lead picture first (REST media-list). */
export function parseMediaList(payload: unknown, max = 8): string[] {
  const items = rec(payload).items;
  const list = (Array.isArray(items) ? items : []).map(rec).filter((i) => str(i.type) === 'image' && i.showInGallery !== false && /\.jpe?g$/i.test(str(i.title)));
  return [...list.filter((i) => i.leadImage === true), ...list.filter((i) => i.leadImage !== true)].map((i) => str(i.title)).slice(0, max);
}

export function parseGeosearch(payload: unknown): NearbyLandmark[] {
  const list = rec(rec(payload).query).geosearch;
  if (!Array.isArray(list)) return [];
  return list
    .map((x) => {
      const r = rec(x);
      return { title: str(r.title), lat: Number(r.lat), lng: Number(r.lon), distanceM: Math.round(Number(r.dist)) };
    })
    .filter((x) => x.title && Number.isFinite(x.lat) && Number.isFinite(x.lng) && Number.isFinite(x.distanceM));
}

type FetchImpl = typeof fetch;

async function getJson(url: string, fetchImpl: FetchImpl): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, { headers: { 'User-Agent': UA, 'Api-User-Agent': UA }, signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const cache = new Map<string, { at: number; value: unknown }>();
async function cached<T>(key: string, work: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value as T;
  const value = await work();
  if (value !== null && !(Array.isArray(value) && value.length === 0)) cache.set(key, { at: Date.now(), value });
  return value;
}

export async function landmarkInfo(name: string, fetchImpl: FetchImpl = fetch): Promise<WikiLandmark | null> {
  const title = name.trim().slice(0, 120);
  if (!title) return null;
  return cached(`lm|${title.toLowerCase()}`, async () => {
    const summary = parseSummary(await getJson(`${WIKI}/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`, fetchImpl));
    if (!summary) return null;
    let photo: WikiPhoto | null = null;
    const pi = await getJson(
      `${WIKI}/w/api.php?action=query&prop=pageimages&piprop=name&redirects=1&format=json&formatversion=2&titles=${encodeURIComponent(summary.title)}`,
      fetchImpl
    );
    const pages = rec(rec(pi).query).pages;
    const file = str(rec(Array.isArray(pages) ? pages[0] : null).pageimage);
    if (file) {
      photo = parseCommonsImage(
        await getJson(
          `${COMMONS}?action=query&prop=imageinfo&iiprop=extmetadata%7Curl&iiurlwidth=480&format=json&formatversion=2&titles=${encodeURIComponent(`File:${file}`)}`,
          fetchImpl
        )
      );
    }
    return { ...summary, photo, checkedAt: new Date().toISOString() };
  });
}

/** More licensed photos from a place's own article, each with author and licence. */
export async function landmarkGallery(title: string, fetchImpl: FetchImpl = fetch): Promise<WikiPhoto[]> {
  const name = title.trim().slice(0, 120);
  if (!name) return [];
  return cached(`gal|${name.toLowerCase()}`, async () => {
    const files = parseMediaList(await getJson(`${WIKI}/api/rest_v1/page/media-list/${encodeURIComponent(name.replace(/ /g, '_'))}`, fetchImpl));
    if (!files.length) return [];
    const r = await getJson(`${COMMONS}?action=query&prop=imageinfo&iiprop=extmetadata%7Curl&iiurlwidth=480&format=json&formatversion=2&titles=${encodeURIComponent(files.join('|'))}`, fetchImpl);
    const pages = rec(rec(r).query).pages;
    const byTitle = new Map((Array.isArray(pages) ? pages : []).map((p) => [str(rec(p).title).replace(/_/g, ' '), p]));
    return files
      .map((f) => byTitle.get(f.replace(/_/g, ' ')))
      .map((p) => (p ? parseCommonsImage({ query: { pages: [p] } }) : null))
      .filter((p): p is WikiPhoto => p !== null);
  });
}

export async function nearbyLandmarks(lat: number, lng: number, radiusM = 1200, fetchImpl: FetchImpl = fetch): Promise<NearbyLandmark[]> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return [];
  const r = Math.min(10000, Math.max(100, Math.round(radiusM)));
  return cached(`geo|${lat.toFixed(3)}|${lng.toFixed(3)}|${r}`, async () =>
    parseGeosearch(
      await getJson(`${WIKI}/w/api.php?action=query&list=geosearch&gscoord=${lat}%7C${lng}&gsradius=${r}&gslimit=8&format=json&formatversion=2`, fetchImpl)
    )
  );
}
