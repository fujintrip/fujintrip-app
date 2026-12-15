// Live checks for /status (Dec 14, 2026) — server-only.
//
// "Key is set" is not "key works". Each check makes the cheapest real
// call the provider offers and reports what actually happened. Never
// returns or logs a key. Each check has a short timeout so the page
// stays fast even when a provider is down.
//
//  - LiteAPI: GET /v3.0/data/countries (static data, no search cost).
//  - YouTube: videos.list part=id for one public video — 1 quota unit
//    (search costs 100). Detects "API not enabled" and key
//    restrictions.
//  - Google Places (New): Text Search with field mask places.id only
//    (the IDs-only tier, no rating data). Does not count against the
//    app's own rating-chip quota guard.
//  - Clerk: Backend API GET /v1/users?limit=1 with the secret key, and
//    the publishable/secret key modes must match (pk_live ↔ sk_live).

export type CheckState = 'ok' | 'test' | 'missing' | 'error';
export type CheckResult = { state: CheckState; detail: string };
type FetchImpl = typeof fetch;

const env = (k: string) => (process.env[k] ?? '').trim();
const TIMEOUT_MS = 6000;

async function timedFetch(fetchImpl: FetchImpl, url: string, init: RequestInit = {}): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetchImpl(url, { ...init, signal: ctrl.signal, cache: 'no-store' });
  } finally {
    clearTimeout(t);
  }
}

// Google APIs explain failures in error.status / error.details[].reason.
async function googleReason(res: Response): Promise<string> {
  const j = (await res.json().catch(() => null)) as { error?: { message?: string; status?: string; errors?: { reason?: string }[]; details?: { reason?: string }[] } } | null;
  const reason = j?.error?.details?.find((d) => d.reason)?.reason ?? j?.error?.errors?.[0]?.reason ?? j?.error?.status ?? '';
  if (/REFERRER|referer/i.test(reason)) return 'key has a website (referrer) restriction — server calls need "None" or an IP restriction, plus the API restriction';
  if (/SERVICE_DISABLED|accessNotConfigured/i.test(reason)) return 'API not enabled in this Google Cloud project';
  if (/API_KEY_SERVICE_BLOCKED|forbidden/i.test(reason)) return 'key is not allowed to call this API (check API restrictions)';
  if (/API_KEY_INVALID|keyInvalid|badRequest/i.test(reason) || res.status === 400) return 'key rejected (invalid)';
  if (/quota|RATE_LIMIT|RESOURCE_EXHAUSTED/i.test(reason)) return 'quota exhausted for today';
  if (/BILLING/i.test(reason)) return 'billing not enabled on the project';
  return `HTTP ${res.status}${reason ? ` ${reason}` : ''}`;
}

export async function checkLiteApi(fetchImpl: FetchImpl = fetch, mode: 'sandbox' | 'production' | null): Promise<CheckResult> {
  const key = env('LITEAPI_API_KEY');
  if (!key) return { state: 'missing', detail: 'Not set — stays show estimates + Booking.com links.' };
  try {
    const res = await timedFetch(fetchImpl, 'https://api.liteapi.travel/v3.0/data/countries', { headers: { 'X-API-Key': key, accept: 'application/json' } });
    if (res.status === 401 || res.status === 403) return { state: 'error', detail: `Key rejected by LiteAPI (HTTP ${res.status}).` };
    if (!res.ok) return { state: 'error', detail: `LiteAPI answered HTTP ${res.status}.` };
    const margin = process.env.LITEAPI_MARGIN_PERCENT || '5';
    return mode === 'production'
      ? { state: 'ok', detail: `Key works · production (real rates) · margin ${margin}%` }
      : { state: 'test', detail: `Key works · SANDBOX — rates shown labeled as test data · margin ${margin}%` };
  } catch {
    return { state: 'error', detail: 'Could not reach LiteAPI.' };
  }
}

export async function checkYouTube(fetchImpl: FetchImpl = fetch): Promise<CheckResult> {
  const key = env('YOUTUBE_API_KEY');
  if (!key) return { state: 'missing', detail: 'Not set — plans show no videos.' };
  try {
    const url = `https://www.googleapis.com/youtube/v3/videos?part=id&id=jNQXAC9IVRw&key=${encodeURIComponent(key)}`;
    const res = await timedFetch(fetchImpl, url);
    if (!res.ok) return { state: 'error', detail: `YouTube: ${await googleReason(res)}.` };
    return { state: 'ok', detail: 'Key works · ~90 searches/day cap · results cached 6 h' };
  } catch {
    return { state: 'error', detail: 'Could not reach YouTube.' };
  }
}

export async function checkPlaces(fetchImpl: FetchImpl = fetch): Promise<CheckResult> {
  const key = env('GOOGLE_PLACES_API_KEY');
  if (!key) return { state: 'missing', detail: 'Not set — no Google rating chips.' };
  try {
    const res = await timedFetch(fetchImpl, 'https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'places.id' },
      body: JSON.stringify({ textQuery: 'Eiffel Tower, Paris', pageSize: 1 }),
    });
    if (!res.ok) return { state: 'error', detail: `Places: ${await googleReason(res)}.` };
    return { state: 'ok', detail: 'Key works' };
  } catch {
    return { state: 'error', detail: 'Could not reach Google Places.' };
  }
}

export async function checkClerk(fetchImpl: FetchImpl = fetch): Promise<CheckResult> {
  const pk = env('NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY');
  const sk = env('CLERK_SECRET_KEY');
  if (!pk && !sk) return { state: 'missing', detail: 'Not set — gate OFF: chat is unlimited and nobody can sign up.' };
  if (!pk || !sk) return { state: 'error', detail: `Only ${pk ? 'the publishable key' : 'the secret key'} is set — both are needed.` };
  const pkLive = pk.startsWith('pk_live_');
  const skLive = sk.startsWith('sk_live_');
  if (pkLive !== skLive) return { state: 'error', detail: 'Publishable and secret keys are from different instances (live vs test).' };
  try {
    const res = await timedFetch(fetchImpl, 'https://api.clerk.com/v1/users?limit=1', { headers: { Authorization: `Bearer ${sk}` } });
    if (res.status === 401 || res.status === 403) return { state: 'error', detail: 'Secret key rejected by Clerk.' };
    if (!res.ok) return { state: 'error', detail: `Clerk answered HTTP ${res.status}.` };
    return pkLive
      ? { state: 'ok', detail: 'Keys work · production instance · gate ON (free messages, then sign up)' }
      : { state: 'test', detail: 'Keys work · DEVELOPMENT instance (pk_test) — use the production keys on fujintrip.com' };
  } catch {
    return { state: 'error', detail: 'Could not reach Clerk.' };
  }
}
