// Discover / remix cards — Layla Phase 1 (Dec 1, 2026). "Start from a
// trip" in the S0 canvas: FujinTrip's own ready-made packages only
// (featuredPackages — never invented trips). A tap seeds the chat with
// that route via onSelect, and the chat builds the plan around it.
//
// The cards sit behind one toggle: S0 is minimal-first by design and
// the first-viewport budget is 10 interactive elements (pinned by
// tests/dev-server.test.mjs) — six always-rendered card buttons would
// blow it. The grid renders only once the traveler opens it.
//
// Honest label, and a deliberate deviation from the spec: the spec
// asked for a "flights not included" label, but that is false for our
// packages — the planner's per-person total INCLUDES the flight
// estimate. So the card says "planning estimate" and the note says
// flights are included as an estimate and re-checked live in the chat.
'use client';
import { useState } from 'react';
import { featuredPackages, PACKAGE_ESTIMATE_LABEL } from '../../lib/packages';
import { foodThemes } from '../../lib/foodThemes';
import { SafeImg } from '../FujinChat';

export default function DiscoverCards({
  onSelect,
}: {
  onSelect: (destination: string, cities: string[], theme?: 'food') => void;
}) {
  const [open, setOpen] = useState(false);
  const pkgs = featuredPackages();
  const themes = foodThemes();
  return (
    <div className="f2-discover">
      <h3>Start from a trip</h3>
      <button type="button" className="ghost f2-discover-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {open ? 'Hide trips ▴' : 'Browse trips ▾'}
      </button>
      {open && (
        <>
          <p className="f2-discover-note">
            Ready-made trips — tap one and Fujin builds your plan around it. Prices are per traveler, {PACKAGE_ESTIMATE_LABEL.toLowerCase()}s; flights are included as an estimate and re-checked live in the chat.
          </p>
          <div className="f2-discover-grid">
            {pkgs.map((pkg) => (
              <button key={pkg.id} type="button" className="f2-discover-card" onClick={() => onSelect(pkg.destination, pkg.stops)}>
                {pkg.photo ? (
                  <span className="f2-discover-photo">
                    <SafeImg src={pkg.photo} alt={pkg.destination} label={pkg.destination} />
                  </span>
                ) : null}
                <span className="f2-discover-name">{pkg.destination}</span>
                <span className="f2-discover-route">{pkg.stops.join(' → ')}</span>
                <span className="f2-discover-meta">
                  {pkg.nights} nights · {pkg.experiences} experiences
                </span>
                <span className="f2-discover-price">from ${pkg.best.perTraveler.toLocaleString()} per traveler</span>
                <span className="f2-discover-estimate">{PACKAGE_ESTIMATE_LABEL}</span>
              </button>
            ))}
          </div>
          {/* Food-first themes (Dec 6 learning #2): same packages,
              food as the headline. Behind the same toggle, so the S0
              first-viewport budget is untouched. A tap seeds the
              chat food-first. */}
          <h4 className="f2-discover-food-head">Food-first trips</h4>
          <p className="f2-discover-note">
            Trips built around eating — markets, street food and local spots headline every day of the plan.
          </p>
          <div className="f2-discover-grid">
            {themes.map((theme) => (
              <button
                key={theme.id}
                type="button"
                className="f2-discover-card f2-discover-food-card"
                onClick={() => onSelect(theme.destination, theme.stops, 'food')}
              >
                {theme.photo ? (
                  <span className="f2-discover-photo">
                    <SafeImg src={theme.photo} alt={theme.destination} label={theme.destination} />
                  </span>
                ) : null}
                <span className="f2-discover-name">{theme.title}</span>
                <span className="f2-discover-route">{theme.stops.join(' → ')}</span>
                <span className="f2-discover-meta">{theme.nights} nights · food-first</span>
                <span className="f2-discover-price">from ${theme.perTraveler.toLocaleString()} per traveler</span>
                <span className="f2-discover-estimate">{PACKAGE_ESTIMATE_LABEL}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
