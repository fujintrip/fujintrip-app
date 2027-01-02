'use client';
// Tracked partner cards (Dec 24, 2026): Stay22 Allez links prefilled from
// the traveller's own search, plus fixed click links (CJ, Awin, Bounce)
// that show the traveller's details to enter there. No prices: no live
// rate source is connected for these partners. Rules live in
// lib/partnerCatalog.ts. Same look as the car rental cards.
import { useState } from 'react';
import type { PartnerCard } from '../lib/partnerCatalog';

export default function PartnerCardList({
  title,
  label,
  cards,
  details,
  note,
  compact = false,
}: {
  title: string;
  label: string;
  cards: PartnerCard[];
  /** The traveller's own details, offered to copy for fixed links. */
  details?: string;
  note?: string;
  /** One short block of links (the empty state, P1 Jan 2 2027): no card per site. */
  compact?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  if (cards.length === 0) return null;
  const anyFixed = cards.some((c) => !c.prefilled);
  const copy = () => {
    if (!details) return;
    void navigator.clipboard?.writeText(details).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      },
      () => setCopied(false)
    );
  };
  if (compact) {
    const earners = cards.filter((c) => !/earns nothing/i.test(c.disclosure)).map((c) => c.name);
    return (
      <section className="partner-compact" aria-label={label}>
        <p className="partner-compact-title">{title}</p>
        <ul className="partner-compact-list">
          {cards.map((c) => (
            <li key={c.id} data-provider={c.id}>
              <a
                className="ghost"
                href={c.href}
                target="_blank"
                rel="noopener noreferrer sponsored"
                data-source={c.id}
                data-partner-click={c.id}
                data-prefilled={c.prefilled ? 'yes' : 'no'}
                title={c.disclosure}
                aria-label={c.prefilled ? `Search deals on ${c.name}` : `Search on ${c.name}, enter your trip there`}
              >
                {`${c.name} ↗`}
              </a>
            </li>
          ))}
        </ul>
        <p className="plan-muted partner-compact-note">
          {details ? `Enter there: ${details}. ` : ''}
          {`You book and pay on the partner’s site.${earners.length ? ` Fujin may earn a commission from ${earners.join(', ')}.` : ''}`}
        </p>
      </section>
    );
  }
  return (
    <section className="car-providers partner-cards" aria-label={label}>
      <div className="car-providers-head">
        <h4>{title}</h4>
        {details && anyFixed && (
          <button type="button" className="ghost car-copy" onClick={copy}>
            {copied ? 'Copied' : 'Copy my trip details'}
          </button>
        )}
      </div>
      <p className="plan-muted">
        {note ?? 'No prices shown here: each site shows its own live prices for your search.'}
      </p>
      <ul className="car-provider-list">
        {cards.map((c) => (
          <li key={c.id} className="car-provider" data-provider={c.id}>
            <div className="car-provider-main">
              <strong>{c.name}</strong>
              {/* Partner wiring (Jan 2 2027): a link that opens the site empty is labelled search-only. */}
              <span className="car-provider-tag" data-search-only={c.prefilled ? 'no' : 'yes'}>{c.prefilled ? 'Opens your search' : 'Search only'}</span>
              <span className="plan-muted">{c.what}</span>
              {c.enterThere && <span className="car-provider-enter">{c.enterThere}</span>}
            </div>
            <a
              className="primary car-provider-go"
              href={c.href}
              target="_blank"
              rel="noopener noreferrer sponsored"
              data-source={c.id}
              data-partner-click={c.id}
              aria-label={`Search deals on ${c.name}`}
            >
              Search deals
            </a>
            {/* Owner wording, Dec 26 2026: "Search deals", partner named small. */}
            {/* P1 (Jan 2 2027): a link that opens the site empty says so. */}
            <small className="car-provider-partner">{c.prefilled ? `on ${c.name} · you book and pay there` : `search on ${c.name} · enter your trip there`}</small>
            <p className="car-provider-disclose">{c.disclosure}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
