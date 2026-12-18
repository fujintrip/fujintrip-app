// Photos for the downloadable PDF (Dec 18, 2026). A PDF is a copy the
// traveler keeps, so only openly licensed photos go in: Wikimedia Commons,
// with author + licence credit and a link to the file page. Google and
// Tripadvisor photos may not be stored or re-hosted, so they never go in.
// JPEG only (embedded as-is); anything else, or a slow host, is skipped.
import type { PdfPhoto } from './planDownload';
import type { TripPlan } from './tripPlan';
import { landmarkInfo } from './wikipedia';
import { sameName } from './tripadvisor';

const MAX_BYTES = 1_500_000;

export async function fetchJpeg(url: string, fetchImpl: typeof fetch = fetch): Promise<Uint8Array | null> {
  if (!/^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(url)) return null;
  try {
    const res = await fetchImpl(url, { headers: { 'User-Agent': 'FujinTrip/1.0 (https://fujintrip.com)' }, signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    return buf.length > 4 && buf.length <= MAX_BYTES && buf[0] === 0xff && buf[1] === 0xd8 ? buf : null;
  } catch {
    return null;
  }
}

async function photoFor(name: string, caption: string, deps: { fetch?: typeof fetch; wiki?: typeof landmarkInfo }): Promise<PdfPhoto | null> {
  const info = await (deps.wiki ?? landmarkInfo)(name, deps.fetch ?? fetch).catch(() => null);
  if (!info?.photo || !sameName(info.title, name)) return null;
  const jpeg = await fetchJpeg(info.photo.url, deps.fetch ?? fetch);
  if (!jpeg) return null;
  return { jpeg, caption, credit: `${info.photo.author} · ${info.photo.license} · Wikimedia Commons`, creditUrl: info.photo.fileUrl };
}

/** A cover photo of the first city and up to 3 photos of chosen sights. */
export async function pdfPhotos(
  plan: TripPlan,
  deps: { fetch?: typeof fetch; wiki?: typeof landmarkInfo } = {}
): Promise<{ cover: PdfPhoto | null; photos: Record<string, PdfPhoto> }> {
  const city = plan.stops[0]?.city ?? plan.days[0]?.city ?? '';
  const places = (plan.chosen ?? [])
    .filter((c) => !c.own && c.place && (c.step === 'activities' || c.step === 'food'))
    .map((c) => c.place as string)
    .slice(0, 3);
  const [cover, ...shots] = await Promise.all([city ? photoFor(city, city, deps) : Promise.resolve(null), ...places.map((p) => photoFor(p, p, deps))]);
  const photos: Record<string, PdfPhoto> = {};
  places.forEach((p, i) => {
    if (shots[i]) photos[p] = shots[i] as PdfPhoto;
  });
  return { cover, photos };
}
