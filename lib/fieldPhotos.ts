// Page-top photos per travel field (owner, Dec 26 2026): every category
// page opens on a real photo of what it is about (an airliner for
// flights, a hotel room for stays, a road for cars, a train, city buses,
// a landmark, a dish, a destination, a cruise ship). The owner's mascot
// illustrations moved down to each page's guide section (lib/fieldGuides).
//
// Every photo is a Wikimedia Commons Featured Picture under a free
// licence, downloaded once and served from /public/images/field (or the
// home hero set in /public/images/hero for activities and packages): no
// hotlinking. Each entry records the author, the licence and the Commons
// file page; the credit shows on the photo, as the licences require.
import { HERO_IMAGES } from './heroImages';

export type FieldId = 'flights' | 'stays' | 'cars' | 'trains' | 'buses' | 'activities' | 'food' | 'packages' | 'cruises';

export type FieldPhoto = {
  base: string; // '/images/field/flights' → -900.avif, -1800.avif, -1800.jpg
  alt: string;
  position: string; // object-position for the crop
  author: string;
  license: string;
  licenseUrl: string | null;
  sourceUrl: string;
};

function fromHero(id: string, alt: string, position: string): FieldPhoto {
  const h = HERO_IMAGES.find((x) => x.id === id);
  if (!h) throw new Error(`hero photo ${id} missing`);
  return { base: `/images/hero/${id}`, alt, position, author: h.author, license: h.license, licenseUrl: h.licenseUrl, sourceUrl: h.sourceUrl };
}

export const FIELD_PHOTOS: Record<FieldId, FieldPhoto> = {
  flights: {
    base: '/images/field/flights',
    alt: 'A twin-engine passenger jet flying over the Italian coast',
    position: '50% 45%',
    author: 'Katsuhiko Tokunaga / SuperJet International',
    license: 'CC BY-SA 2.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0/',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Air-to-air_photo_of_a_Sukhoi_Superjet_100_(97004)_over_Italy.jpg',
  },
  stays: {
    base: '/images/field/stays',
    alt: 'A hotel suite with a white canopy bed and wooden floors',
    position: '50% 55%',
    author: 'Basile Morin',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Canopy_bed_of_Amantaka_Suite_in_Amantaka_luxury_Resort_%26_Hotel_in_Luang_Prabang_Laos.jpg',
  },
  cars: {
    base: '/images/field/cars',
    alt: 'A two-lane road winding through a green valley in the English Lake District',
    position: '50% 60%',
    author: 'David Iliff (Diliff)',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:A591_road,_Lake_District_-_June_2009_Edit_1.jpg',
  },
  trains: {
    base: '/images/field/trains',
    alt: 'A red Bernina Railway train crossing a snowy Alpine pass in Switzerland',
    position: '50% 55%',
    author: 'David Gubler (Kabelleger)',
    license: 'Public domain',
    licenseUrl: null,
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Berninabahn_zwischen_Lagalb_und_Ospizio_Bernina_im_Winter.jpg',
  },
  buses: {
    base: '/images/field/buses',
    alt: 'Red city buses at the Slussen bus terminal in Stockholm at sunset',
    position: '30% 75%',
    author: 'Arild Vågen',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Slussen_Stan_May_2015.jpg',
  },
  activities: fromHero('kyoto', 'Kiyomizu-dera temple above the autumn trees in Kyoto, Japan', '50% 45%'),
  food: {
    base: '/images/field/food',
    alt: 'A platter of koshary, the Egyptian rice, lentil and pasta dish, with its sauces and toppings',
    position: '50% 50%',
    author: 'Dina Said',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Egyptian_food_Koshary.jpg',
  },
  packages: fromHero('machu-picchu', 'Machu Picchu above the Urubamba valley in Peru', '50% 50%'),
  cruises: {
    base: '/images/field/cruises',
    alt: 'A white cruise ship sailing through the Stockholm archipelago',
    position: '50% 55%',
    author: 'Arild Vågen',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/',
    sourceUrl: 'https://commons.wikimedia.org/wiki/File:Birka_June_2013.jpg',
  },
};

export function fieldCredit(p: FieldPhoto): string {
  return `Photo: ${p.author} · ${p.license} · Wikimedia Commons`;
}

export function fieldSources(p: FieldPhoto) {
  return { avif900: `${p.base}-900.avif`, avif1800: `${p.base}-1800.avif`, jpg: `${p.base}-1800.jpg` };
}
