// Traveler-facing wording for a provider failure (Dec 16, 2026): the
// page never shows status codes, env var names or "sandbox". The raw
// reason stays in a `detail` field for /status and the logs.
export function publicReason(reason: string | undefined | null): string {
  const r = (reason ?? '').trim();
  if (!r) return '';
  const m = r.match(/^(.+?) answered \S+/);
  if (m) return `${m[1]} isn't available right now.`;
  if (/[A-Z]{3,}_[A-Z_]{3,}|sandbox|api key|status \d{3}/i.test(r)) return "This isn't available right now.";
  return r;
}
