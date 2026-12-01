'use client';
// Day strip + selected-day detail — Fujin AI 2.0 (Dec 1, 2026).
// One button per trip day (14 days means 14 buttons, never a fixed 3).
// Selected: background var(--ink), color var(--card) — the selected-pill
// trap: --on-ink is white in BOTH themes, so white text on an --ink
// pill is invisible in dark mode; --card is always the opposite of
// --ink. Weather shows only when the plan carries it — never invented.
import type { Plan } from '../../lib/planner';

export default function DayStrip({
  days,
  selectedDay,
  onSelect,
  cardDays,
}: {
  days: Plan['days'];
  selectedDay: number;
  onSelect: (day: number) => void;
  // Trip-card days carry the weather the plan has (TripCardDay.weatherF).
  // Shown only when present — never an invented temperature.
  cardDays?: Array<{ day: number; weatherF: number }>;
}) {
  const selected = days.find((d) => d.day === selectedDay) ?? null;
  const selectedWeather = cardDays?.find((d) => d.day === selectedDay)?.weatherF;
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
        </div>
      )}
    </div>
  );
}
