import type { WikidataSource } from './types.ts';

// "Based on" in Wikidata points at anything: plays, manga, older films, games,
// even toys. These lists decide what this app counts as a book.

const BOOK_FORMS = new Set([
  'Q8261', // novel
  'Q49084', // short story
  'Q149537', // novella
  'Q43334491', // novella
  'Q472808', // novelette
  'Q12799318', // short novel
  'Q59126', // xiaoshuo (Chinese novel)
  'Q1279564', // short story collection
  'Q20024995', // novella collection
  'Q254554', // picture book
  'Q27036528', // Erzählung (German short prose)
  'Q3328821', // narration
  'Q27560760', // collection of fairy tales
  'Q105420', // anthology
  'Q747381', // light novel
  'Q5073531', // chapter book
  'Q8275050', // children's book
  'Q11825892', // young adult novel
  'Q112983', // memoir
  'Q185598', // diary
  'Q10916116', // history book
  'Q213051', // non-fiction
  'Q27801', // non-fiction literature
  'Q465821', // epistolary novel
  'Q571', // book
  'Q5456296', // fix-up
  'Q17991521', // tale
  'Q699', // fairy tale
  'Q7679101', // conte
  'Q1347298', // serialized fiction
]);

const OTHER_FORMS = new Set([
  'Q25379', // play
  'Q2743', // musical play
  'Q25372', // drama
  'Q1194583', // one-act play
  'Q72408184', // drama in Alexandrine verse
  'Q1310759', // closet drama
  'Q1344', // opera
  'Q170384', // operetta
  'Q1548170', // musical comedy
  'Q918727', // revue
  'Q15079786', // ballet
  'Q4851628', // ballet
  'Q7366', // song
  'Q208569', // studio album
  'Q209939', // live album
  'Q24869', // feature film
  'Q24862', // short film
  'Q103076', // screenplay
  'Q1004', // comic
  'Q725377', // graphic novel
  'Q754669', // manhua
  'Q865484', // yonkoma
]);

const BOOK_TYPES = new Set([
  'Q7725634', // literary work
  'Q47461344', // written work
  'Q571', // book
  'Q8261', // novel
  'Q49084', // short story
  'Q149537', // novella
  'Q208505', // crime novel
  'Q192239', // historical novel
  'Q104213567', // light novel series
  'Q747381', // light novel
  'Q1667921', // novel series
  'Q277759', // book series
  'Q47068459', // children's book series
  'Q59126', // xiaoshuo
  'Q3331189', // version, edition or translation
  'Q57933693', // book edition
  'Q8275050', // children's book
  'Q254554', // picture book
  'Q12799318', // short novel
  'Q13593966', // literary trilogy
  'Q17710980', // literary tetralogy
  'Q17710986', // literary pentalogy
  'Q867335', // literary cycle
  'Q2005755', // novel sequence
  'Q17518870', // group of literary works
  'Q27888335', // short story series
  'Q106974458', // long-series books
  'Q1347298', // serialized fiction
  'Q20225034', // unfinished novel
  'Q20540385', // non-fiction literary work
  'Q699', // fairy tale
  'Q24723', // literary fairy tale
  'Q7679101', // conte
]);

const OTHER_TYPES = new Set([
  'Q21198342', 'Q8274', 'Q21202185', // manga series, manga, one-shot manga
  'Q74262765', 'Q562214', 'Q137637896', 'Q137644978', 'Q754669', // manhwa, manhua
  'Q7978994', 'Q213369', 'Q865484', 'Q838795', 'Q21191134', // webtoon, webcomic, comic strips
  'Q14406742', 'Q1004', 'Q2831984', 'Q1760610', 'Q725377', 'Q115378877', 'Q21190961', 'Q56855534', 'Q867242', // comics
  'Q58483083', 'Q116476516', 'Q110013395', 'Q25372', 'Q25379', 'Q7777570', // plays and other stage works
  'Q105543609', 'Q482994', 'Q134556', 'Q7366', // music
  'Q11424', 'Q24862', 'Q202866', 'Q506240', 'Q24856', 'Q17517379', // films
  'Q5398426', 'Q15416', 'Q117467246', 'Q63952888', 'Q1259759', 'Q3297186', 'Q526877', // TV
  'Q7889', 'Q7058673', // games
  'Q103076', // screenplay
  'Q191067', 'Q41298', 'Q1002697', // article, magazine, periodical
  'Q15632617', 'Q1114461', 'Q15773347', 'Q15773317', 'Q3658341', 'Q95074', 'Q5', // characters and people
]);

export function isBook(source: Pick<WikidataSource, 'types' | 'forms'>): boolean {
  if (source.forms.some((form) => BOOK_FORMS.has(form))) return true;
  if (source.forms.some((form) => OTHER_FORMS.has(form))) return false;
  if (source.types.some((type) => OTHER_TYPES.has(type))) return false;
  return source.types.some((type) => BOOK_TYPES.has(type));
}

const SERIES_TYPES = new Set([
  'Q277759', 'Q1667921', 'Q47068459', 'Q104213567', 'Q27888335', 'Q106974458', // book, novel, children's, light novel, short story and long series
  'Q13593966', 'Q17710980', 'Q17710986', 'Q867335', 'Q2005755', 'Q17518870', // trilogy, tetralogy, pentalogy, cycle, novel sequence, group of works
]);

export const isSeries = (source: Pick<WikidataSource, 'types'>): boolean => source.types.some((type) => SERIES_TYPES.has(type));
