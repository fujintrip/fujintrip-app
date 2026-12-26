// A page-top photo for one travel field (lib/fieldPhotos): AVIF at two
// widths, a JPEG fallback, the licence credit linked to its Commons page.
import { FIELD_PHOTOS, fieldCredit, fieldSources, type FieldId } from '../../lib/fieldPhotos';

export function FieldPhoto({ id, className, creditClassName, priority = true }: { id: FieldId; className?: string; creditClassName?: string; priority?: boolean }) {
  const p = FIELD_PHOTOS[id];
  const src = fieldSources(p);
  return (
    <>
      <picture data-field-photo={id}>
        <source type="image/avif" media="(max-width: 640px)" srcSet={src.avif900} />
        <source type="image/avif" srcSet={`${src.avif900} 900w, ${src.avif1800} 1800w`} sizes="100vw" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className={className}
          src={src.jpg}
          alt={p.alt}
          width={1800}
          height={1013}
          style={{ objectPosition: p.position }}
          loading={priority ? 'eager' : 'lazy'}
          {...(priority ? { fetchPriority: 'high' as const } : {})}
          decoding="async"
        />
      </picture>
      <a className={creditClassName ?? 'field-credit'} href={p.sourceUrl} target="_blank" rel="noopener noreferrer" data-testid="field-credit">
        {fieldCredit(p)}
      </a>
    </>
  );
}
