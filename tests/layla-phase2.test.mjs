// Layla Phase 2 (partial, Dec 2, 2026): weather per day + dietary
// preferences + one food line per day.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/layla-phase2.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dayWeatherLine, forecastForDay, weatherCodeLabel } from '../lib/dayWeather.ts';
import { foodLineForCity } from '../lib/dayFood.ts';
import { fetchForecast } from '../lib/daySwap.ts';
import { preferenceChips, profileSummary } from '../lib/preferences.ts';

const chat2 = readFileSync(new URL('../components/FujinChat2.tsx', import.meta.url), 'utf8');
const dayStrip = readFileSync(new URL('../components/fujin2/DayStrip.tsx', import.meta.url), 'utf8');
const daySwap = readFileSync(new URL('../lib/daySwap.ts', import.meta.url), 'utf8');
const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
const chips = readFileSync(new URL('../components/fujin2/PreferenceChips.tsx', import.meta.url), 'utf8');
const fujinRoute = readFileSync(new URL('../app/api/fujin/route.ts', import.meta.url), 'utf8');

const fc = (over = {}) => ({
  date: '2026-12-08',
  precip: 20,
  code: 0,
  tempMax: 72.4,
  tempMin: 58.1,
  ...over,
});

test('weatherCodeLabel: WMO codes read in plain words; unknown or missing code says nothing', () => {
  assert.equal(weatherCodeLabel(0), 'Clear');
  assert.equal(weatherCodeLabel(2), 'Partly cloudy');
  assert.equal(weatherCodeLabel(61), 'Light rain');
  assert.equal(weatherCodeLabel(63), 'Rain');
  assert.equal(weatherCodeLabel(71), 'Light snow');
  assert.equal(weatherCodeLabel(95), 'Thunderstorms');
  assert.equal(weatherCodeLabel(null), '');
  assert.equal(weatherCodeLabel(undefined), '');
  assert.equal(weatherCodeLabel(999), '');
});

test('forecastForDay: matches the calendar day; missing city or date is null, never a neighbor day', () => {
  const byCity = { Paris: [fc({ date: '2026-12-08' }), fc({ date: '2026-12-09', code: 61 })] };
  // Local-midnight dates: the lookup uses calendar fields, so it is
  // the same day in any timezone the traveler browses from.
  assert.equal(forecastForDay(byCity, 'Paris', new Date(2026, 11, 8)).code, 0);
  assert.equal(forecastForDay(byCity, 'Paris', new Date(2026, 11, 9)).code, 61);
  assert.equal(forecastForDay(byCity, 'Paris', new Date(2026, 11, 10)), null);
  assert.equal(forecastForDay(byCity, 'Rome', new Date(2026, 11, 8)), null);
  assert.equal(forecastForDay(null, 'Paris', new Date(2026, 11, 8)), null);
  assert.equal(forecastForDay(byCity, 'Paris', new Date('not-a-date')), null);
});

test('dayWeatherLine: condition + rounded temperatures + rain chance; only the parts Open-Meteo returned', () => {
  assert.equal(dayWeatherLine(fc()), 'Clear · high 72°F, low 58°F · 20% chance of rain');
  assert.equal(dayWeatherLine(fc({ code: null, precip: null })), 'High 72°F, low 58°F');
  assert.equal(dayWeatherLine(fc({ code: null, tempMax: null, tempMin: null })), '20% chance of rain');
  assert.equal(dayWeatherLine(fc({ tempMax: null, tempMin: null, precip: null })), 'Clear');
  assert.equal(dayWeatherLine(fc({ tempMax: 72.6, tempMin: 58.4 })), 'Clear · high 73°F, low 58°F · 20% chance of rain');
  assert.equal(dayWeatherLine(fc({ code: 999 })), 'High 72°F, low 58°F · 20% chance of rain');
  assert.equal(dayWeatherLine(fc({ code: null, tempMax: null, tempMin: null, precip: null })), null);
  assert.equal(dayWeatherLine(null), null);
  assert.equal(dayWeatherLine(undefined), null);
});

test('foodLineForCity: the top place, dish quoted, price band when present; no places is null', () => {
  const food = {
    city: 'Paris',
    tz: 'Europe/Paris',
    places: [
      { name: 'Le Comptoir', dish: 'Cozy bistro serving duck confit.', quote: 'Cozy bistro serving duck confit.', priceBand: '$$' },
      { name: 'Second Place', dish: 'Another dish.', quote: 'Another dish.' },
    ],
    checkedAt: '2026-12-02T12:00:00.000Z',
  };
  assert.equal(foodLineForCity(food), 'Le Comptoir — Cozy bistro serving duck confit. · $$');
  assert.equal(foodLineForCity({ ...food, places: [{ name: 'Le Comptoir' }] }), 'Le Comptoir');
  assert.equal(foodLineForCity({ ...food, places: [] }), null);
  assert.equal(foodLineForCity(null), null);
  assert.equal(foodLineForCity(undefined), null);
});

test('fetchForecast: Open-Meteo is asked for daily highs/lows in °F and they come back on the entry', async () => {
  const realFetch = globalThis.fetch;
  let seenUrl = '';
  const start = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const iso = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
  globalThis.fetch = async (url) => {
    seenUrl = String(url);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        daily: {
          time: [iso],
          precipitation_probability_max: [20],
          weathercode: [0],
          temperature_2m_max: [72.4],
          temperature_2m_min: [58.1],
        },
      }),
    };
  };
  try {
    const { byCity, available } = await fetchForecast(['Paris']);
    assert.match(seenUrl, /temperature_2m_max/);
    assert.match(seenUrl, /temperature_2m_min/);
    assert.match(seenUrl, /temperature_unit=fahrenheit/);
    assert.equal(available, true);
    assert.equal(byCity.Paris.length, 1);
    assert.equal(byCity.Paris[0].tempMax, 72.4);
    assert.equal(byCity.Paris[0].tempMin, 58.1);
    assert.equal(byCity.Paris[0].precip, 20);
    assert.equal(byCity.Paris[0].code, 0);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('dietary: a set diet shows as a chip and in the summary, like any other preference; "none" shows nothing', () => {
  assert.deepEqual(preferenceChips({ dietary: 'vegan' }), [{ field: 'dietary', label: 'Vegan' }]);
  assert.deepEqual(preferenceChips({ dietary: 'gluten-free' }), [{ field: 'dietary', label: 'Gluten-free' }]);
  assert.deepEqual(preferenceChips({ dietary: 'halal' }), [{ field: 'dietary', label: 'Halal' }]);
  assert.deepEqual(preferenceChips({ dietary: 'none' }), []);
  assert.deepEqual(preferenceChips({}), []);
  assert.match(profileSummary({ dietary: 'vegan' }), /vegan/);
  assert.match(profileSummary({ dietary: 'vegetarian', pace: 'slow' }), /vegetarian/);
  assert.doesNotMatch(profileSummary({ dietary: 'none' }), /dietary/i);
});

test('wiring: the chat fetches the forecast + one food listing per stop city and hands both to the DayStrip', () => {
  assert.match(chat2, /fetch\('\/api\/weather'/);
  assert.match(chat2, /fetch\('\/api\/food'/);
  assert.match(chat2, /cardDays=\{tripCard\.stops\.flatMap\(\(s\) => s\.days\.map\(\(d\) => \(\{\s*\.\.\.d, city: s\.city\s*\}\)\)\)\}/);
  assert.match(chat2, /forecastByCity=\{forecast\?\.byCity\}/);
  assert.match(chat2, /forecastCheckedAt=\{forecast\?\.checkedAt/);
  assert.match(chat2, /foodByCity=\{foodByCity\}/);
  // No month yet (a trip with no date) means no forecast fetch.
  assert.match(chat2, /if \(!tripCard \|\| !lastParsed\?\.month\) return;/);
});

test('wiring: the DayStrip renders the weather + food lines only when the data is there, labelled with source + checked time', () => {
  assert.match(dayStrip, /forecastForDay\(forecastByCity, selectedCity, selectedCard\.date\)/);
  assert.match(dayStrip, /dayWeatherLine\(forecast\)/);
  assert.match(dayStrip, /foodLineForCity\(food\)/);
  assert.match(dayStrip, /weatherLine && forecastCheckedAt/);
  assert.match(dayStrip, /foodLine && selectedCity && food/);
  assert.match(dayStrip, /Open-Meteo forecast, checked \{formatCheckedAt\(forecastCheckedAt\)\}/);
  assert.match(dayStrip, /Wikivoyage, checked \{formatCheckedAt\(food\.checkedAt\)\}/);
});

test('wiring: dietary is in the preference editor and reaches the model prompt, like the other preferences', () => {
  const prefs = readFileSync(new URL('../lib/preferences.ts', import.meta.url), 'utf8');
  assert.match(chips, /Dietary/);
  assert.match(chips, /DIETARY_OPTIONS\.map/);
  assert.match(prefs, /export function dietaryBlock/);
  assert.match(chat2, /parsePreferenceSignals/);
  assert.match(fujinRoute, /dietaryBlock\(statePreferences\.dietary\)/);
});

test('wiring: the forecast request asks Open-Meteo for temperatures in °F; the day lines have styles', () => {
  assert.match(daySwap, /temperature_2m_max,temperature_2m_min/);
  assert.match(daySwap, /temperature_unit=fahrenheit/);
  assert.match(css, /\.f2-day-weather/);
  assert.match(css, /\.f2-day-food/);
});
