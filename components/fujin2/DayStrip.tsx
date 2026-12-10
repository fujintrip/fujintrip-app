'use client';
// Day strip + selected-day detail — Fujin AI 2.0 (Dec 1, 2026).
// One button per trip day (14 days means 14 buttons, never a fixed 3).
// Selected: background var(--ink), color var(--card) — the selected-pill
// trap: --on-ink is white in BOTH themes, so white text on an --ink
// pill is invisible in dark mode; --card is always the opposite of
// --ink. Weather shows only when the plan carries it — never invented.
//
// Layla Phase 2: the selected day also shows one weather line
// (Open-Meteo forecast: condition + temperature + rain chance, labelled
// with source + checked time) and one food line (Wikivoyage Eat listing
// for that day's city, labelled with source + checked time). A day with
// no forecast or no food listing shows no line at all — never a guessed
// forecast or an invented restaurant. The weather line sits next to the
// typical-temp already in the day heading: that is a rough planning
// number, the forecast line is the dated one.
import { formatCheckedAt } from '../../lib/priceAnchor';
import type { ForecastByCity } from '../../lib/daySwap';
import { dayWeatherLine, forecastForDay } from '../../lib/dayWeather';
import type { TonightResult } from '../../lib/food';
import { foodLineForCity } from '../../lib/dayFood';
import type { Plan } from '../../lib/planner';
import RatingChip, { type RatingChipData } from './RatingChip';

export default function DayStrip({
  days,
  selectedDay,
  onSelect,
  cardDays,
  forecastByCity,
  forecastCheckedAt,
  foodByCity,
  foodRatings,
}: {
  days: Plan['days'];
  selectedDay: number;
  onSelect: (day: number) => void;
  // Trip-card days carry the weather the plan has (TripCardDay.weatherF).
  // Shown only when present — never an invented temperature. The city
  // ties a day to its forecast and its food listing (a stop's days share
  // that stop's city); the date ties it to one forecast day.
  cardDays?: Array<{ day: number; weatherF: number; date?: Date; city?: string }>;
  forecastByCity?: ForecastByCity;
  forecastCheckedAt?: string | null;
  foodByCity?: Record<string, TonightResult>;
  // Google rating chips keyed `food:<city>` (connect-sources,
  // Dec 9, 2026). Absent/null renders no chip — never invented.
  foodRatings?: Record<string, RatingChipData | null>;
}) {
  const selected = days.find((d) => d.day === selectedDay) ?? null;
  const selectedCard = cardDays?.find((d) => d.day === selectedDay);
  const selectedWeather = selectedCard?.weatherF;
  const selectedCity = selectedCard?.city;
  const forecast =
    selectedCity && selectedCard?.date
      ? forecastForDay(forecastByCity, selectedCity, selectedCard.date)
      : null;
  const weatherLine = dayWeatherLine(forecast);
  const food = selectedCity ? foodByCity?.[selectedCity] : null;
  const foodLine = foodLineForCity(food);
  return (
    <div>
      <div className="f2-day-strip" role="group" aria-label="Days">
        {days.map((d) => (
          <button
            key={d.day}
            type="button"
            className={d.day === selectedDay ? 'f2-day-btn chosen' : 'f2-day-btn'}
            aria-pressed={d.day === selectedDay}
            onClick={() => onSelect(d.day)}
          >
            Day {d.day}
          </button>
        ))}
      </div>
      {selected && (
        <div className="f2-day-detail">
          <h3>
            Day {selected.day} — {selected.title}
            {typeof selectedWeather === 'number' ? ` · ${selectedWeather}°F typical` : ''}
          </h3>
          {foodLine && selectedCity && food && (
            <p className="f2-day-food f2-day-food-headline">
              <strong>Eat in {selectedCity}:</strong> {foodLine} — Wikivoyage, checked {formatCheckedAt(food.checkedAt)}{' '}
              <RatingChip rating={foodRatings?.[`food:${selectedCity}`]} />
            </p>
          )}
          <p>
            <strong>Morning:</strong> {selected.morning}
          </p>
          <p>
            <strong>Afternoon:</strong> {selected.afternoon}
          </p>
          <p>
            <strong>Evening:</strong> {selected.evening}
          </p>
          <p>{selected.stay}</p>
          <p>{selected.transport}</p>
          {weatherLine && forecastCheckedAt && (
            <p className="f2-day-weather">
              Weather: {weatherLine} — Open-Meteo forecast, checked {formatCheckedAt(forecastCheckedAt)}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
