// Curated TikTok / Instagram per city (Dec 16, 2026).
//
// Neither platform offers a commercial search API, so nothing is searched
// or scraped. A person (Muse / a local expert) picks good public videos
// or posts and adds them here BY URL. TikTok renders through its official
// player embed (https://www.tiktok.com/player/v1/{id}); Instagram's oEmbed
// needs a Meta app token, so Instagram shows as a link card to the post.
//
// TODO(Muse): add entries like
//   { city: 'Lisbon', platform: 'tiktok', url: 'https://www.tiktok.com/@creator/video/1234567890123456789', creator: '@creator', note: 'Best pastéis de nata' }
// city is matched case-insensitively against the plan's cities.
export type SocialEmbed = {
  city: string;
  platform: 'tiktok' | 'instagram';
  url: string;
  creator: string; // shown as attribution
  note?: string;
};

export const SOCIAL_EMBEDS: SocialEmbed[] = [
  // Empty until curated — see TODO above.
];

export function tiktokVideoId(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || !/(^|\.)tiktok\.com$/i.test(u.hostname)) return null;
    const m = u.pathname.match(/^\/@[\w.-]+\/video\/(\d{8,25})\/?$/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

export function instagramPostUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || !/(^|\.)instagram\.com$/i.test(u.hostname)) return null;
    const m = u.pathname.match(/^\/(p|reel)\/([\w-]{5,40})\/?$/);
    return m ? `https://www.instagram.com/${m[1]}/${m[2]}/` : null;
  } catch {
    return null;
  }
}

export type ResolvedEmbed =
  | { platform: 'tiktok'; embedUrl: string; url: string; creator: string; note: string | null }
  | { platform: 'instagram'; url: string; creator: string; note: string | null };

export function embedsForCities(cities: string[], list: SocialEmbed[] = SOCIAL_EMBEDS): ResolvedEmbed[] {
  const wanted = new Set(cities.map((c) => c.trim().toLowerCase()).filter(Boolean));
  const out: ResolvedEmbed[] = [];
  for (const e of list) {
    if (!wanted.has(e.city.trim().toLowerCase()) || !e.creator.trim()) continue;
    if (e.platform === 'tiktok') {
      const id = tiktokVideoId(e.url);
      if (id) out.push({ platform: 'tiktok', embedUrl: `https://www.tiktok.com/player/v1/${id}`, url: e.url, creator: e.creator, note: e.note ?? null });
    } else {
      const url = instagramPostUrl(e.url);
      if (url) out.push({ platform: 'instagram', url, creator: e.creator, note: e.note ?? null });
    }
  }
  return out.slice(0, 6);
}
