'use client';
// The one site header. Dec 25 2026 (owner): the row of nine category
// links is gone, on desktop and phone. The header is: logo · "Travel"
// (one menu with every booking section, icon + label + one line each) ·
// "Plan" (the Fujin AI planner) · My trips, account, theme toggle.
// The menu opens on click (not hover, so it never flickers open while the
// pointer passes), closes on Escape, outside click or a pick, and is
// keyboard-driven: ArrowDown/Up/Home/End move through the items. On a
// phone it is a full-width panel under the header. Pages pass extra
// actions (the planner's New trip) as children.
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { BedDouble, Bus, Car, CarTaxiFront, ChevronDown, Map, Moon, Package, Plane, Ship, Sparkles, Sun, Ticket, TrainFront, Utensils } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AccountButton, useAccount, useMounted } from '../AccountGate';
import { TRAVEL_MENU, activeTravelItem, type TravelIcon } from '../../lib/siteMenu';
import { useTheme } from '../../lib/theme';
import type { HomeTabId } from '../../lib/homeTabs';
import s from './Site.module.css';
import { BrandLogo } from '../brand/BrandArt';

// On /search a category selects the hero search tab instead of leaving.
const TAB_FOR_HREF: Record<string, HomeTabId> = { '/flights': 'flights', '/hotels': 'hotels', '/cars': 'cars', '/activities': 'tours', '/cruises': 'cruises' };

const ICONS: Record<TravelIcon, typeof Plane> = { plane: Plane, bed: BedDouble, ticket: Ticket, car: Car, ship: Ship, train: TrainFront, bus: Bus, taxi: CarTaxiFront, food: Utensils, package: Package, map: Map };

export default function SiteTop({
  active,
  onSelectCategory,
  myTripsHref = '/trips?tab=mine',
  theme: themeProp,
  onThemeToggle,
  account,
  children,
}: {
  /** The current page's href (defaults to the URL path). */
  active?: string;
  onSelectCategory?: (id: HomeTabId) => void;
  myTripsHref?: string;
  theme?: 'light' | 'dark';
  onThemeToggle?: () => void;
  /** Replaces the default account control (the planner's come back to it). */
  account?: ReactNode;
  /** @deprecated The phone category row is gone (Dec 25 2026); ignored. */
  phoneRow?: boolean;
  children?: ReactNode;
}) {
  const [ownTheme, setOwnTheme] = useTheme();
  const theme = themeProp ?? ownTheme;
  const toggle = onThemeToggle ?? (() => setOwnTheme(ownTheme === 'dark' ? 'light' : 'dark'));
  const pathname = usePathname();
  // Signed out, the header keeps one "Sign in" pill: My trips appears once
  // there is an account to hold trips (owner, Dec 25 2026).
  const { signedIn } = useAccount();
  const mounted = useMounted();
  const current = active ?? pathname ?? undefined;
  // "My trips" (/trips?tab=mine) is not the public Trips library.
  const section = current === myTripsHref ? undefined : activeTravelItem(current);

  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const close = useCallback((refocus: boolean) => {
    setOpen(false);
    if (refocus) btnRef.current?.focus();
  }, []);
  const items = () => Array.from(panelRef.current?.querySelectorAll<HTMLAnchorElement>('[role="menuitem"]') ?? []);
  const focusItem = (i: number) => {
    const list = items();
    if (!list.length) return;
    list[(i + list.length) % list.length].focus();
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) close(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close(true);
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, close]);
  // A route change (a pick that navigates) closes the menu.
  useEffect(() => setOpen(false), [pathname]);

  const onButtonKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      const last = e.key === 'ArrowUp';
      requestAnimationFrame(() => focusItem(last ? -1 : 0));
    }
  };
  const onPanelKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const list = items();
    const at = list.indexOf(document.activeElement as HTMLAnchorElement);
    if (e.key === 'ArrowDown') focusItem(at + 1);
    else if (e.key === 'ArrowUp') focusItem(at - 1);
    else if (e.key === 'Home') focusItem(0);
    else if (e.key === 'End') focusItem(-1);
    else if (e.key === 'Tab') return close(false);
    else return;
    e.preventDefault();
  };

  return (
    <header className={s.header}>
      <div className={s.headerRow}>
        <Link href="/" className={s.logo} aria-label="Fujin home">
          <span className={s.logoMark}><BrandLogo size={44} alt="" /></span>
          <span>Fujin</span>
        </Link>
        <div className={s.primary}>
          <div className={s.travelWrap} ref={wrapRef}>
            <button
              ref={btnRef}
              type="button"
              className={s.travelBtn}
              aria-haspopup="menu"
              aria-expanded={open}
              aria-controls={menuId}
              data-active={section ? 'true' : undefined}
              data-testid="travel-menu-button"
              onClick={() => setOpen((o) => !o)}
              onKeyDown={onButtonKey}
            >
              <span>Travel</span>
              {section && (
                <span className={s.travelCurrent}>
                  <span aria-hidden> · </span>
                  <span className="sr-only">, current section: </span>
                  {section.short}
                </span>
              )}
              <ChevronDown size={16} aria-hidden className={s.chevron} data-open={open ? 'true' : undefined} />
            </button>
            <div
              ref={panelRef}
              id={menuId}
              role="menu"
              aria-label="Travel"
              className={s.travelPanel}
              hidden={!open}
              onKeyDown={onPanelKey}
              data-testid="travel-menu"
            >
              {TRAVEL_MENU.map((m) => {
                const Icon = ICONS[m.icon];
                const tab = onSelectCategory ? TAB_FOR_HREF[m.href] : undefined;
                return (
                  <Link
                    key={m.href}
                    href={m.href}
                    role="menuitem"
                    tabIndex={-1}
                    className={s.travelItem}
                    aria-current={section?.href === m.href ? 'page' : undefined}
                    onClick={(e) => {
                      if (tab) {
                        e.preventDefault();
                        onSelectCategory?.(tab);
                      }
                      close(false);
                    }}
                  >
                    <span className={s.travelIcon}>
                      <Icon size={18} aria-hidden />
                    </span>
                    <span className={s.travelText}>
                      <strong>{m.label}</strong>
                      <small>{m.description}</small>
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
          <Link href="/planner" className={s.planBtn} data-cta="ai-planner" aria-label="Plan a trip with Fujin AI" aria-current={current === '/planner' ? 'page' : undefined}>
            <Sparkles size={15} aria-hidden /> Plan
          </Link>
        </div>
        <div className={s.headerEnd}>
          {children}
          {mounted && signedIn && (
            <Link href={myTripsHref} className={s.myTrips} aria-current={current === myTripsHref ? 'page' : undefined}>
              My trips
            </Link>
          )}
          {account ?? <AccountButton />}
          <button type="button" className={s.iconBtn} onClick={toggle} aria-label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'}>
            {theme === 'dark' ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}
          </button>
        </div>
      </div>
    </header>
  );
}
