'use client';

// The home hero photo (owner request, Dec 25 2026): a different
// destination on every home page load, never the same one twice in a
// row. The server picks one at random per request (the page is
// force-dynamic) and preloads it; the inline script below runs before
// first paint and, if that pick equals the last one this tab saw
// (sessionStorage), swaps it for another — so there is no swap after
// paint, no flash and no layout shift (the photo fills the hero box
// absolutely). On an in-app navigation back to "/" the same check runs
// in a layout effect, also before paint. Photos are served from
// /public/images/hero (AVIF, phone and desktop sizes, JPEG fallback).
// If a photo fails to load, the default photo is used, and the hero
// keeps its light background either way.

import { useLayoutEffect } from 'react';
import { heroClientList, heroCredit, heroNoRepeatScript, heroSources, type HeroImage } from '../../lib/heroImages';
import s from './Home.module.css';

export default function HeroPhoto({ image }: { image: HeroImage }) {
  const src = heroSources(image);
  useLayoutEffect(() => {
    const w = window as unknown as { __fujinHero?: () => void };
    w.__fujinHero?.();
  }, []);
  return (
    <>
      <link rel="preload" as="image" type="image/avif" imageSrcSet={src.srcSet} imageSizes="100vw" fetchPriority="high" />
      <picture className={s.heroPicture} aria-hidden="true">
        <source id="hero-photo-avif" type="image/avif" srcSet={src.srcSet} sizes="100vw" suppressHydrationWarning />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          id="hero-photo"
          className={s.heroPhoto}
          src={src.jpg}
          alt=""
          width={1800}
          height={1000}
          fetchPriority="high"
          decoding="async"
          data-hero-id={image.id}
          suppressHydrationWarning
        />
      </picture>
      <p className={s.heroCaption} id="hero-caption" suppressHydrationWarning>
        {image.place}
      </p>
      <small className={s.heroCredit} id="hero-credit" suppressHydrationWarning>
        <a href={image.sourceUrl} target="_blank" rel="noopener noreferrer" id="hero-credit-link" suppressHydrationWarning>
          {heroCredit(image)}
        </a>
      </small>
      <script
        // Runs while the page is parsed, before first paint.
        dangerouslySetInnerHTML={{ __html: heroNoRepeatScript(heroClientList()) }}
      />
    </>
  );
}
