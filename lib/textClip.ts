/**
 * Clip model text for a card (review P2 #9, Dec 27 2026). Before, facts
 * were cut mid-word ("…is an cheaper altern"). Now text is cut at a word
 * boundary with an ellipsis, and a plain "an" before a consonant word
 * becomes "a". Words starting with h, y, a capital or a digit keep "an"
 * ("an hour", "an MRI"), since they are often right.
 */
export function fixArticles(text: string): string {
  return text.replace(/\b([Aa])n (?=[bcdfgjklmnpqrstvwxz][a-z])/g, '$1 ');
}

/** `prose`: also fix "an" (descriptions and facts only; never names, where "An" can be a word). */
export function clipWords(v: unknown, n: number, prose = false): string {
  if (typeof v !== 'string') return '';
  const flat = v.replace(/\s+/g, ' ').trim();
  const t = prose ? fixArticles(flat) : flat;
  if (t.length <= n) return t;
  const room = t.slice(0, n - 1);
  const cut = room.lastIndexOf(' ');
  const head = (cut >= Math.floor(n / 2) ? room.slice(0, cut) : room).replace(/[\s,;:.\-–—]+$/, '');
  return `${head}…`;
}
