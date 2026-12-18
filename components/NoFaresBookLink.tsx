'use client';
// No live fares → never a dead end (Dec 18, 2026): a tracked Aviasales
// link (Travelpayouts marker) so the traveler can still book, with an
// honest disclosure. Google Flights is never the booking path. With no
// marker configured, nothing is shown rather than an untracked link.
import { useEffect, useState } from 'react';
import { aviasalesUrl, commissionDisclosure, linkCarriesTracking, type AffiliateConfig } from '../lib/bookLinks';
import { CITY_IATA } from '../lib/duffel';

let cfg: Promise<AffiliateConfig> | null = null;
function affiliates(): Promise<AffiliateConfig> {
  cfg ??= fetch('/api/sources-config', { signal: AbortSignal.timeout(8000) })
    .then((r) => (r.ok ? r.json() : {}))
    .then((j: { affiliates?: AffiliateConfig }) => j.affiliates ?? {})
    .catch(() => ({}));
  return cfg;
}

export function NoFaresBookLink({ from, to, depart, ret, adults }: { from: string; to: string; depart: string | null; ret: string | null; adults: number }) {
  const [config, setConfig] = useState<AffiliateConfig | null>(null);
  useEffect(() => {
    let live = true;
    void affiliates().then((c) => live && setConfig(c));
    return () => {
      live = false;
    };
  }, []);
  if (!config || !linkCarriesTracking('aviasales', config)) return null;
  const iata = (c: string) => (CITY_IATA as Record<string, string | undefined>)[c] ?? (/^[A-Z]{3}$/.test(c) ? c : null);
  const link = aviasalesUrl({ origin: iata(from), destination: iata(to), depart, ret, adults }, config);
  return (
    <div className="no-fares-book">
      <p>
        <a className="primary" href={link.url} target="_blank" rel="noopener noreferrer sponsored" data-source="aviasales">
          Search this route on Aviasales ↗
        </a>
      </p>
      {!link.deep && <p className="plan-muted">Enter {from} → {to} and your dates there.</p>}
      <p className="plan-muted">{commissionDisclosure('aviasales', config)}</p>
    </div>
  );
}
