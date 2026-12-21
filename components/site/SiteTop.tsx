'use client';
// The one site header (Dec 21, 2026): logo, every booking category, My
// trips, Sign in / Sign up, a theme toggle and the AI Planner button. On a
// phone the categories move to their own row under the header, scrolling
// sideways. Pages pass extra actions (the planner's New trip) as children.
import type { ReactNode } from 'react';
import { Moon, Sparkles, Sun } from 'lucide-react';
import Link from 'next/link';
import { AccountButton } from '../AccountGate';
import { BOOK_MENU } from '../../lib/siteMenu';
import { useTheme } from '../../lib/theme';
import type { HomeTabId } from '../../lib/homeTabs';
import s from './Site.module.css';

// On /search a category selects the hero search tab instead of leaving.
const TAB_FOR_HREF: Record<string, HomeTabId> = { '/flights': 'flights', '/hotels': 'hotels', '/cars': 'cars', '/activities': 'tours', '/cruises': 'cruises' };

export default function SiteTop({
  active,
  onSelectCategory,
  myTripsHref = '/trips?tab=mine',
  theme: themeProp,
  onThemeToggle,
  account,
  phoneRow = true,
  children,
}: {
  /** The menu href to mark as the current page. */
  active?: string;
  onSelectCategory?: (id: HomeTabId) => void;
  myTripsHref?: string;
  theme?: 'light' | 'dark';
  onThemeToggle?: () => void;
  /** Replaces the default Sign in / Sign up links (the planner's come back to it). */
  account?: ReactNode;
  phoneRow?: boolean;
  children?: ReactNode;
}) {
  const [ownTheme, setOwnTheme] = useTheme();
  const theme = themeProp ?? ownTheme;
  const toggle = onThemeToggle ?? (() => setOwnTheme(ownTheme === 'dark' ? 'light' : 'dark'));
  const link = (m: { href: string; label: string }) => {
    const tab = onSelectCategory ? TAB_FOR_HREF[m.href] : undefined;
    return (
      <Link
        key={m.href}
        href={m.href}
        aria-current={active === m.href ? 'page' : undefined}
        onClick={
          tab
            ? (e) => {
                e.preventDefault();
                onSelectCategory?.(tab);
              }
            : undefined
        }
      >
        {m.label}
      </Link>
    );
  };
  return (
    <>
      <header className={s.header}>
        <div className={s.headerRow}>
          <Link href="/" className={s.logo} aria-label="FujinTrip home">
            <span className={s.logoMark}>風</span>
            <span>
              Fujin<b>Trip</b>
            </span>
          </Link>
          <nav className={s.nav} aria-label="Book by category">
            {BOOK_MENU.map(link)}
          </nav>
          <div className={s.headerEnd}>
            {children}
            <Link href={myTripsHref} className={s.myTrips} aria-current={active === myTripsHref ? 'page' : undefined}>
              My trips
            </Link>
            {account ?? <AccountButton />}
            <button type="button" className={s.iconBtn} onClick={toggle} aria-label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'}>
              {theme === 'dark' ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}
            </button>
            <Link href="/planner" className={s.aiButton} data-cta="ai-planner" aria-current={active === '/planner' ? 'page' : undefined}>
              <Sparkles size={15} aria-hidden /> AI Planner
            </Link>
          </div>
        </div>
      </header>
      {phoneRow && (
        <nav className={s.navRow} aria-label="Book by category, phone">
          {BOOK_MENU.map(link)}
        </nav>
      )}
    </>
  );
}
