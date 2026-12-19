'use client';

// A page that breaks says so and offers a way back. The chat and the plan
// are kept in this browser, so a reload loses nothing. When a new version
// went up while the page was open, its old files are gone: reload once by
// itself (Dec 19, 2026: "Application error" on the preview).
import { useEffect } from 'react';

const KEY = 'fujintrip-reloaded-at';
const oldFiles = (e: Error) => e.name === 'ChunkLoadError' || /loading (css )?chunk|dynamically imported module|importing a module script failed/i.test(e.message);

export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
    if (!oldFiles(error)) return;
    try {
      if (Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < 60_000) return;
      sessionStorage.setItem(KEY, String(Date.now()));
      window.location.reload();
    } catch {
      // No storage: the button below does it.
    }
  }, [error]);
  return (
    <main style={{ maxWidth: 480, margin: '20vh auto', padding: 24, textAlign: 'center' }}>
      <h1 style={{ fontSize: 22 }}>This page stopped working</h1>
      <p>Your chat and plan are kept in this browser. Reload to carry on.</p>
      <button type="button" className="primary" onClick={() => (oldFiles(error) ? window.location.reload() : reset())}>
        Reload
      </button>
    </main>
  );
}
