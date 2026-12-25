// Home hero photos (owner request, Dec 25 2026): a curated set of
// destination photos, one picked at random on every home page load and
// never the same one twice in a row in a tab.
//
// Every photo is a Wikimedia Commons Featured Picture under a free
// licence (CC BY / CC BY-SA / public domain), downloaded once and
// served from /public/images/hero — no hotlinking. Each entry records
// the author, the licence and the Commons file page; the credit line
// on the hero shows them, as the licences require.
//
// Files per photo: /images/hero/<id>-900.avif (phone),
// <id>-1800.avif (desktop), <id>-1800.jpg (fallback for browsers
// without AVIF).

export type HeroImage = {
  id: string;
  place: string; // caption, e.g. "Kyoto, Japan"
  region: 'Europe' | 'Asia' | 'Middle East & North Africa' | 'Americas' | 'Oceania' | 'Islands & beaches';
  kind: 'city' | 'mountains' | 'beach' | 'heritage' | 'coast' | 'nature';
  author: string;
  license: string; // as Commons names it, e.g. "CC BY-SA 4.0"
  licenseUrl: string | null; // null for public domain
  sourceUrl: string; // the Commons file page
};

export const HERO_IMAGES: HeroImage[] = [
  {
    id: "kyoto",
    place: "Kiyomizu-dera, Kyoto, Japan",
    region: "Asia",
    kind: "heritage",
    author: "Martin Falbisoner",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Kiyomizu-dera,_Kyoto,_November_2016_-02.jpg",
  },
  {
    id: "cinque-terre",
    place: "Cinque Terre, Italy",
    region: "Europe",
    kind: "coast",
    author: "Bruno Rijsman",
    license: "CC BY-SA 2.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/2.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Cinque_Terre_(Italy,_October_2020)_-_24_(50543603956).jpg",
  },
  {
    id: "venice",
    place: "Grand Canal, Venice, Italy",
    region: "Europe",
    kind: "city",
    author: "Didier Descouens",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:View_of_the_Grand_Canal_from_Rialto_to_Ca%27Foscari.jpg",
  },
  {
    id: "hallstatt",
    place: "Hallstatt, Austria",
    region: "Europe",
    kind: "mountains",
    author: "C. Stadler/Bwag",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Hallstatt_-_Zentrum_.JPG",
  },
  {
    id: "dolomites",
    place: "Tre Cime di Lavaredo, Dolomites, Italy",
    region: "Europe",
    kind: "mountains",
    author: "Tiia Monto",
    license: "CC BY-SA 3.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:2019_Tre_Cime.jpg",
  },
  {
    id: "lisbon",
    place: "Lisbon, Portugal",
    region: "Europe",
    kind: "city",
    author: "Deensel",
    license: "CC BY 2.0",
    licenseUrl: "https://creativecommons.org/licenses/by/2.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Lisbon_(36831596786)_(cropped).jpg",
  },
  {
    id: "new-york",
    place: "Lower Manhattan, New York, USA",
    region: "Americas",
    kind: "city",
    author: "Daniele Pieroni",
    license: "CC BY-SA 2.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/2.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Luchtfoto_van_Lower_Manhattan.jpg",
  },
  {
    id: "rio-de-janeiro",
    place: "Rio de Janeiro, Brazil",
    region: "Americas",
    kind: "city",
    author: "Rafael Rabello de Barros",
    license: "CC BY-SA 3.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Cidade_Maravilhosa.jpg",
  },
  {
    id: "machu-picchu",
    place: "Machu Picchu, Peru",
    region: "Americas",
    kind: "heritage",
    author: "Draceane",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Machu_Picchu,_2023_(012).jpg",
  },
  {
    id: "banff-moraine-lake",
    place: "Moraine Lake, Banff, Canada",
    region: "Americas",
    kind: "mountains",
    author: "Gorgo",
    license: "Public domain",
    licenseUrl: null,
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Moraine_Lake_17092005.jpg",
  },
  {
    id: "petra",
    place: "Ad Deir, Petra, Jordan",
    region: "Middle East & North Africa",
    kind: "heritage",
    author: "Azurfrog",
    license: "CC BY-SA 3.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Al_Deir_Petra.JPG",
  },
  {
    id: "marrakesh",
    place: "Jemaa el-Fnaa, Marrakesh, Morocco",
    region: "Middle East & North Africa",
    kind: "city",
    author: "Boris Macek",
    license: "CC BY-SA 3.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Djemaa_el_Fna.jpg",
  },
  {
    id: "wadi-rum",
    place: "Wadi Rum, Jordan",
    region: "Middle East & North Africa",
    kind: "nature",
    author: "Daniel Case",
    license: "CC BY-SA 3.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Mountain_in_Wadi_Rum,_Jordan.jpg",
  },
  {
    id: "dubai",
    place: "Dubai skyline, United Arab Emirates",
    region: "Middle East & North Africa",
    kind: "city",
    author: "Imran Shahabuddin",
    license: "CC BY 2.0",
    licenseUrl: "https://creativecommons.org/licenses/by/2.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Burj_Khalifa_(worlds_tallest_building)_and_the_Dubai_skyline_(25781049892).jpg",
  },
  {
    id: "goreme",
    place: "Göreme, Cappadocia, Türkiye",
    region: "Middle East & North Africa",
    kind: "nature",
    author: "MusikAnimal",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:G%C3%B6reme_town_and_valley_2015.JPG",
  },
  {
    id: "ha-long-bay",
    place: "Hạ Long Bay, Vietnam",
    region: "Asia",
    kind: "coast",
    author: "Taewangkorea",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Ha_Long_Bay_in_2019.jpg",
  },
  {
    id: "angkor-wat",
    place: "Angkor Wat, Cambodia",
    region: "Asia",
    kind: "heritage",
    author: "Bjørn Christian Tørrissen",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Angkor_Wat.jpg",
  },
  {
    id: "bali-uluwatu",
    place: "Uluwatu, Bali, Indonesia",
    region: "Islands & beaches",
    kind: "coast",
    author: "Paskuu",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Pura_Luhur_Uluwatu_2017-08-17_(34).jpg",
  },
  {
    id: "maldives",
    place: "Thudufushi, Maldives",
    region: "Islands & beaches",
    kind: "beach",
    author: "Martin Falbisoner",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Diamonds_Thudufushi_Beach_and_Water_Villas,_May_2017_-04.jpg",
  },
  {
    id: "sydney",
    place: "Sydney Opera House, Australia",
    region: "Oceania",
    kind: "city",
    author: "Matthew Field",
    license: "CC BY-SA 3.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Sydney_opera_house_side_view.jpg",
  },
];

export const DEFAULT_HERO_ID = HERO_IMAGES[0]?.id ?? '';
export const HERO_LAST_KEY = 'fujintrip-hero-last';

export function heroById(id: string | null | undefined): HeroImage | undefined {
  return HERO_IMAGES.find((h) => h.id === id);
}

// Uniform random pick that is never `lastId` (when there is more than
// one photo). `rand` is in [0, 1).
export function pickHero(lastId: string | null | undefined, rand: number, list: HeroImage[] = HERO_IMAGES): HeroImage {
  const pool = list.length > 1 ? list.filter((h) => h.id !== lastId) : list;
  const r = Number.isFinite(rand) ? Math.min(Math.max(rand, 0), 0.999999) : 0;
  return pool[Math.floor(r * pool.length)] ?? list[0];
}

export function heroSources(h: Pick<HeroImage, 'id'>): { srcSet: string; jpg: string; avif900: string; avif1800: string } {
  const base = `/images/hero/${h.id}`;
  return {
    avif900: `${base}-900.avif`,
    avif1800: `${base}-1800.avif`,
    srcSet: `${base}-900.avif 900w, ${base}-1800.avif 1800w`,
    jpg: `${base}-1800.jpg`,
  };
}

export function heroCredit(h: HeroImage): string {
  return `Photo: ${h.author} · ${h.license} · Wikimedia Commons`;
}

// What the pre-paint script needs per photo (no more).
export function heroClientList(list: HeroImage[] = HERO_IMAGES) {
  return list.map((h) => ({ id: h.id, place: h.place, credit: heroCredit(h), url: h.sourceUrl, ...heroSources(h) }));
}

// The pre-paint script: if the server's pick equals the last photo this
// tab showed, swap to another (same uniform rule as pickHero); then
// record the shown photo. If the photo fails to load, fall back to the
// default photo once. Exposed as window.__fujinHero so the layout
// effect can re-run it after an in-app navigation; it is idempotent per
// <img> (data-hero-done).
export function heroNoRepeatScript(list: ReturnType<typeof heroClientList>, key = HERO_LAST_KEY): string {
  const data = JSON.stringify(list).replace(/</g, '\\u003c');
  return `(function(){var L=${data},K=${JSON.stringify(key)};function apply(h){var i=document.getElementById('hero-photo'),s=document.getElementById('hero-photo-avif'),c=document.getElementById('hero-caption'),r=document.getElementById('hero-credit-link');if(!i)return;if(s)s.setAttribute('srcset',h.srcSet);i.setAttribute('src',h.jpg);i.setAttribute('data-hero-id',h.id);if(c)c.textContent=h.place;if(r){r.textContent=h.credit;r.setAttribute('href',h.url);}}function run(){var i=document.getElementById('hero-photo');if(!i||i.getAttribute('data-hero-done'))return;i.setAttribute('data-hero-done','1');var cur=i.getAttribute('data-hero-id'),last=null;try{last=sessionStorage.getItem(K);}catch(e){}if(L.length>1&&cur===last){var p=L.filter(function(h){return h.id!==last;});apply(p[Math.floor(Math.random()*p.length)]);cur=i.getAttribute('data-hero-id');}try{sessionStorage.setItem(K,cur);}catch(e){}i.addEventListener('error',function f(){i.removeEventListener('error',f);if(L[0]&&i.getAttribute('data-hero-id')!==L[0].id)apply(L[0]);});}window.__fujinHero=run;run();})();`;
}
