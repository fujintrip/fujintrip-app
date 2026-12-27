import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { destinationPageTitle } from '../../../lib/pageTitles';

// The destination page is a client component, so its title lives
// here (review #21, Dec 27 2026): "Fujin — Portugal trip plan".
export function generateMetadata({ params }: { params: { name: string } }): Metadata {
  return { title: destinationPageTitle(params.name) };
}

export default function DestinationLayout({ children }: { children: ReactNode }) {
  return children;
}
