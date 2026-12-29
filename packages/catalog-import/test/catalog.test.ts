import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import pg from 'pg';
import { buildCatalog } from '../src/build.ts';
import { connectPostgres } from '../src/database.ts';
import { loadCatalog } from '../src/load.ts';
import { pickBook } from '../src/openlibrary.ts';
import type { OpenLibraryWork, TmdbTitle, WikidataSource } from '../src/types.ts';

const title = (tmdbId: number, name: string, extra: Partial<TmdbTitle> = {}): TmdbTitle => ({
  mediaType: 'movie', tmdbId, title: name, originalTitle: name, overview: null, date: '2020-01-01', tmdbStatus: 'Released',
  posterPath: null, backdropPath: null, originalLanguage: 'en', genres: ['Drama'], directors: [], cast: [], sourceAuthors: [],
  runtime: null, seasons: null, episodes: null, popularity: 1, imdbId: null, wikidataId: null, adult: false, ...extra,
});
const source = (id: string, name: string, author: string, ol: string[] = []): WikidataSource => ({
  id, title: name, altTitles: [], authors: [author], types: ['Q7725634'], forms: ['Q8261'], year: 1965, openLibraryIds: ol,
});
const work = (key: string, name: string, author: string): OpenLibraryWork => ({ key, title: name, authors: [author], coverId: 7, year: 2000, editions: 3 });

const shelf = [work('OL1W', 'Dune', 'Frank Herbert'), work('OL2W', 'Verity', 'Colleen Hoover'), work('OL3W', 'Holes and Other Stories', 'Louis Sachar')];

const build = (titles: TmdbTitle[], sources = [source('Q1', 'Dune', 'Frank Herbert', ['OL1W'])]) =>
  buildCatalog({
    today: '2026-12-28',
    links: [
      { workId: 'Q10', sourceId: 'Q1', mediaType: 'movie', tmdbId: 1 },
      { workId: 'Q11', sourceId: 'Q1', mediaType: 'movie', tmdbId: 99 },
    ],
    sources: new Map(sources.map((s) => [s.id, s])),
    titles,
    tagged: new Set(titles.map((t) => `${t.mediaType}:${t.tmdbId}`)),
    worksById: new Map(shelf.map((w) => [w.key, w])),
    findBooks: async (queries) => queries.map((q) => pickBook(q, shelf)),
  });

const titles = [
  title(1, 'Dune'),
  title(2, 'Dune', { mediaType: 'tv', sourceAuthors: ['Frank Herbert'], seasons: 1 }),
  title(3, 'Verity', { sourceAuthors: ['Colleen Hoover'], tmdbStatus: 'Planned', date: null }),
  title(4, 'Holes', { sourceAuthors: ['Louis Sachar'] }),
  title(5, 'Mystery Film'),
  title(6, 'Adult Film', { adult: true, sourceAuthors: ['Colleen Hoover'] }),
];

test('links from every source are combined without repeating a book', async () => {
  const catalog = await build(titles);
  assert.deepEqual(catalog.books.map((b) => b.ref).sort(), ['OL2W', 'Q1']);
  assert.deepEqual(
    catalog.adaptations.map((a) => [a.bookRef, a.mediaType, a.tmdbId, a.status, a.linkSource]),
    [
      ['Q1', 'movie', 1, 'released', 'wikidata'],
      ['Q1', 'tv', 2, 'released', 'title_match'],
      ['OL2W', 'movie', 3, 'confirmed', 'title_match'],
    ],
  );
  assert.deepEqual(catalog.review.map((r) => [r.tmdbId, r.reason]), [[5, 'no_author_credited'], [4, 'title_differs']]);
  assert.equal(catalog.books.find((b) => b.ref === 'Q1')!.coverId, 7);
});

test('when a series and its first book share a name, movies get the book and shows the series', async () => {
  const author = { sourceAuthors: ['Cressida Cowell'] };
  const catalog = await build(
    [title(7, 'Dragons', author), title(8, 'Dragons', { ...author, mediaType: 'tv' })],
    [{ ...source('Q5', 'Dragons', 'Cressida Cowell'), types: ['Q277759'], forms: [] }, source('Q6', 'Dragons', 'Cressida Cowell')],
  );
  assert.deepEqual(catalog.adaptations.map((a) => [a.tmdbId, a.bookRef]), [[7, 'Q6'], [8, 'Q5']]);
});

// Needs an empty throwaway Postgres database, so it only runs when given one.
const url = process.env.TEST_DATABASE_URL;
test('loading twice changes nothing, and choices made by hand survive', { skip: !url && 'set TEST_DATABASE_URL to run' }, async () => {
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  const target = await connectPostgres(url!);
  try {
    await db.query('drop schema public cascade; create schema public');
    const migrations = join(import.meta.dirname, '../../../supabase/migrations');
    for (const file of readdirSync(migrations).sort()) await db.query(readFileSync(join(migrations, file), 'utf8'));

    const first = await loadCatalog(target, await build(titles));
    assert.deepEqual(first, { books: 2, titles: 5, newAdaptations: 3, statusChanges: 0, toReview: 2 });
    const again = await loadCatalog(target, await build(titles));
    assert.deepEqual(again, { ...first, newAdaptations: 0 });

    // What the website reads.
    const ask = async (sql: string) => (await db.query(`select ${sql} as answer`)).rows[0].answer;
    const found = await ask(`browse_titles('frank herberts dune')`);
    assert.equal(found.total, 0);
    assert.deepEqual((await ask(`browse_titles('DUNE herbert', media => 'tv')`)).items.map((t: { title: string }) => t.title), ['Dune']);
    assert.equal((await ask(`browse_titles('%')`)).total, 0);
    assert.deepEqual([(await ask('browse_titles()')).total, (await ask(`browse_titles(with_status => 'confirmed')`)).total], [3, 1]);
    const [dune] = await ask(`search_books('dune')`);
    assert.equal(dune.adaptation_count, 2);
    const book = await ask(`get_book(${dune.id})`);
    assert.equal(book.titles.length, 2);
    const page = await ask(`get_title(${book.titles[0].id})`);
    assert.deepEqual([page.books[0].title, page.related.length], ['Dune', 1]);
    assert.equal(await ask('get_title(-1)'), null);

    const verity = `(select a.id from adaptations a join books b on b.id = a.book_id where b.title = 'Verity')`;
    const before = (await db.query(`select id, book_id from adaptations where id = ${verity}`)).rows[0];

    // Verity starts filming and gains a Wikidata entry: same rows, one status update.
    const filming = titles.map((t) => (t.tmdbId === 3 ? { ...t, tmdbStatus: 'In Production' } : t));
    const known = [source('Q1', 'Dune', 'Frank Herbert', ['OL1W']), source('Q2', 'Verity', 'Colleen Hoover', ['OL2W'])];
    const changed = await loadCatalog(target, await build(filming, known));
    assert.deepEqual(changed, { ...first, newAdaptations: 0, statusChanges: 1 });
    const after = (await db.query(`select a.id, a.book_id, a.status, b.wikidata_id from adaptations a join books b on b.id = a.book_id where a.id = ${verity}`)).rows[0];
    assert.deepEqual(after, { ...before, status: 'in_production', wikidata_id: 'Q2' });

    // An older catalog that only knows the Open Library ID still finds the same book.
    assert.equal((await loadCatalog(target, await build(filming))).books, 2);

    await db.query(`update adaptations set status = 'rumored', status_is_manual = true, is_hidden = true where id = ${verity}`);
    await loadCatalog(target, await build(filming));
    const kept = (await db.query(`select status, is_hidden from adaptations where id = ${verity}`)).rows[0];
    assert.deepEqual(kept, { status: 'rumored', is_hidden: true });

    // Visitors see visible links only, and cannot write.
    await db.query('drop role if exists visitor; create role visitor; grant usage on schema public to visitor; grant select, insert on all tables in schema public to visitor; set role visitor');
    assert.equal((await db.query('select 1 from adaptations')).rowCount, 2);
    assert.equal((await db.query('select 1 from match_reviews')).rowCount, 0);
    assert.equal((await ask('browse_titles()')).total, 2);
    await assert.rejects(db.query(`insert into books (title) values ('x')`), /row-level security/);
    await db.query('reset role; drop owned by visitor; drop role visitor');
  } finally {
    await target.close();
    await db.end();
  }
});
