// Book on the provider — Layla Phase 1 (Dec 1, 2026). The referral
// link on a live fare. LetsFG's booking URL is direct; Ignav's links
// are fetched on demand when the traveler taps — each lookup is a
// billable Ignav request, so never on render. When no link can be
// fetched the component says so plainly instead of showing a dead
// button.
//
// Disclosure is per source (Dec 9, 2026): Ignav booking URLs earn NO
// commission and the line says so; LetsFG commission is unverified,
// so no claim is made. The old blanket commission label overclaimed
// and is gone. onOpened fires when a book link is clicked so the
// sheet/column can confirm "Opened … in a new tab — your plan stays
// here" where the traveler is looking.
'use client';
import { useState } from 'react';
import type { IgnavBookingRequest } from '../../lib/fareOptions';
import { commissionDisclosure } from '../../lib/bookLinks';

type IgnavLink = { providerName: string; url: string; price?: number; currency?: string };

export default function BookOnProvider({ provider, url, ignavRequest, onOpened }: {
  provider: 'ignav' | 'letsfg';
  url?: string;
  ignavRequest?: IgnavBookingRequest | null;
  onOpened?: (providerName: string) => void;
}) {
  const [links, setLinks] = useState<IgnavLink[] | null>(null);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState('');
  const providerName = provider === 'ignav' ? 'Ignav' : 'LetsFG';

  if (provider === 'letsfg' && !url) return null;
  if (provider === 'ignav' && !ignavRequest) return null;

  const fetchLinks = async () => {
    setFetching(true);
    setError('');
    try {
      const res = await fetch('/api/ignav-fares', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'booking-links', ...ignavRequest }),
      });
      const json = (await res.json().catch(() => ({}))) as { available?: boolean; links?: unknown };
      const found = Array.isArray(json.links)
        ? (json.links as { providerName?: unknown; url?: unknown; price?: unknown; currency?: unknown }[])
            .filter((l) => typeof l.providerName === 'string' && l.providerName && typeof l.url === 'string' && l.url.startsWith('https://'))
            .map((l) => ({
              providerName: l.providerName as string,
              url: l.url as string,
              ...(typeof l.price === 'number' ? { price: l.price } : {}),
              ...(typeof l.currency === 'string' ? { currency: l.currency } : {}),
            }))
        : [];
      setLinks(found);
      if (!json.available || found.length === 0) {
        setError('Ignav didn’t return booking links for this fare — the fare above is still the live price; try again in a moment.');
      }
    } catch {
      setLinks(null);
      setError('Couldn’t reach Ignav for booking links — try again in a moment.');
    } finally {
      setFetching(false);
    }
  };

  return (
    <div>
      {provider === 'letsfg' ? (
        <p className="f2-fare-book">
          <a href={url} target="_blank" rel="noreferrer" onClick={() => onOpened?.('LetsFG')}>
            Book on LetsFG ↗
          </a>
        </p>
      ) : links ? (
        links.length > 0 ? (
          <ul className="f2-book-links">
            {links.map((link) => (
              <li key={link.url}>
                <a href={link.url} target="_blank" rel="noreferrer" onClick={() => onOpened?.(link.providerName)}>
                  Book on {link.providerName} ↗{typeof link.price === 'number' ? ` · ${link.price.toLocaleString()} ${link.currency ?? ''}`.trimEnd() : ''}
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="f2-book-note">
            {error}{' '}
            <button type="button" className="ghost f2-book-provider-btn" onClick={fetchLinks} disabled={fetching}>
              Try again
            </button>
          </p>
        )
      ) : (
        <p className="f2-fare-book">
          <button type="button" className="ghost f2-book-provider-btn" onClick={fetchLinks} disabled={fetching}>
            {fetching ? 'Finding booking options…' : `Book on ${providerName}`}
          </button>
        </p>
      )}
      {provider === 'ignav' && links === null && error ? <p className="f2-book-note">{error}</p> : null}
      <p className="f2-fare-commission">{commissionDisclosure(provider)}</p>
    </div>
  );
}
