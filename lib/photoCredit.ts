/** Commons photos link to their file page, which names the author and licence. */
export function photoCredit(url: string): { label: string; href: string } | null {
  const m = /wikimedia\.org\/wikipedia\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/]+)/.exec(url);
  if (m) return { label: 'Wikimedia Commons', href: `https://commons.wikimedia.org/wiki/File:${m[1]}` };
  const u = /images\.unsplash\.com/.test(url);
  return u ? { label: 'Unsplash', href: 'https://unsplash.com/license' } : null;
}
