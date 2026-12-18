/**
 * Planner failures, sorted into honest reason categories (Dec 16, 2026).
 *
 * The owner's "five days in saudi arabia in january from nyc" got the
 * generic "Fujin AI hit a problem" — the same words for a busy service, a
 * timeout, a bad key, a bug of ours or a garbled model reply. Each failure
 * now says which of those it was, whether Retry can help, and the safe
 * diagnostic code (status, error type, the API's own words; never a key or
 * the traveler's text) goes to the server log and the eval script.
 *
 * Duck-typed on purpose (status, name, error body), so it works on the
 * SDK's error classes and is testable without them.
 */

export type PlannerErrorCategory =
  | 'busy' // 429 / 529 overloaded / 503 — the AI service is at capacity
  | 'timeout' // the AI service took too long
  | 'network' // we couldn't reach the AI service
  | 'service' // 5xx on the AI service's side
  | 'setup' // key, model access, permission or billing on our side
  | 'request' // the AI service rejected our request (a bug of ours)
  | 'reply' // the model's answer came back unreadable
  | 'unknown';

export type PlannerFailure = {
  category: PlannerErrorCategory;
  message: string; // shown to the traveler
  retry: boolean; // whether Retry is likely to work
  transient: boolean; // worth one automatic retry on the server
  detail: string; // safe diagnostic code
};

const KEY = /sk-ant-[\w-]+/g;

function safe(s: string, max: number): string {
  // A tool-JSON parse error quotes the model's raw tool input, which can
  // echo the traveler's words: keep the error, drop the quoted input.
  return s
    .replace(/\. JSON: [\s\S]*$/, '. JSON: [omitted]')
    .replace(/(Unexpected token[^,]*), "[\s\S]*?" is not valid JSON/, '$1')
    .replace(KEY, '[key]').replace(/\s+/g, ' ').trim().slice(0, max);
}

/**
 * The key's shape, never the key: whether it has the Anthropic prefix and
 * whether pasted quotes or whitespace are in it. For a 401 diagnostic.
 */
export function apiKeyShape(raw: string | undefined): string {
  const k = raw ?? '';
  if (!k) return 'key: not set';
  const bits = [
    `prefix ${/^\s*["']?sk-ant-/.test(k) ? 'sk-ant- ok' : 'not sk-ant-'}`,
    /["']/.test(k) ? 'has quotes' : 'no quotes',
    /\s/.test(k.trim()) ? 'whitespace inside' : /^\s|\s$/.test(k) ? 'whitespace at ends' : 'no whitespace',
  ];
  return `key: ${bits.join(', ')}`;
}

export function classifyPlannerError(e: unknown, model: string): PlannerFailure {
  const err = (e && typeof e === 'object' ? e : {}) as {
    status?: number;
    name?: string;
    message?: string;
    error?: { error?: { type?: string; message?: string }; type?: string; message?: string };
  };
  const status = typeof err.status === 'number' ? err.status : undefined;
  const name = typeof err.name === 'string' ? err.name : e instanceof Error ? e.name : 'error';
  const body = err.error?.error ?? err.error ?? {};
  const apiType = typeof body.type === 'string' ? body.type : '';
  const apiMsg = typeof body.message === 'string' ? body.message : '';
  const raw = typeof err.message === 'string' ? err.message : String(e);
  const detail = status
    ? safe(`api ${status} ${apiType}: ${apiMsg || raw}`, 320)
    : safe(`${name}: ${raw}`, 240);
  const text = `${apiMsg} ${raw}`.toLowerCase();

  const out = (category: PlannerErrorCategory, message: string, retry: boolean, transient: boolean): PlannerFailure => ({
    category,
    message,
    retry,
    transient,
    detail,
  });

  // Timeouts and connection failures (no HTTP status).
  if (/timeout/i.test(name) || /timed? ?out/.test(text)) {
    return out('timeout', 'The AI took too long to answer. Your message is kept. Tap Retry, which usually works on a second try.', true, true);
  }
  if (/connection/i.test(name) || /fetch failed|econnreset|enotfound|socket hang up|network/.test(text)) {
    return out('network', "FujinTrip couldn't reach the AI service just now. Your message is kept. Tap Retry.", true, true);
  }
  // The SDK's own parse failure on a tool call's JSON (streamed tool input).
  if (/unable to parse tool parameter json/.test(text)) {
    return out('reply', "The AI's answer came back garbled. Your message is kept. Tap Retry.", true, true);
  }

  if (status === 429 || status === 529 || status === 503 || apiType === 'overloaded_error' || apiType === 'rate_limit_error') {
    return out('busy', 'The AI service is overloaded right now. Your message is kept. Tap Retry in a minute.', true, true);
  }
  if (status === 401 || apiType === 'authentication_error') {
    const f = out('setup', "Fujin AI can't answer right now — it's a problem on our side, not yours, and we've logged it. Please try again in a little while.", true, false);
    return { ...f, detail: `${f.detail} (${apiKeyShape(process.env.ANTHROPIC_API_KEY)})` };
  }
  if (status === 403 || apiType === 'permission_error') {
    return out('setup', `Fujin AI isn't set up correctly on our side (our account can't use ${model}). We've logged it.`, true, false);
  }
  if (status === 404 || apiType === 'not_found_error') {
    return out('setup', `Fujin AI isn't set up correctly on our side (model ${model} isn't available). We've logged it.`, true, false);
  }
  if (status === 402 || /credit balance|billing|purchase credits|spend limit|usage limit/.test(text)) {
    return out('setup', "Fujin AI is paused on our side (the AI account's credit or spend limit). We've logged it.", true, false);
  }
  if (status === 413 || /prompt is too long|too many tokens|request too large/.test(text)) {
    return out('request', 'This conversation got too long for the AI. Start a new trip, or tap Retry.', true, false);
  }
  if (status === 400 || apiType === 'invalid_request_error') {
    return out('request', "The AI service rejected our request. That's a bug on our side, and we've logged it. Tap Retry or rephrase.", true, false);
  }
  if (status && status >= 500) {
    return out('service', 'The AI service had an internal error. Your message is kept. Tap Retry.', true, true);
  }
  return out('unknown', "Something went wrong on our side, and we've logged it. Your message is kept. Tap Retry.", true, false);
}
