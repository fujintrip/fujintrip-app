// Fujin mascot art (owner, Dec 26 2026): six owner-supplied illustrations
// (generated with Gemini; the owner confirms the commercial terms before a
// production merge). Optimised copies live in /public/brand: AVIF + WebP,
// a 16:9 crop for wide screens and a 3:4 crop for phones, each under
// 200 KB. The mascot is the brand and the page heroes only: real hotels,
// activities and restaurants keep their real photos.
//
// The convertible scene's grille and badge (a carmaker's trade dress) are
// blurred on the master and every crop stops above them.

export type SceneId = 'flights' | 'trains' | 'cars' | 'paris' | 'egypt';

export const SCENES: Record<SceneId, { alt: string; position: string }> = {
  flights: { alt: 'Fujin, the green wind-god mascot, gazing out of an airplane window above the clouds', position: '50% 40%' },
  trains: { alt: 'Fujin, the wind-god mascot, riding a train past red desert mesas', position: '55% 45%' },
  cars: { alt: 'Fujin, the wind-god mascot, driving a red convertible along a Tuscan coast road', position: '50% 55%' },
  paris: { alt: 'Fujin, the wind-god mascot, walking a cobbled Paris street with the Eiffel Tower behind', position: '50% 35%' },
  egypt: { alt: 'Fujin, the wind-god mascot, taking a photo at the pyramids of Giza with the Sphinx nearby', position: '40% 45%' },
};

/** srcset strings for one scene, landscape (≥ 641 px) and portrait (phones). */
export function sceneSources(id: SceneId) {
  const b = `/brand/${id}`;
  const portraitWidths = id === 'cars' ? [432, 615] : [432, 615];
  return {
    landAvif: `${b}-l-480.avif 480w, ${b}-l-864.avif 864w`,
    landWebp: `${b}-l-480.webp 480w, ${b}-l-864.webp 864w`,
    portAvif: portraitWidths.map((w) => `${b}-p-${w}.avif ${w}w`).join(', '),
    portWebp: portraitWidths.map((w) => `${b}-p-${w}.webp ${w}w`).join(', '),
    fallback: `${b}-l-864.webp`,
  };
}

/** The friendly head (closed mouth) for the logo mark, favicon and assistant avatar. */
export const HEAD = { webp: '/brand/head-128.webp', webp2x: '/brand/head-256.webp', avif: '/brand/head-128.avif', avif2x: '/brand/head-256.avif', alt: 'Fujin' };
/** The wind-bag emblem for sign-in, the PDF and big brand moments. */
export const EMBLEM = { webp: '/brand/emblem-240.webp', webp2x: '/brand/emblem-480.webp', avif: '/brand/emblem-240.avif', avif2x: '/brand/emblem-480.avif', png: '/brand/emblem-256.png', jpg: '/brand/emblem-480.jpg', alt: 'The Fujin emblem: the wind god holding his bag of winds' };
