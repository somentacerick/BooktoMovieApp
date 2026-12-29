import type { Database } from './database.ts';
import { chunk } from './http.ts';
import type { Catalog } from './types.ts';

export interface LoadResult {
  books: number;
  titles: number;
  newAdaptations: number;
  statusChanges: number;
  toReview: number;
}

/**
 * Writes the catalog to the database. Rows are first sent to a staging schema in
 * batches, then merged in one transaction, so a failed load changes nothing the
 * app can see. Safe to run again: rows are matched on their outside IDs and
 * updated in place, nothing is deleted, and choices a person made (hidden links,
 * manual statuses, dismissals) are kept.
 */
export async function loadCatalog(db: Database, catalog: Catalog): Promise<LoadResult> {
  await db.query(STAGING);
  try {
    for (const [sql, rows] of [
      [SEND_BOOKS, catalog.books],
      [SEND_TITLES, catalog.titles],
      [SEND_ADAPTATIONS, catalog.adaptations],
      [SEND_REVIEW, catalog.review],
    ] as [string, unknown[]][]) {
      for (const batch of chunk(rows, 400)) await db.query(sql, [JSON.stringify(batch)]);
    }
    await db.query(MERGE);
    const [row] = await db.query('select data from catalog_import.result');
    return row!.data as LoadResult;
  } finally {
    await db.query('drop schema if exists catalog_import cascade').catch(() => {});
  }
}

const texts = (column: string) => `array(select jsonb_array_elements_text(${column}))`;

// A schema outside "public", which Supabase does not expose to the app.
// Every table has a key, so a batch that is sent twice is only stored once.
const STAGING = `
  drop schema if exists catalog_import cascade;
  create schema catalog_import;
  create table catalog_import.book (ref text primary key, wikidata_id text, openlibrary_id text, title text, authors text[], year int, cover_id bigint);
  create table catalog_import.title (media_type public.media_type, tmdb_id int, data jsonb, primary key (media_type, tmdb_id));
  create table catalog_import.adaptation (ref text, media_type public.media_type, tmdb_id int, status public.adaptation_status, link_source text, primary key (ref, media_type, tmdb_id));
  create table catalog_import.review (media_type public.media_type, tmdb_id int, reason text, source_authors text[], suggestions jsonb, primary key (media_type, tmdb_id));
  create table catalog_import.result (data jsonb);`;

const SEND_BOOKS = `
  insert into catalog_import.book select x.ref, x."wikidataId", x."openLibraryId", x.title, ${texts('x.authors')}, x.year, x."coverId"
  from jsonb_to_recordset($1::text::jsonb) as x(ref text, "wikidataId" text, "openLibraryId" text, title text, authors jsonb, year int, "coverId" bigint)
  on conflict do nothing`;
const SEND_TITLES = `
  insert into catalog_import.title select (e->>'mediaType')::public.media_type, (e->>'tmdbId')::int, e
  from jsonb_array_elements($1::text::jsonb) as e on conflict do nothing`;
const SEND_ADAPTATIONS = `
  insert into catalog_import.adaptation select x."bookRef", x."mediaType"::public.media_type, x."tmdbId", x.status::public.adaptation_status, x."linkSource"
  from jsonb_to_recordset($1::text::jsonb) as x("bookRef" text, "mediaType" text, "tmdbId" int, status text, "linkSource" text)
  on conflict do nothing`;
const SEND_REVIEW = `
  insert into catalog_import.review select x."mediaType"::public.media_type, x."tmdbId", x.reason, ${texts('x."sourceAuthors"')}, x.suggestions
  from jsonb_to_recordset($1::text::jsonb) as x("mediaType" text, "tmdbId" int, reason text, "sourceAuthors" jsonb, suggestions jsonb)
  on conflict do nothing`;

const BOOK_INSERT = `insert into books (wikidata_id, openlibrary_id, title, authors, first_published_year, cover_id)
  select wikidata_id, openlibrary_id, title, authors, year, cover_id from catalog_import.book i`;
const BOOK_UPDATE = `openlibrary_id = coalesce(excluded.openlibrary_id, books.openlibrary_id), title = excluded.title,
  authors = excluded.authors, first_published_year = excluded.first_published_year,
  cover_id = coalesce(excluded.cover_id, books.cover_id), updated_at = now()`;

const MERGE = `
  begin;
  set local search_path = public;
  insert into catalog_import.result select jsonb_build_object(
    'adaptations', (select count(*) from adaptations), 'updates', (select count(*) from status_updates));

  -- A book first found through Open Library keeps its row, and everything
  -- attached to it, when Wikidata gains an entry for it.
  update books b set wikidata_id = n.wikidata_id
  from (select distinct on (openlibrary_id) openlibrary_id, wikidata_id from catalog_import.book i
        where wikidata_id is not null and openlibrary_id is not null
          and not exists (select 1 from books e where e.wikidata_id = i.wikidata_id)
        order by openlibrary_id, wikidata_id) n
  where b.wikidata_id is null and b.openlibrary_id = n.openlibrary_id;

  ${BOOK_INSERT} where wikidata_id is not null on conflict (wikidata_id) do update set ${BOOK_UPDATE};
  -- Skipped when a Wikidata book already has this Open Library ID; the link below finds that row.
  ${BOOK_INSERT} where wikidata_id is null
    and not exists (select 1 from books b where b.wikidata_id is not null and b.openlibrary_id = i.openlibrary_id)
    on conflict (openlibrary_id) where wikidata_id is null do update set ${BOOK_UPDATE};

  insert into screen_titles (media_type, tmdb_id, title, original_title, overview, release_date, tmdb_status, poster_path,
    backdrop_path, original_language, genres, directors, "cast", runtime_minutes, season_count, episode_count, popularity, imdb_id, wikidata_id)
  select media_type, tmdb_id, data->>'title', data->>'originalTitle', data->>'overview', (data->>'date')::date, data->>'tmdbStatus',
    data->>'posterPath', data->>'backdropPath', data->>'originalLanguage', ${texts("data->'genres'")}, ${texts("data->'directors'")},
    data->'cast', (data->>'runtime')::int, (data->>'seasons')::int, (data->>'episodes')::int, (data->>'popularity')::real,
    data->>'imdbId', data->>'wikidataId'
  from catalog_import.title
  on conflict (media_type, tmdb_id) do update set title = excluded.title, original_title = excluded.original_title,
    overview = excluded.overview, release_date = excluded.release_date, tmdb_status = excluded.tmdb_status,
    poster_path = excluded.poster_path, backdrop_path = excluded.backdrop_path, original_language = excluded.original_language,
    genres = excluded.genres, directors = excluded.directors, "cast" = excluded."cast", runtime_minutes = excluded.runtime_minutes,
    season_count = excluded.season_count, episode_count = excluded.episode_count, popularity = excluded.popularity,
    imdb_id = excluded.imdb_id, wikidata_id = excluded.wikidata_id, updated_at = now();

  insert into adaptations (book_id, screen_title_id, status, link_source, last_seen_at)
  select distinct on (b.id, t.id) b.id, t.id, a.status, a.link_source, now()
  from catalog_import.adaptation a
  join catalog_import.book i using (ref)
  join lateral (
    select id from books where case when i.wikidata_id is not null then wikidata_id = i.wikidata_id else openlibrary_id = i.openlibrary_id end
    order by id limit 1
  ) b on true
  join screen_titles t on t.media_type = a.media_type and t.tmdb_id = a.tmdb_id
  order by b.id, t.id, a.link_source desc
  on conflict (book_id, screen_title_id) do update set
    status = case when adaptations.status_is_manual then adaptations.status else excluded.status end,
    link_source = case when adaptations.link_source = 'manual' then 'manual' else excluded.link_source end,
    last_seen_at = now();

  insert into match_reviews (screen_title_id, reason, source_authors, suggestions)
  select t.id, r.reason, r.source_authors, r.suggestions from catalog_import.review r
  join screen_titles t on t.media_type = r.media_type and t.tmdb_id = r.tmdb_id
  where not exists (select 1 from adaptations a where a.screen_title_id = t.id)
  on conflict (screen_title_id) do update set reason = excluded.reason, source_authors = excluded.source_authors, suggestions = excluded.suggestions;
  delete from match_reviews r where exists (select 1 from adaptations a where a.screen_title_id = r.screen_title_id);

  update catalog_import.result set data = jsonb_build_object(
    'books', (select count(*) from books),
    'titles', (select count(*) from screen_titles),
    'newAdaptations', (select count(*) from adaptations) - (data->>'adaptations')::int,
    'statusChanges', (select count(*) from status_updates) - (data->>'updates')::int
  - ((select count(*) from adaptations) - (data->>'adaptations')::int),
    'toReview', (select count(*) from match_reviews where not is_dismissed));
  commit;`;
