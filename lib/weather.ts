// Weather for the trip dates — Open-Meteo (Dec 16, 2026).
//
// Open-Meteo's FREE API is non-commercial only (their terms, read Dec 16,
// 2026: "You may only use the free API services for non-commercial
// purposes"; sites with subscriptions or ads are commercial). FujinTrip
// earns commission, so this runs only with a commercial key:
// OPEN_METEO_API_KEY → https://customer-api.open-meteo.com (host from
// their pricing page) with &apikey=. No key → no weather, never faked.
//
// Forecast only: up to 16 days ahead. Further out, the guide says the
// forecast opens 16 days before — no "typical weather" is invented.
// Licence CC BY 4.0: show "Weather data by Open-Meteo.com" with a link.

const FORECAST = 'https://customer-api.open-meteo.com/v1/forecast';
const MAX_DAYS_AHEAD = 16;
const CACHE_MS = 3 * 60 * 60 * 1000;

export const OPEN_METEO_ATTRIBUTION = { text: 'Weather data by Open-Meteo.com', url: 'https://open-meteo.com/' };

export type DayWeather = {
  date: string;
  tempMaxC: number;
  tempMinC: number;
  rainChancePct: number | null;
  code: number;
  summary: string;
};

export type WeatherResult =
  | { state: 'ok'; source: 'Open-Meteo forecast'; days: DayWeather[]; checkedAt: string }
  | { state: 'not_configured' | 'too_far' | 'past' | 'unavailable'; reason: string };

export function weatherConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean((env.OPEN_METEO_API_KEY ?? '').trim());
}

// WMO weather codes (Open-Meteo docs) → short words.
export function weatherWord(code: number): string {
  if (code === 0) return 'Clear';
  if (code <= 2) return 'Partly cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Fog';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 67) return 'Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Showers';
  if (code >= 85 && code <= 86) return 'Snow showers';
  if (code >= 95) return 'Thunderstorms';
  return 'Mixed';
}

export function daysAhead(date: string, now: Date = new Date()): number {
  const d = Date.parse(`${date}T00:00:00Z`);
  const today = Date.parse(`${now.toISOString().slice(0, 10)}T00:00:00Z`);
  return Math.round((d - today) / 86_400_000);
}

export function parseForecast(payload: unknown): DayWeather[] {
  const daily = (payload as { daily?: Record<string, unknown[]> })?.daily;
  if (!daily || !Array.isArray(daily.time)) return [];
  const out: DayWeather[] = [];
  daily.time.forEach((t, i) => {
    const max = Number(daily.temperature_2m_max?.[i]);
    const min = Number(daily.temperature_2m_min?.[i]);
    const code = Number(daily.weather_code?.[i]);
    const rain = daily.precipitation_probability_max?.[i];
    if (typeof t !== 'string' || !Number.isFinite(max) || !Number.isFinite(min) || !Number.isFinite(code)) return;
    out.push({
      date: t,
      tempMaxC: Math.round(max),
      tempMinC: Math.round(min),
      rainChancePct: typeof rain === 'number' && Number.isFinite(rain) ? Math.round(rain) : null,
      code,
      summary: weatherWord(code),
    });
  });
  return out;
}

const cache = new Map<string, { at: number; value: WeatherResult }>();

export async function tripWeather(
  input: { lat: number; lng: number; startDate: string; endDate: string },
  fetchImpl: typeof fetch = fetch,
  now: Date = new Date()
): Promise<WeatherResult> {
  if (!weatherConfigured()) return { state: 'not_configured', reason: 'Weather is not connected yet.' };
  if (!Number.isFinite(input.lat) || !Number.isFinite(input.lng)) return { state: 'unavailable', reason: 'No coordinates.' };
  const startAhead = daysAhead(input.startDate, now);
  const endAhead = daysAhead(input.endDate, now);
  if (endAhead < 0) return { state: 'past', reason: 'These dates have passed.' };
  if (startAhead > MAX_DAYS_AHEAD - 1) {
    return { state: 'too_far', reason: `The forecast opens ${MAX_DAYS_AHEAD} days before your trip.` };
  }
  const start = startAhead < 0 ? now.toISOString().slice(0, 10) : input.startDate;
  const end = endAhead > MAX_DAYS_AHEAD - 1 ? new Date(now.getTime() + (MAX_DAYS_AHEAD - 1) * 86_400_000).toISOString().slice(0, 10) : input.endDate;
  const key = `${input.lat.toFixed(2)}|${input.lng.toFixed(2)}|${start}|${end}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  const params = new URLSearchParams({
    latitude: String(input.lat),
    longitude: String(input.lng),
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code',
    timezone: 'auto',
    start_date: start,
    end_date: end,
    apikey: (process.env.OPEN_METEO_API_KEY ?? '').trim(),
  });
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetchImpl(`${FORECAST}?${params}`, { signal: controller.signal }).finally(() => clearTimeout(timer));
    if (!res.ok) return { state: 'unavailable', reason: `Open-Meteo answered ${res.status}` };
    const days = parseForecast(await res.json().catch(() => null));
    if (!days.length) return { state: 'unavailable', reason: 'No forecast returned.' };
    const value: WeatherResult = { state: 'ok', source: 'Open-Meteo forecast', days, checkedAt: new Date().toISOString() };
    cache.set(key, { at: Date.now(), value });
    return value;
  } catch {
    return { state: 'unavailable', reason: 'Weather lookup failed.' };
  }
}
