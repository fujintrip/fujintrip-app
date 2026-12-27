import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import ServiceWorkerRegister from '../components/ServiceWorkerRegister';
import { AuthProvider } from '../components/AccountGate';
import localFont from 'next/font/local';
import { GtmBody, GtmHead } from '../components/Gtm';
import ActivityTracker from '../components/home/ActivityTracker';

// Type system (Dec 25, 2026 — modern redesign): ONE family, Inter
// variable, self-hosted from app/fonts (OFL, @fontsource-variable/inter
// 6.0.0) through next/font/local. No build-time or runtime fetch from
// Google: the Google font loader failed the build ("Cannot read properties of
// null") and stalled the sandbox. Display and body are the same family —
// headings at 700/800 with tight tracking — so the old serif hero vs sans
// planner mismatch is gone. --font-display and --font-body both point at it
// so every existing rule keeps working.
const inter = localFont({
  src: './fonts/InterVariable-latin.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  variable: '--font-body',
  fallback: ['system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'sans-serif'],
});

// The theme script runs BEFORE first paint (no flash): light unless the
// traveller explicitly saved 'dark' with the toggle. The OS dark
// preference is never read (owner request, Dec 25 2026). Kept in sync
// with lib/theme.ts (resolveTheme/readTheme/applyTheme).
const THEME_SCRIPT = `(function(){var t='light';try{if(localStorage.getItem('fujintrip-theme')==='dark')t='dark';}catch(e){}document.documentElement.setAttribute('data-theme',t);})();`;

export const metadata: Metadata = {
  title: 'Fujin — Ride the wind. Pay less.',
  applicationName: 'Fujin',
  openGraph: { siteName: 'Fujin', type: 'website' },
  description: 'One complete, customized travel plan — flights, hotels, cars and sightseeing in Cheapest / Best value / Premium. Quality plus affordable prices.',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={inter.variable}
      data-theme="light"
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <GtmHead />
      </head>
      <body>
        <GtmBody />
        {/* Offline plan: registers public/sw.js so the app shell loads
            with no connection and the saved plan opens offline. */}
        <ServiceWorkerRegister />
        {/* Free-account gate (Clerk, Nov 14 2026): renders no
            ClerkProvider at all until the Clerk keys are set, so the
            site works exactly as before with no keys. */}
        <AuthProvider>{children}</AuthProvider>
        {/* Partner clicks on any page → this device's Recent activity (Dec 26, 2026). */}
        <ActivityTracker />
      </body>
    </html>
  );
}
