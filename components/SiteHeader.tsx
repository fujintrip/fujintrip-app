// The site header for the search, account, checkout, destination and
// category landing pages. Since Dec 21, 2026 it is the one site header
// (components/site/SiteTop): logo, every booking category, My trips, Sign
// in / Sign up, the theme toggle and the AI Planner button. On /search a
// category selects the hero search tab in place instead of navigating.
'use client';
import SiteTop from './site/SiteTop';
import type { HomeTabId } from '../lib/homeTabs';

export default function SiteHeader({
  theme,
  onThemeToggle,
  onSelectCategory,
  myTripsHref = '/trips?tab=mine',
  active,
}: {
  theme: 'light' | 'dark';
  onThemeToggle: () => void;
  onSelectCategory?: (id: HomeTabId) => void;
  myTripsHref?: string;
  active?: string;
}) {
  return <SiteTop theme={theme} onThemeToggle={onThemeToggle} onSelectCategory={onSelectCategory} myTripsHref={myTripsHref} active={active} />;
}
