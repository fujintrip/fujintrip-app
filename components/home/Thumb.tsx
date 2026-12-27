'use client';
// A card photo that falls back to a plain label if it fails to load:
// never a broken-image icon.
import { useState } from 'react';
import s from './HomeSections.module.css';

export default function Thumb({ src, label }: { src?: string | null; label: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <span className={s.thumbText}>{label}</span>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
}
