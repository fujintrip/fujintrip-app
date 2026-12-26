import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import ServiceWorkerRegister from '../components/ServiceWorkerRegister';
import { AuthProvider } from '../components/AccountGate';
import { Inter, Plus_Jakarta_Sans } from 'next/font/google';
import { GtmBody, GtmHead } from '../components/Gtm';

// Type system (Nov 15, 2026; display face changed Nov 21 — UX
// direction round 2, P0-2; light 300 added Nov 21 — Dribbble
// makeover): two families, self-hosted WOFF2 variable fonts via
// next/font/google — no Google Fonts request at runtime,
// display:swap so a font never blocks first paint. Plus Jakarta Sans
// (variable, 200–800) is the display face for headings, the hero and
// prices; Inter 400/600/700 is the body + UI face. DM Sans was dropped
// — it spoke in the same voice as Inter, so headings and body looked
// identical. Prices use the display face with tabular-nums, not a mono
// face. The 300 weight is the makeover's large light headline.
// Serif (Dec 2, 2026 — design-trends run): the greeting headline is a
// serif — the late-2026 serif revival (serif hero headlines on 13 of
// 21 award-winning hotel sites, most at regular weight or lighter;
// Winfluential study, Nov 25, 2026). The serif is the Georgia system
// stack (--font-serif in globals.css), NOT a downloaded face: loading
// a downloaded serif via next/font/google needs a runtime fetch from
// fonts.gstatic.com that the sandbox gates behind approval, which
// stalls the dev-server tests and the build. Georgia is the
// screen-designed editorial serif every device already has, at
// regular 400 — never thin. Headings, prices and UI stay Plus
// Jakarta Sans; the serif never spreads beyond the greeting line.
const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['300', '500', '600', '700', '800'],
  variable: '--font-display',
  display: 'swap',
});
const inter = Inter({
  subsets: ['latin'],
  variable: '--font-body',
  weight: ['400', '600', '700'],
  display: 'swap',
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
      className={`${jakarta.variable} ${inter.variable}`}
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
      </body>
    </html>
  );
}
