// P0 (Jan 2 2027): Park Güell and Lisbon's Tram 28 were shown as "free to
// enter". Both charge (Park Güell's monumental zone needs a timed ticket;
// Tram 28 needs a fare or a transport pass). The free-sight rule matched
// the word "park", and the model sometimes sets a ticketed sight at $0.
// These well-known sights always charge for entry or the ride, so they are
// never "Free" and never "Free to visit": a $0 for one becomes "no price".
// Client-safe: no server imports.

const KNOWN_PAID = new RegExp(
  [
    'park\\s+g[uü]ell', 'tram(way)?\\s*(n[oº.]?\\s*)?28', 'el[eé]ctrico\\s*28',
    'sagrada\\s+fam[ií]lia', 'casa\\s+batll[oó]', 'casa\\s+mil[aà]', 'la\\s+pedrera',
    'alhambra', 'generalife', 'real\\s+alc[aá]zar', 'alc[aá]zar\\s+of\\s+seville',
    'colosseum', 'colosseo', 'roman\\s+forum', 'palatine', 'vatican\\s+museums?', 'sistine\\s+chapel', 'borghese\\s+gallery', 'boboli\\s+gardens?', 'uffizi',
    'acropolis', 'parthenon',
    'louvre', 'mus[eé]e\\s+d.orsay', 'versailles', 'eiffel\\s+tower', 'sainte.chapelle',
    'tower\\s+of\\s+london', 'westminster\\s+abbey', 'kew\\s+gardens', 'london\\s+eye', 'st\\.?\\s+paul.s\\s+cathedral',
    'keukenhof', 'anne\\s+frank\\s+house', 'rijksmuseum', 'van\\s+gogh\\s+museum',
    'tivoli\\s+gardens?',
    'bel[eé]m\\s+tower', 'torre\\s+de\\s+bel[eé]m', 'jer[oó]nimos', 'pena\\s+palace', 'pal[aá]cio\\s+da\\s+pena', 'quinta\\s+da\\s+regaleira', 's[aã]o\\s+jorge\\s+castle', 'castelo\\s+de\\s+s[aã]o\\s+jorge', 'santa\\s+justa\\s+(lift|elevator)',
    'pyramids?\\s+of\\s+giza', 'giza\\s+pyramids?', 'grand\\s+egyptian\\s+museum', 'valley\\s+of\\s+the\\s+kings', 'karnak', 'abu\\s+simbel',
    'burj\\s+khalifa', 'statue\\s+of\\s+liberty', 'empire\\s+state\\s+building', 'top\\s+of\\s+the\\s+rock', 'edge\\s+observation',
    'neuschwanstein', 'schönbrunn|schonbrunn', 'prague\\s+castle', 'hagia\\s+sophia', 'topkap[iı]', 'petra', 'machu\\s+picchu', 'angkor\\s+wat',
  ].join('|'),
  'i',
);

/** A sight that always charges for entry or the ride (Park Güell, Tram 28, the Louvre…). */
export function isKnownPaidSight(text: string | null | undefined): boolean {
  return Boolean(text && KNOWN_PAID.test(text));
}
