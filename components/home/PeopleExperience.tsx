// Home section 11 (owner spec, Dec 26 2026): "People's experience". Only
// reviews travellers wrote and chose to publish on plans they took, not
// hidden by moderation, with something to say. Authors are shown as "A Fujin
// traveler" (lib/tripLibrary shownAuthor). None: the section is absent.
import Link from 'next/link';
import { Star } from 'lucide-react';
import s from './HomeSections.module.css';

export type HomeReview = { id: string; overall: number; highlight: string; author: string; planTitle: string; planPath: string; date: string };

export default function PeopleExperience({ reviews }: { reviews: HomeReview[] }) {
  if (!reviews.length) return null;
  return (
    <section className={s.section} aria-labelledby="people-h" data-testid="home-people">
      <div className={s.head}>
        <h2 id="people-h">People’s experience</h2>
      </div>
      <p className={s.privacy}>Written by travellers after they took a plan from the Fujin library, published by them.</p>
      <div className={s.grid}>
        {reviews.map((r) => (
          <figure key={r.id} className={s.quote} data-testid="home-review">
            <p className={s.rating} aria-label={`${r.overall} out of 5`}>
              {Array.from({ length: 5 }, (_, i) => (
                <Star key={i} size={14} strokeWidth={1.75} aria-hidden fill={i < r.overall ? 'currentColor' : 'none'} />
              ))}
            </p>
            <blockquote>{r.highlight}</blockquote>
            <figcaption>
              {`${r.author} · ${r.date} · `}
              <Link href={r.planPath}>{r.planTitle}</Link>
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
