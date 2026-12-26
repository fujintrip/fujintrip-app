// A plain category page (Trains, Food, Packages; Dec 20, 2026): the same
// header and menu as the trip library, a search box that opens the
// planner with the question filled in (nothing is sent, no AI spent until
// the traveler taps send), then the partner cards the page has.
import SiteFooter from '../site/SiteFooter';
import type { ReactNode } from 'react';
import LibraryHeader from '../library/LibraryHeader';
import s from '../library/Library.module.css';
import { BrandScene } from '../brand/BrandArt';
import type { SceneId } from '../../lib/brandArt';

export default function SimpleCategory({ title, intro, placeholder, example, active, children, scene }: { title: string; intro: string; placeholder: string; example: string; active?: string; children?: ReactNode; scene?: SceneId }) {
  return (
    <div className={s.page}>
      <LibraryHeader active={active} />
      <div className={s.wrap}>
        {scene && (
          <div className={s.sceneBox} data-testid="category-scene">
            <BrandScene id={scene} priority sizes="(max-width: 1200px) 100vw, 1152px" className={s.sceneImg} />
          </div>
        )}
        <h1 style={{ font: '800 32px/1.15 var(--font-display), system-ui', margin: '0 0 8px' }}>{title}</h1>
        <p className={s.muted} style={{ maxWidth: 680, margin: '0 0 18px' }}>
          {intro}
        </p>
        <form action="/planner" method="get" className={s.searchRow} role="search" aria-label={`${title}: ask Fujin AI`}>
          <input name="q" type="search" required maxLength={300} placeholder={placeholder} aria-label={placeholder} defaultValue="" />
          <button type="submit" className={s.cta}>
            Plan it
          </button>
        </form>
        <p className={s.muted} style={{ fontSize: 13, margin: '8px 0 0' }}>{`For example: “${example}”. Fujin opens with this filled in; nothing is sent until you tap send.`}</p>
        {children}
      </div>
      <SiteFooter />
    </div>
  );
}
