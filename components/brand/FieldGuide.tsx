// The guide band at the bottom of a category page (lib/fieldGuides): the
// owner's mascot illustration (or the emblem), a short guide, tips, how
// Fujin helps, and FAQs, with FAQPage structured data from the same text.
import { Check } from 'lucide-react';
import { FIELD_GUIDES } from '../../lib/fieldGuides';
import type { FieldId } from '../../lib/fieldPhotos';
import { BrandEmblem, BrandScene } from './BrandArt';
import s from './FieldGuide.module.css';

export function faqJsonLd(id: FieldId): string {
  const g = FIELD_GUIDES[id];
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: g.faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
  }).replace(/</g, '\\u003c');
}

export default function FieldGuide({ id }: { id: FieldId }) {
  const g = FIELD_GUIDES[id];
  return (
    <section className={s.band} aria-labelledby={`guide-${id}-h`} data-testid="field-guide" data-field={id}>
      <div className={s.inner}>
        <div className={s.art}>
          {g.scene ? <BrandScene id={g.scene} className={s.scene} sizes="(max-width: 900px) 100vw, 480px" /> : <BrandEmblem size={200} className={s.emblem} />}
        </div>
        <div className={s.text}>
          <p className={s.kicker}>Fujin guide</p>
          <h2 id={`guide-${id}-h`}>{g.heading}</h2>
          {g.intro.map((p) => (
            <p key={p.slice(0, 24)}>{p}</p>
          ))}
          <div className={s.cols}>
            <div>
              <h3>Tips</h3>
              <ul className={s.list}>
                {g.tips.map((t) => (
                  <li key={t.slice(0, 24)}>
                    <Check size={16} strokeWidth={1.75} aria-hidden /> {t}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3>How Fujin helps</h3>
              <ul className={s.list}>
                {g.helps.map((t) => (
                  <li key={t.slice(0, 24)}>
                    <Check size={16} strokeWidth={1.75} aria-hidden /> {t}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <h3>Questions travellers ask</h3>
          <div className={s.faqs}>
            {g.faqs.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: faqJsonLd(id) }} />
    </section>
  );
}
