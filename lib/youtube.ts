// Travel videos from YouTube — official YouTube Data API v3 (Dec 12, 2026).
//
// The one big social platform with an open, official search API.
// (TikTok and Instagram offer no public content search; Reddit's API
// needs a commercial agreement — so FujinTrip does not scrape them.)
//
//  - Key: YOUTUBE_API_KEY (Google Cloud, "YouTube Data API v3"). Unset
//    → no videos, nothing breaks.
//  - Cost: search.list is 100 quota units; the free quota is 10,000
//    units a day = about 100 searches. The guard below stops at
//    YOUTUBE_DAILY_CAP searches (default 90) and caches each query for
//    6 hours, in memory.
//  - Terms: videos are shown as YouTube links with title and channel
//    (and thumbnail), and the page links YouTube's Terms of Service.
//    The planner model gets titles and channels only.

export type TravelVideo = {
  id: string;
  title: string;
  channel: string;
  publishedAt: string;
  thumbnail: string | null;
  url: string;
};

export type VideosResult = {
  kind: 'videos';
  query: string;
  configured: boolean;
  videos: TravelVideo[];
  // When this list was fetched from YouTube (ISO) — "checked …".
  checkedAt?: string;
  reason?: string;
};

const CACHE_MS = 6 * 60 * 60 * 1000;
const cache = new Map<string, { at: number; videos: TravelVideo[] }>();
const day = { key: '', count: 0 };

export function youtubeConfigured(): boolean {
  return Boolean((process.env.YOUTUBE_API_KEY ?? '').trim());
}

function dailyCap(): number {
  const n = Number(process.env.YOUTUBE_DAILY_CAP);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 90;
}

const decode = (s: string) =>
  s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

export function parseYoutubeSearch(payload: unknown): TravelVideo[] {
  const items = (payload as { items?: unknown[] })?.items;
  if (!Array.isArray(items)) return [];
  const out: TravelVideo[] = [];
  for (const raw of items) {
    const it = raw as { id?: { videoId?: unknown }; snippet?: Record<string, unknown> };
    const id = typeof it.id?.videoId === 'string' ? it.id.videoId : '';
    const sn = it.snippet ?? {};
    const title = typeof sn.title === 'string' ? decode(sn.title) : '';
    if (!/^[A-Za-z0-9_-]{6,20}$/.test(id) || !title) continue;
    const thumbs = (sn.thumbnails ?? {}) as Record<string, { url?: string }>;
    out.push({
      id,
      title: title.slice(0, 160),
      channel: typeof sn.channelTitle === 'string' ? decode(sn.channelTitle).slice(0, 80) : '',
      publishedAt: typeof sn.publishedAt === 'string' ? sn.publishedAt.slice(0, 10) : '',
      thumbnail: thumbs.medium?.url ?? thumbs.default?.url ?? null,
      url: `https://www.youtube.com/watch?v=${id}`,
    });
  }
  return out;
}

export async function searchTravelVideos(destination: string, fetchImpl: typeof fetch = fetch): Promise<VideosResult> {
  const place = destination.trim().slice(0, 80);
  const query = `${place} travel guide`;
  const base: VideosResult = { kind: 'videos', query, configured: youtubeConfigured(), videos: [] };
  if (!place) return { ...base, reason: 'no destination' };
  if (!base.configured) return { ...base, reason: 'YouTube is not connected yet' };
  const key = query.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return { ...base, videos: hit.videos, checkedAt: new Date(hit.at).toISOString() };

  const today = new Date().toISOString().slice(0, 10);
  if (day.key !== today) {
    day.key = today;
    day.count = 0;
  }
  if (day.count >= dailyCap()) return { ...base, reason: 'daily video search limit reached' };
  day.count += 1;

  const url = new URL('https://www.googleapis.com/youtube/v3/search');
  url.search = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    q: query,
    maxResults: '6',
    videoEmbeddable: 'true',
    safeSearch: 'strict',
    // Recent videos: places change; a 2016 vlog is not evidence.
    publishedAfter: new Date(Date.now() - 2 * 365 * 86_400_000).toISOString(),
    key: (process.env.YOUTUBE_API_KEY ?? '').trim(),
  }).toString();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetchImpl(url, { signal: controller.signal }).finally(() => clearTimeout(timer));
    if (!res.ok) return { ...base, reason: `YouTube answered ${res.status}` };
    const videos = parseYoutubeSearch(await res.json().catch(() => null));
    if (videos.length) cache.set(key, { at: Date.now(), videos });
    return { ...base, videos, checkedAt: new Date().toISOString(), ...(videos.length ? {} : { reason: 'no recent videos found' }) };
  } catch {
    return { ...base, reason: 'YouTube search failed' };
  }
}
