'use client';
// Metasearch provider cards on flight results (Dec 21, 2026): one card
// per site, cheapest first, the way Kayak and Skyscanner list "where to
// book". Rules live in lib/providerCards.ts.
import { useEffect, useState } from 'react';
import { aviasalesUrl, commissionDisclosure, linkCarriesTracking, type AffiliateConfig } from '../lib/bookLinks';
import { CITY_IATA } from '../lib/duffel';
import { providerCards, type ProviderCardInput } from '../lib/providerCards';
import { affiliates } from './NoFaresBookLink';
import { flightDetailsLine, flightPartnerCards } from '../lib/partnerCatalog';

function money(n: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${currency} ${n.toLocaleString()}`;
  }
}

export default function ProviderCards({
  input,
  typed,
}: {
  input: Omit<ProviderCardInput, 'aviasales' | 'partners'> & {
    aviasalesFare?: { available: boolean; total: number | null; currency: string; checkedAt: string };
  };
  // What the traveller typed — the only values a partner link carries.
  typed: { from: string; to: string; depart: string | null; ret: string | null; adults: number };
}) {
  const [config, setConfig] = useState<AffiliateConfig | null>(null);
  useEffect(() => {
    let live = true;
    void affiliates().then((c) => live && setConfig(c));
    return () => {
      live = false;
    };
  }, []);
  const iata = (c: string) => (c ? ((CITY_IATA as Record<string, string | undefined>)[c] ?? (/^[A-Z]{3}$/.test(c) ? c : null)) : null);
  const av =
    config && linkCarriesTracking('aviasales', config)
      ? aviasalesUrl({ origin: iata(typed.from), destination: iata(typed.to), depart: typed.depart, ret: typed.ret, adults: typed.adults }, config)
      : null;
  const partnerCards = flightPartnerCards({ from: typed.from, to: typed.to, depart: typed.depart, ret: typed.ret, adults: typed.adults });
  const details = flightDetailsLine({ from: typed.from, to: typed.to, depart: typed.depart, ret: typed.ret, adults: typed.adults });
  const [copied, setCopied] = useState(false);
  const copy = () =>
    void navigator.clipboard?.writeText(details).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      },
      () => setCopied(false)
    );
  const cards = providerCards({
    ...input,
    aviasales: av
      ? {
          available: input.aviasalesFare?.available ?? false,
          total: input.aviasalesFare?.total ?? null,
          currency: input.aviasalesFare?.currency ?? 'USD',
          checkedAt: input.aviasalesFare?.checkedAt ?? '',
          link: av.url,
          deep: av.deep,
          disclosure: commissionDisclosure('aviasales', config ?? {}),
        }
      : undefined,
    // Expedia is not offered on flights: its CJ air commission is 0%.
    partners: partnerCards.map((c) => ({ id: c.id, name: c.name, link: c.href, label: c.label, prefilled: c.prefilled, enterThere: c.enterThere, disclosure: c.disclosure })),
  });
  // "Also search" strip (P2, Jan 2 2027, owner Prompt 2): the live
  // fares from Ignav and LetsFG are already the rows above, so their
  // summary cards are gone; what stays is every site the traveller can
  // search next, each with its own exact tracked link. A cached price
  // keeps its source and check time; a site with no price claims none.
  const links = cards.filter((c): c is typeof c & { action: { type: 'link'; href: string; label: string } } => c.action.type === 'link');
  if (links.length === 0) return null;
  return (
    <section className="provider-cards also-search" aria-label="Also search">
      <div className="car-providers-head">
        <h4>Also search</h4>
        {details && (
          <button type="button" className="ghost car-copy" onClick={copy}>
            {copied ? 'Copied' : 'Copy my flight details'}
          </button>
        )}
      </div>
      <ul className="also-search-list">
        {links.map((c) => (
          <li key={c.id} className="also-search-item" data-provider={c.id}>
            <a
              className="also-search-go"
              href={c.action.href}
              target="_blank"
              rel="noopener noreferrer sponsored"
              data-source={c.id}
              data-partner-click={c.id}
            >
              <strong className="provider-card-name">{c.name}</strong>
              <span className="also-search-meta">
                {c.price !== null ? (
                  <>
                    from {money(c.price, c.currency)}
                    {c.freshness ? ` · ${c.freshness}` : ''}
                  </>
                ) : (
                  c.enterThere ?? c.action.label
                )}
              </span>
            </a>
            <p className="provider-card-disclose">{c.disclosure}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
