// The mascot in pages: a <picture> with AVIF and WebP, a 16:9 crop on wide
// screens and a 3:4 crop on phones. Width and height are always set, so
// nothing shifts while it loads; below the fold it loads lazily.
import { EMBLEM, HEAD, LOGO, SCENES, sceneSources, type SceneId } from '../../lib/brandArt';

export function BrandScene({ id, className, priority = false, sizes = '100vw', alt }: { id: SceneId; className?: string; priority?: boolean; sizes?: string; alt?: string }) {
  const src = sceneSources(id);
  return (
    <picture data-brand-scene={id}>
      <source media="(max-width: 640px)" type="image/avif" srcSet={src.portAvif} sizes={sizes} />
      <source media="(max-width: 640px)" type="image/webp" srcSet={src.portWebp} sizes={sizes} />
      <source type="image/avif" srcSet={src.landAvif} sizes={sizes} />
      <source type="image/webp" srcSet={src.landWebp} sizes={sizes} />
      <img className={className} src={src.fallback} alt={alt ?? SCENES[id].alt} width={864} height={486} loading={priority ? 'eager' : 'lazy'} decoding="async" {...(priority ? { fetchPriority: 'high' as const } : {})} style={{ objectPosition: SCENES[id].position }} />
    </picture>
  );
}

/** The friendly head, round: logo mark and assistant avatar. Decorative where a name is beside it. */
export function BrandHead({ size = 32, className, alt = '' }: { size?: number; className?: string; alt?: string }) {
  return (
    <picture>
      <source type="image/avif" srcSet={`${HEAD.avif} 1x, ${HEAD.avif2x} 2x`} />
      <img className={className} src={HEAD.webp} srcSet={`${HEAD.webp} 1x, ${HEAD.webp2x} 2x`} alt={alt} width={size} height={size} decoding="async" style={{ borderRadius: '50%', display: 'block' }} />
    </picture>
  );
}

/** The emblem: sign-in panel, empty states. */
export function BrandEmblem({ size = 120, className, lazy = true }: { size?: number; className?: string; lazy?: boolean }) {
  return (
    <picture>
      <source type="image/avif" srcSet={`${EMBLEM.avif} 1x, ${EMBLEM.avif2x} 2x`} />
      <img className={className} src={EMBLEM.webp} srcSet={`${EMBLEM.webp} 1x, ${EMBLEM.webp2x} 2x`} alt={EMBLEM.alt} width={size} height={size} loading={lazy ? 'lazy' : 'eager'} decoding="async" style={{ display: 'block' }} />
    </picture>
  );
}

/** The site logo with the FUJIN text: header, footer and sign-in. Sizes up to 48 use the small file, larger the 160/320 pair. */
export function BrandLogo({ size = 44, className, alt = LOGO.alt, lazy = false }: { size?: number; className?: string; alt?: string; lazy?: boolean }) {
  const big = size > 48;
  return (
    <picture>
      <source type="image/avif" srcSet={big ? `${LOGO.avifLg} 1x, ${LOGO.avifLg2x} 2x` : `${LOGO.avif} 1x, ${LOGO.avif2x} 2x`} />
      <img className={className} src={big ? LOGO.webpLg : LOGO.webp} srcSet={big ? `${LOGO.webpLg} 1x, ${LOGO.webpLg2x} 2x` : `${LOGO.webp} 1x, ${LOGO.webp2x} 2x`} alt={alt} width={size} height={size} loading={lazy ? 'lazy' : 'eager'} decoding="async" style={{ display: 'block' }} />
    </picture>
  );
}
