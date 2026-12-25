// Theme resolution — one source of truth for light/dark.
// (Defect, Nov 14 2026: first load paired a light page with a dark
// map and a toggle reading "Switch to light theme" — the pre-paint
// script's decision, the React state and the map disagreed. The fix
// resolves the theme once, writes it back to <html> when it differs,
// and syncs in a layout effect, before first paint.)
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/theme.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveTheme, readTheme, applyTheme, THEME_KEY } from '../lib/theme.ts';

test('resolveTheme: an explicit saved choice persists', () => {
  assert.equal(resolveTheme('dark'), 'dark');
  assert.equal(resolveTheme('light'), 'light');
});

test('resolveTheme: no saved choice (or a bogus one) is light — default light is white (owner, Dec 25 2026)', () => {
  assert.equal(resolveTheme(null), 'light');
  assert.equal(resolveTheme('banana'), 'light');
  assert.equal(resolveTheme(''), 'light');
});

// Minimal browser stubs: the lib only touches document/window/
// localStorage at call time, never at import time.
function installStubs({ attr = null, stored = null, osDark = false } = {}) {
  const calls = { setAttr: [], setItem: [], dispatched: [] };
  const saved = {
    document: globalThis.document,
    window: globalThis.window,
    localStorage: globalThis.localStorage,
  };
  globalThis.document = {
    documentElement: {
      getAttribute: () => attr,
      setAttribute: (k, v) => calls.setAttr.push([k, v]),
    },
  };
  globalThis.window = {
    matchMedia: () => ({ matches: osDark }),
    dispatchEvent: (e) => calls.dispatched.push(e),
    CustomEvent: class CustomEvent {
      constructor(type, init) {
        this.type = type;
        this.detail = init?.detail;
      }
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  globalThis.localStorage = {
    getItem: () => stored,
    setItem: (k, v) => calls.setItem.push([k, v]),
  };
  return {
    calls,
    restore() {
      if (saved.document === undefined) delete globalThis.document;
      else globalThis.document = saved.document;
      if (saved.window === undefined) delete globalThis.window;
      else globalThis.window = saved.window;
      if (saved.localStorage === undefined) delete globalThis.localStorage;
      else globalThis.localStorage = saved.localStorage;
    },
  };
}

test('readTheme: the <html> attribute wins when present', () => {
  const s = installStubs({ attr: 'dark', stored: 'light', osDark: false });
  try {
    assert.equal(readTheme(), 'dark');
  } finally {
    s.restore();
  }
  const s2 = installStubs({ attr: 'light', stored: 'dark', osDark: true });
  try {
    assert.equal(readTheme(), 'light');
  } finally {
    s2.restore();
  }
});

test('readTheme: no attribute falls back to the stored choice, then light — the OS dark preference is never read', () => {
  const s = installStubs({ attr: null, stored: 'dark', osDark: false });
  try {
    assert.equal(readTheme(), 'dark');
  } finally {
    s.restore();
  }
  const s2 = installStubs({ attr: null, stored: null, osDark: true });
  try {
    assert.equal(readTheme(), 'light', 'OS dark + cleared storage is still light');
  } finally {
    s2.restore();
  }
  const s3 = installStubs({ attr: null, stored: null, osDark: false });
  try {
    assert.equal(readTheme(), 'light');
  } finally {
    s3.restore();
  }
});

test('applyTheme: writes the attribute, persists the choice, and notifies listeners — so page, toggle and map can never disagree', () => {
  const s = installStubs({ attr: 'light', stored: 'light', osDark: false });
  try {
    applyTheme('dark');
    assert.deepEqual(s.calls.setAttr, [['data-theme', 'dark']]);
    assert.deepEqual(s.calls.setItem, [[THEME_KEY, 'dark']]);
    assert.equal(s.calls.dispatched.length, 1);
    assert.equal(s.calls.dispatched[0].type, 'fujintrip:theme');
    assert.equal(s.calls.dispatched[0].detail, 'dark');
  } finally {
    s.restore();
  }
});

test('applyTheme: an explicit light choice is saved too, so it returns white after dark', () => {
  const s = installStubs({ attr: 'dark', stored: 'dark', osDark: true });
  try {
    applyTheme('light');
    assert.deepEqual(s.calls.setAttr, [['data-theme', 'light']]);
    assert.deepEqual(s.calls.setItem, [[THEME_KEY, 'light']]);
  } finally {
    s.restore();
  }
});

test('pre-paint script and CSS: light default, no prefers-color-scheme, white light page background', async () => {
  const fs = await import('node:fs');
  const layout = fs.readFileSync(new URL('../app/layout.tsx', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  const script = layout.match(/const THEME_SCRIPT = `([^`]+)`/)[1];
  assert.ok(!script.includes('prefers-color-scheme'), 'the OS dark preference is not read');
  assert.ok(!script.includes('matchMedia'));
  assert.ok(layout.includes('data-theme="light"'), 'SSR default is light');
  // Run the script against stubs: cleared storage is light, saved dark is dark.
  for (const [stored, want] of [[null, 'light'], ['dark', 'dark'], ['light', 'light'], ['x', 'light']]) {
    let set = null;
    const fn = new Function('localStorage', 'document', 'window', script);
    fn({ getItem: () => stored }, { documentElement: { setAttribute: (_k, v) => { set = v; } } }, { matchMedia: () => ({ matches: true }) });
    assert.equal(set, want, `stored=${stored}`);
  }
  assert.match(css, /(^|\n)body\{margin:0;background:#ffffff;/, 'light page background is #ffffff');
  assert.ok(!/@media\s*\(prefers-color-scheme/.test(css), 'no OS-driven dark CSS');
});

test('liveFaresShown: the general no-fare line hides while Ignav or LetsFG shows live fares', async () => {
  const { liveFaresShown, noFareMessage } = await import('../lib/homeTabs.ts');
  const live = { status: 'done', data: { live: true, itineraries: [{}] } };
  const none = { status: 'done', data: { live: false, itineraries: [] } };
  assert.equal(liveFaresShown(live, none), true, 'Ignav live → hide');
  assert.equal(liveFaresShown(none, live), true, 'LetsFG live → hide');
  assert.equal(liveFaresShown(none, none), false, 'nothing live → show');
  assert.equal(liveFaresShown({ status: 'loading', data: null }, none), false);
  assert.equal(liveFaresShown({ status: 'done', data: { live: true, itineraries: [] } }, none), false, 'live but zero fares is not "shown"');
  assert.match(noFareMessage(undefined, 0), /^Live fares aren't available right now\./);
});
