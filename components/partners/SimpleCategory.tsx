// A plain category page (Trains, Food, Packages; Dec 20, 2026): the same
// header and menu as the trip library, a search box that opens the
// planner with the question filled in (nothing is sent, no AI spent until
// the traveler taps send), then the partner cards the page has.
import SiteFooter from '../site/SiteFooter';
import type { ReactNode } from 'react';
import LibraryHeader from '../library/LibraryHeader';
import s from '../library/Library.module.css';
import { FieldPhoto } from '../brand/FieldPhoto';
import FieldGuide from '../brand/FieldGuide';
import type { FieldId } from '../../lib/fieldPhotos';

export default function SimpleCategory({ title, intro, placeholder, example, active, children, field, form }: { title: string; intro: string; placeholder: string; example: string; active?: string; children?: ReactNode; field?: FieldId; /** A page's own search form in place of the free-text box (Trains, P1 Jan 2 2027). */ form?: ReactNode }) {
  return (
    <div className={s.page}>
      <LibraryHeader active={active} />
      <div className={s.wrap}>
        {field ? (
          <div className={s.fieldHero} data-testid="category-photo">
            <FieldPhoto id={field} className={s.fieldImg} creditClassName="field-credit" />
            <div className={s.fieldShade} aria-hidden="true" />
            <h1 className={s.fieldTitle}>{title}</h1>
          </div>
        ) : (
          <h1 style={{ font: '800 32px/1.15 var(--font-display), system-ui', margin: '0 0 8px' }}>{title}</h1>
        )}
        <p className={s.muted} style={{ maxWidth: 680, margin: '0 0 18px' }}>
          {intro}
        </p>
        {form ?? (
          <>
        <form action="/planner" method="get" className={s.searchRow} role="search" aria-label={`${title}: ask Fujin AI`}>
          <input name="q" type="search" required maxLength={300} placeholder={placeholder} aria-label={placeholder} defaultValue="" />
          <button type="submit" className={s.cta}>
            Plan it
          </button>
        </form>
        <p className={s.muted} style={{ fontSize: 13, margin: '8px 0 0' }}>{`For example: “${example}”. Fujin opens with this filled in; nothing is sent until you tap send.`}</p>
          </>
        )}
        {children}
      </div>
      {field && <FieldGuide id={field} />}
      <SiteFooter />
    </div>
  );
}
