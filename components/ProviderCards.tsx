'use client';
// Metasearch provider cards on flight results (Dec 21, 2026): one card
// per site, cheapest first, the way Kayak and Skyscanner list "where to
// book". Rules live in lib/providerCards.ts.
import { useEffect, useState } from 'react';
import { aviasalesUrl, commissionDisclosure, expediaHomeUrl, linkCarriesTracking, type AffiliateConfig } from '../lib/bookLinks';
import { CITY_IATA } from '../lib/duffel';
import { providerCards, type ProviderCardInput } from '../lib/providerCards';
import { affiliates } from './NoFaresBookLink';
import { FIXED_PARTNERS, partnerDisclosure } from '../lib/partnerCatalog';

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
  onSeeFares,
}: {
  input: Omit<ProviderCardInput, 'aviasales' | 'expedia' | 'alternativeAirlines'> & {
    aviasalesFare?: { available: boolean; total: number | null; currency: string; checkedAt: string };
  };
  // What the traveller typed — the only values a partner link carries.
  typed: { from: string; to: string; depart: string | null; ret: string | null; adults: number };
  onSeeFares: () => void;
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
    expedia:
      config && linkCarriesTracking('expedia', config)
        ? { link: expediaHomeUrl(config), disclosure: commissionDisclosure('expedia', config) }
        : undefined,
    alternativeAirlines: { link: FIXED_PARTNERS.alternativeairlines.url, disclosure: partnerDisclosure('Alternative Airlines') },
  });
  if (cards.length < 2) return null;
  return (
    <section className="provider-cards" aria-label="Compare sites">
      <h4>Compare sites</h4>
      <ul>
        {cards.map((c) => (
          <li key={c.id} className={`provider-card${c.cheapest ? ' is-cheapest' : ''}`} data-provider={c.id}>
            <div className="provider-card-main">
              <strong className="provider-card-name">{c.name}</strong>
              {c.cheapest && <span className="provider-card-badge">Cheapest here</span>}
              <span className="provider-card-fresh">{c.freshness}</span>
            </div>
            <div className="provider-card-price">
              {c.price !== null ? (
                <>
                  <span className="provider-card-from">from</span> {money(c.price, c.currency)}
                </>
              ) : (
                <span className="provider-card-none">—</span>
              )}
            </div>
            {c.action.type === 'link' ? (
              <a
                className="provider-card-go"
                href={c.action.href}
                target="_blank"
                rel="noopener noreferrer sponsored"
                data-source={c.id}
                data-partner-click={c.id}
              >
                {c.action.label}
              </a>
            ) : (
              <button type="button" className="provider-card-go" onClick={onSeeFares}>
                {c.action.label}
              </button>
            )}
            <p className="provider-card-disclose">{c.disclosure}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
