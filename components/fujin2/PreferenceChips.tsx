'use client';
// Preference chips row + editor — Fujin AI 2.0 (Dec 1, 2026).
// Only what the traveler stated or picked; an empty profile says
// nothing and the row does not render. Each chip has a × delete
// (removes that one field via onProfileChange, announces
// "Removed {label}."). Tapping the chip body fills the chat input
// with "Change {label}" so the traveler edits by chatting. The
// expandable editor writes through onProfileChange immediately —
// no Save button. "Forget all my preferences" calls
// onProfileChange({}) and the parent announces it in chat.
import { useState } from 'react';
import { DIETARY_OPTIONS, preferenceChips, type TravelerProfile } from '../../lib/preferences';

export default function PreferenceChips({
  profile,
  onProfileChange,
  onEditRequest,
  onRemoved,
  onForgetAll,
}: {
  profile: TravelerProfile;
  onProfileChange: (p: TravelerProfile) => void;
  onEditRequest: (text: string) => void;
  onRemoved: (label: string) => void;
  onForgetAll: () => void;
}) {
  const [editorOpen, setEditorOpen] = useState(false);
  const [status, setStatus] = useState('');
  const chips = preferenceChips(profile);
  if (!chips.length) return null;
  const removeField = (field: keyof TravelerProfile, label: string) => {
    const next = { ...profile };
    delete next[field];
    onProfileChange(next);
    setStatus(`Removed ${label}.`);
    onRemoved(label);
  };
  const set = (patch: Partial<TravelerProfile>) => onProfileChange({ ...profile, ...patch });
  return (
    <div className="f2-prefs">
      <div className="f2-prefs-head">
        <span>Remembered for you</span>
        <button
          type="button"
          className="ghost f2-prefs-clear"
          onClick={() => {
            onProfileChange({});
            setStatus('Forgot all your preferences.');
            onForgetAll();
          }}
        >
          Clear all
        </button>
      </div>
      <div className="f2-prefs-chips">
        {chips.map((c) => (
          <span key={c.field} className="f2-pref-chip">
            <button type="button" className="f2-pref-chip-body" onClick={() => onEditRequest(`Change ${c.label}`)} title={`Change ${c.label}`}>
              {c.label}
            </button>
            <button type="button" className="f2-pref-chip-x" aria-label={`Remove ${c.label} preference`} onClick={() => removeField(c.field, c.label)}>
              ×
            </button>
          </span>
        ))}
        <button type="button" className="ghost f2-prefs-edit" aria-expanded={editorOpen} onClick={() => setEditorOpen((v) => !v)}>
          Edit preferences {editorOpen ? '▴' : '▾'}
        </button>
      </div>
      {status && (
        <p className="f2-prefs-status" role="status">
          {status}
        </p>
      )}
      {editorOpen && (
        <div className="f2-prefs-editor">
          <label>
            Nonstop / direct flights
            <input
              type="checkbox"
              checked={profile.flightStyle === 'direct'}
              onChange={(e) => set({ flightStyle: e.target.checked ? 'direct' : undefined })}
            />
          </label>
          <label>
            Seat
            <select value={profile.seat ?? ''} onChange={(e) => set({ seat: (e.target.value || undefined) as TravelerProfile['seat'] })}>
              <option value="">No preference</option>
              <option value="window">Window</option>
              <option value="aisle">Aisle</option>
            </select>
          </label>
          <label>
            Food style
            <select value={profile.foodStyle ?? ''} onChange={(e) => set({ foodStyle: (e.target.value || undefined) as TravelerProfile['foodStyle'] })}>
              <option value="">No preference</option>
              <option value="street">Street food</option>
              <option value="fine">Fine dining</option>
              <option value="local">Local food</option>
            </select>
          </label>
          <label>
            Pace
            <select value={profile.pace ?? ''} onChange={(e) => set({ pace: (e.target.value || undefined) as TravelerProfile['pace'] })}>
              <option value="">No preference</option>
              <option value="slow">Slow</option>
              <option value="relaxed">Relaxed</option>
              <option value="fast">Fast</option>
            </select>
          </label>
          <label>
            Dietary
            <select value={profile.dietary ?? 'none'} onChange={(e) => set({ dietary: e.target.value as TravelerProfile['dietary'] })}>
              {DIETARY_OPTIONS.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Morning departures
            <input
              type="checkbox"
              checked={profile.departureTime === 'morning'}
              onChange={(e) => set({ departureTime: e.target.checked ? 'morning' : undefined })}
            />
          </label>
          <label>
            Budget band
            <select value={profile.budgetBand ?? ''} onChange={(e) => set({ budgetBand: (e.target.value || undefined) as TravelerProfile['budgetBand'] })}>
              <option value="">No preference</option>
              <option value="budget">Budget</option>
              <option value="mid">Mid-range</option>
              <option value="premium">Premium</option>
            </select>
          </label>
          <label>
            Max sights a day
            <input
              type="number"
              min={1}
              max={10}
              value={profile.maxSightsPerDay ?? ''}
              aria-label="Max sights a day"
              onChange={(e) => {
                const n = Number(e.target.value);
                set({ maxSightsPerDay: Number.isInteger(n) && n >= 1 && n <= 10 ? n : undefined });
              }}
            />
          </label>
          <label>
            Earliest start (HH:MM)
            <input
              type="time"
              value={profile.latestStart ?? ''}
              aria-label="Earliest start time"
              onChange={(e) => set({ latestStart: e.target.value || undefined })}
            />
          </label>
          <label>
            Nap window after lunch
            <input type="checkbox" checked={profile.napWindow === true} onChange={(e) => set({ napWindow: e.target.checked ? true : undefined })} />
          </label>
          <label>
            Local gems only
            <input type="checkbox" checked={profile.localGemsOnly === true} onChange={(e) => set({ localGemsOnly: e.target.checked ? true : undefined })} />
          </label>
          <button
            type="button"
            className="ghost f2-prefs-forget"
            onClick={() => {
              onProfileChange({});
              setEditorOpen(false);
              onForgetAll();
            }}
          >
            Forget all my preferences
          </button>
        </div>
      )}
    </div>
  );
}
