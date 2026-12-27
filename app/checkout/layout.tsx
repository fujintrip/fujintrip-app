import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { CHECKOUT_TITLE } from '../../lib/pageTitles';

// The checkout page is a client component, so its title lives here
// (review #21, Dec 27 2026). Checkout pages carry a traveler's trip,
// so search engines are asked not to index them.
export const metadata: Metadata = { title: CHECKOUT_TITLE, robots: { index: false, follow: false } };

export default function CheckoutLayout({ children }: { children: ReactNode }) {
  return children;
}
