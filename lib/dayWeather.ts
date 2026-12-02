// Per-day weather line for the plan (Layla Phase 2) — pure helpers
// over the Open-Meteo forecast lib/daySwap.ts fetches. A day with no
// forecast data renders nothing, never a guessed forecast.
import type { CityForecast, ForecastByCity } from './daySwap';

// WMO weather codes (Open-Meteo daily weathercode) → short plain
// words. An unknown code maps to '' so the line shows the temperature
// and rain chance it does have, never a made-up condition.
const CODE_LABELS: Record<number, string> = {
  0: 'Clear',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Fog',
  51: 'Light drizzle',
  53: 'Drizzle',
  55: 'Drizzle',
  56: 'Freezing drizzle',
  57: 'Freezing drizzle',
  61: 'Light rain',
  63: 'Rain',
  65: 'Heavy rain',
  66: 'Freezing rain',
  67: 'Freezing rain',
  71: 'Light snow',
  73: 'Snow',
  75: 'Heavy snow',
  77: 'Snow grains',
  80: 'Light rain showers',
  81: 'Rain showers',
  82: 'Heavy rain showers',
  85: 'Snow showers',
  86: 'Snow showers',
  95: 'Thunderstorms',
  96: 'Thunderstorms with hail',
  99: 'Thunderstorms with hail',
};

export function weatherCodeLabel(code: number | null | undefined): string {
  if (code === null || code === undefined) return '';
  return CODE_LABELS[code] ?? '';
}

// The forecast entry for one trip day. The date is matched on the
// calendar day (local fields, not toISOString — the card dates are
// local midnights, and a UTC conversion would shift the day for
// travelers east of Greenwich).
export function forecastForDay(
  byCity: ForecastByCity | null | undefined,
  city: string,
  date: Date
): CityForecast | null {
  if (!byCity || !city || !(date instanceof Date) || Number.isNaN(date.getTime())) return null;
  const days = byCity[city];
  if (!days) return null;
  const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return days.find((f) => f.date === iso) ?? null;
}

// One weather line for a day — condition + temperature + rain chance,
// only the parts Open-Meteo returned. Null when nothing was returned:
// the day renders no weather line rather than a made-up forecast.
export function dayWeatherLine(forecast: CityForecast | null | undefined): string | null {
  if (!forecast) return null;
  const parts: string[] = [];
  const label = weatherCodeLabel(forecast.code);
  if (label) parts.push(label);
  const hi = typeof forecast.tempMax === 'number' ? Math.round(forecast.tempMax) : null;
  const lo = typeof forecast.tempMin === 'number' ? Math.round(forecast.tempMin) : null;
  if (hi !== null && lo !== null) parts.push(`high ${hi}°F, low ${lo}°F`);
  else if (hi !== null) parts.push(`high ${hi}°F`);
  else if (lo !== null) parts.push(`low ${lo}°F`);
  if (typeof forecast.precip === 'number') parts.push(`${Math.round(forecast.precip)}% chance of rain`);
  if (!parts.length) return null;
  const line = parts.join(' · ');
  return line[0].toUpperCase() + line.slice(1);
}
