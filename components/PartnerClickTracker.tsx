'use client';
// Partner click events for GTM (Dec 21, 2026): every outbound partner
// link (rel="sponsored") pushes { event: 'partner_click', partner,
// partner_host, page_path } to the dataLayer. No personal data: no
// query strings, no names, no trip details — the partner and the page
// path only. Mounted only when GTM is on (components/Gtm.tsx).
import { useEffect } from 'react';

declare global {
  interface Window {
    dataLayer?: Record<string, unknown>[];
  }
}

export function partnerClickEvent(a: { href: string; dataset?: { source?: string; partnerClick?: string } }, pagePath: string) {
  let host = '';
  try {
    host = new URL(a.href).hostname;
  } catch {
    host = '';
  }
  return {
    event: 'partner_click',
    partner: a.dataset?.partnerClick || a.dataset?.source || host,
    partner_host: host,
    page_path: pagePath.split('?')[0],
  };
}

export default function PartnerClickTracker() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[rel~="sponsored"]') as HTMLAnchorElement | null;
      if (!a) return;
      (window.dataLayer = window.dataLayer || []).push(partnerClickEvent(a, location.pathname));
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);
  return null;
}
