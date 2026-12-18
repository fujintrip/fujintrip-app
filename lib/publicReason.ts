// Traveler-facing wording for a provider failure (Dec 16, 2026): the
// page never shows status codes, env var names, keys, hosting or
// "sandbox"/"not connected" setup text. The raw reason stays in a
// `detail` field for /status and the logs.
const SETUP = /[A-Z]{3,}_[A-Z_]{3,}|sandbox|api key|\bkey\b|status \d{3}|digitalocean|not connected|isn.t connected|not configured|rejected|evaluation account|\b[45]\d\d\b/i;

/** The provider a setup message is about ("Hotelbeds Activities"), if it starts with one. */
function sourceName(r: string): string | null {
  const m = r.match(/^([A-Z][\w.&'-]*(?: [A-Z][\w.&'-]*){0,2}?)(?: [a-z]+)? (?:is|isn.t|are|answered|rejected|has|returned|did|could)\b/);
  if (m) return m[1];
  const from = r.match(/^Live (\w+) from ([A-Z][\w.]*)/);
  return from ? `Live ${from[1]} from ${from[2]}` : null;
}

export function publicReason(reason: string | undefined | null): string {
  const r = (reason ?? '').trim();
  if (!r) return '';
  const answered = r.match(/^(.+?) answered \S+/);
  if (answered) return `${answered[1]} isn't available right now.`;
  if (SETUP.test(r)) {
    const name = sourceName(r);
    if (!name) return "This isn't available right now.";
    return /^Live \w+s from /.test(name) ? `${name} aren't available right now.` : `${name} isn't available right now.`;
  }
  return r;
}
