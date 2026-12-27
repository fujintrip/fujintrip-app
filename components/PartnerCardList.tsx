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
}: {
  title: string;
  label: string;
  cards: PartnerCard[];
  /** The traveller's own details, offered to copy for fixed links. */
  details?: string;
  note?: string;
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
              {c.prefilled && <span className="car-provider-tag">Opens your search</span>}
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
            <small className="car-provider-partner">{`on ${c.name} · you book and pay there`}</small>
            <p className="car-provider-disclose">{c.disclosure}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
