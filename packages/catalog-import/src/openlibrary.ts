import type { Cache } from './cache.ts';
import { chunk, fetchJson, RateLimiter } from './http.ts';
import { anySameAuthor, normalize, sameTitle } from './match.ts';
import type { OpenLibraryWork } from './types.ts';

const ENDPOINT = 'https://openlibrary.org/search.json';
const FIELDS = 'key,title,author_name,author_alternative_name,cover_i,first_publish_year,edition_count';
const MAX_AGE_DAYS = 60;
// Open Library asks apps that don't identify themselves to stay at one request a second.
const limiter = new RateLimiter(1);

/** A search result, with the author's names in other spellings and alphabets. */
type FoundWork = OpenLibraryWork & { authorAliases?: string[] };

async function search(q: string, limit: number): Promise<FoundWork[]> {
  const params = new URLSearchParams({ q, fields: FIELDS, limit: String(limit) });
  const json = await fetchJson(`${ENDPOINT}?${params}`, {}, limiter);
  return json.docs.map((doc: any) => ({
    key: doc.key.replace('/works/', ''),
    title: doc.title ?? '',
    authors: doc.author_name ?? [],
    authorAliases: doc.author_alternative_name ?? [],
    coverId: doc.cover_i ?? null,
    year: doc.first_publish_year ?? null,
    editions: doc.edition_count ?? 0,
  }));
}

/** Looks up works by ID, 80 at a time. IDs that were merged away are left out. */
export async function fetchWorks(cache: Cache, ids: string[], log: (line: string) => void): Promise<Map<string, OpenLibraryWork>> {
  const missing = ids.filter((id) => cache.get(`work:${id}`, MAX_AGE_DAYS) === undefined);
  const batches = chunk(missing, 80);
  for (const [i, batch] of batches.entries()) {
    const found = await search(`key:(${batch.map((id) => `"/works/${id}"`).join(' OR ')})`, batch.length);
    const byKey = new Map(found.map((work) => [work.key, work]));
    for (const id of batch) {
      const work = byKey.get(id);
      cache.set(`work:${id}`, work ? withoutAliases(work) : null);
    };
    if (i % 20 === 19) log(`  Open Library IDs: ${i + 1} of ${batches.length} requests`);
  }
  const out = new Map<string, OpenLibraryWork>();
  for (const id of ids) {
    const work = cache.get<OpenLibraryWork | null>(`work:${id}`, MAX_AGE_DAYS);
    if (work) out.set(id, work);
  }
  return out;
}

export interface BookQuery {
  titles: string[];
  authors: string[];
}

export interface BookAnswer {
  /** Same title and same author. */
  match: OpenLibraryWork | null;
  /** Right author, but a different title. */
  near: OpenLibraryWork[];
}

const queryKey = (q: BookQuery) => `find:${q.titles.map(normalize).join('|')}:${q.authors.map(normalize).join('|')}`;

/** Finds books by title and author, several per request. */
export async function findBooks(cache: Cache, queries: BookQuery[], log: (line: string) => void): Promise<BookAnswer[]> {
  const missing = [...new Map(queries.map((q) => [queryKey(q), q])).entries()].filter(([key]) => !cache.get(key, MAX_AGE_DAYS));
  const batches = chunk(missing, 8);
  for (const [i, batch] of batches.entries()) {
    const works = await search(batch.map(([, q]) => toClause(q)).join(' OR '), 100);
    for (const [key, q] of batch) cache.set(key, pickBook(q, works));
    if (i % 50 === 49) log(`  Open Library searches: ${i + 1} of ${batches.length} requests`);
  }
  return queries.map((q) => cache.get<BookAnswer>(queryKey(q), MAX_AGE_DAYS)!);
}

const withoutAliases = ({ authorAliases, ...work }: FoundWork): OpenLibraryWork => work;

// Searching the full name would miss "Alan M. Dershowitz" when the credit says
// "Alan Dershowitz". The full names are compared on the results instead.
const lastName = (author: string) => author.replace(/[\s,]+(jr|sr)\.?$/i, '').split(/\s+/).at(-1)!;

function toClause(q: BookQuery): string {
  // Apostrophes stay: Open Library finds "advocate's" but not "advocates".
  const phrase = (text: string) => `"${text.replace(/[’`]/g, "'").replace(/[^\p{L}\p{M}\p{N}']+/gu, ' ').trim()}"`;
  const any = (field: string, values: string[]) => `${field}:(${values.map(phrase).join(' OR ')})`;
  return `(${any('title', q.titles)} AND ${any('author', [...new Set(q.authors.map(lastName))])})`;
}

export function pickBook(q: BookQuery, works: FoundWork[]): BookAnswer {
  const byAuthor = works
    .filter((w) => anySameAuthor([...w.authors, ...(w.authorAliases ?? [])], q.authors))
    .sort((a, b) => b.editions - a.editions);
  const exact = byAuthor.filter((w) => q.titles.some((t) => sameTitle(t, plainTitle(w.title))));
  const near = byAuthor.filter((w) => q.titles.some((t) => containsTitle(w.title, t)));
  return {
    match: exact[0] ? withoutAliases(exact[0]) : null,
    near: exact.length ? [] : near.slice(0, 3).map(withoutAliases),
  };
}

/** Drops library wording: "Hippopotamus, The", "Sunburn: A Novel", "Emma (Penguin Classics)". */
export function plainTitle(title: string): string {
  const plain = title
    .replace(/\s*\([^()]*\)\s*$/, '')
    .replace(/\s*[:,-]\s*an? (novel|memoir|thriller|mystery|romance)$/i, '')
    .replace(/, (the|an|a)$/i, '');
  return plain.trim() ? plain : title;
}

function containsTitle(longer: string, shorter: string): boolean {
  const needle = normalize(shorter);
  return needle !== '' && ` ${normalize(longer)} `.includes(` ${needle} `);
}
