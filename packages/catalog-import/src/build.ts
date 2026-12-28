import { isBook, isSeries } from './classify.ts';
import { anySameAuthor, normalize } from './match.ts';
import type { BookAnswer, BookQuery } from './openlibrary.ts';
import { toStatus } from './status.ts';
import type { Adaptation, Book, Catalog, OpenLibraryWork, ReviewItem, TmdbTitle, WikidataLink, WikidataSource } from './types.ts';

export interface BuildInput {
  /** YYYY-MM-DD */
  today: string;
  links: WikidataLink[];
  sources: Map<string, WikidataSource>;
  /** Every TMDB title the import could read. Titles TMDB has dropped are missing. */
  titles: TmdbTitle[];
  /** Keys ("movie:1") of titles TMDB tags as based on a book. */
  tagged: Set<string>;
  worksById: Map<string, OpenLibraryWork>;
  findBooks: (queries: BookQuery[]) => Promise<BookAnswer[]>;
}

export const titleKey = (t: { mediaType: string; tmdbId: number }) => `${t.mediaType}:${t.tmdbId}`;

export async function buildCatalog(input: BuildInput): Promise<Catalog> {
  const titles = new Map(input.titles.filter((t) => !t.adult && t.title).map((t) => [titleKey(t), t]));
  const books = new Map<string, Book>();
  const adaptations = new Map<string, Adaptation>();
  const review: ReviewItem[] = [];

  const link = (bookRef: string, title: TmdbTitle, linkSource: Adaptation['linkSource']) => {
    const id = `${bookRef}>${titleKey(title)}`;
    if (adaptations.has(id)) return;
    adaptations.set(id, {
      bookRef,
      mediaType: title.mediaType,
      tmdbId: title.tmdbId,
      status: toStatus(title, input.today),
      linkSource,
    });
  };

  // 1. Links Wikidata already has.
  const bookSources = new Map([...input.sources].filter(([, s]) => s.title && isBook(s)));
  const linked = new Set<string>();
  for (const l of input.links) {
    const title = titles.get(titleKey(l));
    if (!title || !bookSources.has(l.sourceId)) continue;
    linked.add(titleKey(l));
    link(l.sourceId, title, 'wikidata');
  }

  // 2. Titles TMDB tags as based on a book that Wikidata doesn't link. Try the
  //    books already known from Wikidata first, so one book isn't added twice.
  const known = indexByTitle(bookSources.values());
  const toSearch: TmdbTitle[] = [];
  for (const key of input.tagged) {
    const title = titles.get(key);
    if (!title || linked.has(key)) continue;
    if (!title.sourceAuthors.length) {
      review.push(reviewItem(title, 'no_author_credited'));
      continue;
    }
    const matches = screenNames(title)
      .flatMap((name) => known.get(normalize(name)) ?? [])
      .filter((s) => anySameAuthor(s.authors, title.sourceAuthors));
    // A series and its first book often share a name. A movie usually comes
    // from the one book, and a show from the whole series.
    const match = matches.find((s) => isSeries(s) === (title.mediaType === 'tv')) ?? matches[0];
    if (match) link(match.id, title, 'title_match');
    else toSearch.push(title);
  }

  // 3. The rest by title and author in Open Library.
  const refByWork = new Map<string, string>();
  for (const source of bookSources.values()) {
    for (const id of source.openLibraryIds) if (!refByWork.has(id)) refByWork.set(id, source.id);
  }
  const answers = await input.findBooks(toSearch.map((t) => ({ titles: screenNames(t), authors: t.sourceAuthors })));
  for (const [i, title] of toSearch.entries()) {
    const { match, near } = answers[i]!;
    if (!match) {
      review.push(reviewItem(title, near.length ? 'title_differs' : 'no_book_found', near));
      continue;
    }
    const ref = refByWork.get(match.key) ?? match.key;
    if (ref === match.key) books.set(ref, fromWork(match));
    link(ref, title, 'title_match');
  }

  // 4. Fill in covers and years for the Wikidata books that are in use.
  const used = new Set([...adaptations.values()].map((a) => a.bookRef));
  const usedSources = [...bookSources.values()].filter((s) => used.has(s.id));
  const unmatched: WikidataSource[] = [];
  for (const source of usedSources) {
    const work = source.openLibraryIds
      .map((id) => input.worksById.get(id))
      .filter((w): w is OpenLibraryWork => !!w)
      .sort((a, b) => b.editions - a.editions)[0];
    books.set(source.id, fromSource(source, work ?? null));
    if (!work && source.authors.length) unmatched.push(source);
  }
  const found = await input.findBooks(unmatched.map((s) => ({ titles: bookNames(s), authors: s.authors })));
  for (const [i, source] of unmatched.entries()) {
    if (found[i]!.match) books.set(source.id, fromSource(source, found[i]!.match));
  }

  const usedTitles = new Set([...adaptations.values(), ...review].map(titleKey));
  return {
    generatedAt: new Date().toISOString(),
    books: [...books.values()],
    titles: [...titles.values()].filter((t) => usedTitles.has(titleKey(t))),
    adaptations: [...adaptations.values()],
    review,
  };
}

const screenNames = (t: TmdbTitle) => [...new Set([t.title, t.originalTitle])].filter((name) => normalize(name));

/** The main title plus the original one; every translation would make the search too broad. */
const bookNames = (s: WikidataSource) => [s.title!, ...s.altTitles.slice(0, 1)].filter((name) => normalize(name));

function indexByTitle(sources: Iterable<WikidataSource>): Map<string, WikidataSource[]> {
  const index = new Map<string, WikidataSource[]>();
  for (const source of sources) {
    for (const name of new Set([source.title!, ...source.altTitles].map(normalize))) {
      if (!name) continue;
      const list = index.get(name);
      if (list) list.push(source);
      else index.set(name, [source]);
    }
  }
  return index;
}

const reviewItem = (t: TmdbTitle, reason: ReviewItem['reason'], suggestions: OpenLibraryWork[] = []): ReviewItem => ({
  mediaType: t.mediaType,
  tmdbId: t.tmdbId,
  reason,
  sourceAuthors: t.sourceAuthors,
  suggestions,
});

const fromWork = (w: OpenLibraryWork): Book => ({
  ref: w.key,
  wikidataId: null,
  openLibraryId: w.key,
  title: w.title,
  authors: w.authors,
  year: w.year,
  coverId: w.coverId,
});

const fromSource = (s: WikidataSource, w: OpenLibraryWork | null): Book => ({
  ref: s.id,
  wikidataId: s.id,
  openLibraryId: w?.key ?? s.openLibraryIds[0] ?? null,
  title: s.title!,
  authors: s.authors.length ? s.authors : (w?.authors ?? []),
  year: s.year ?? w?.year ?? null,
  coverId: w?.coverId ?? null,
});
