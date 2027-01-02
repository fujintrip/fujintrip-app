// P1 (Jan 2 2027): one name per category, everywhere. The review found
// "Taxis" in the tabs, "Taxis & transfers" on the page, "Transfer" in the
// planner, and buses under "Trains & buses" in the header while /buses
// had its own page. Every header, footer, tab, landing page and planner
// step now takes its words from here: "Buses" and "Taxis", one word
// each, with transfers named in the description.
export const CATEGORY_NAMES = {
  buses: {
    label: "Buses",
    short: "Buses",
    description: "Buses and coaches between cities",
    href: "/buses",
  },
  taxis: {
    label: "Taxis",
    short: "Taxis",
    description: "Airport transfers and taxis, booked ahead",
    href: "/taxis",
  },
  trains: {
    label: "Trains",
    short: "Trains",
    description: "Rail between cities",
    href: "/trains",
  },
} as const;
