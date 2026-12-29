import pg from 'pg';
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
 * Writes the catalog to Postgres in one transaction. Safe to run again: rows are
 * matched on their outside IDs and updated in place, nothing is deleted, and
 * choices a person made (hidden links, manual statuses, dismissals) are kept.
 */
export async function loadCatalog(databaseUrl: string, catalog: Catalog): Promise<LoadResult> {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  const count = async (sql: string) => Number((await client.query(sql)).rows[0].count);
  try {
    await client.query('begin');
    await client.query(`
      create temp table in_book (ref text primary key, wikidata_id text, openlibrary_id text, title text, authors text[], year int, cover_id bigint) on commit drop;
      create temp table in_title (media_type media_type, tmdb_id int, data jsonb, primary key (media_type, tmdb_id)) on commit drop;
      create temp table in_adaptation (ref text, media_type media_type, tmdb_id int, status adaptation_status, link_source text) on commit drop;
      create temp table in_review (media_type media_type, tmdb_id int, reason text, source_authors text[], suggestions jsonb) on commit drop;`);

    const send = async (sql: string, rows: unknown[]) => {
      for (const batch of chunk(rows, 1000)) await client.query(sql, [JSON.stringify(batch)]);
    };
    const texts = (column: string) => `array(select jsonb_array_elements_text(${column}))`;
    await send(
      `insert into in_book select x.ref, x."wikidataId", x."openLibraryId", x.title, ${texts('x.authors')}, x.year, x."coverId"
       from jsonb_to_recordset($1) as x(ref text, "wikidataId" text, "openLibraryId" text, title text, authors jsonb, year int, "coverId" bigint)`,
      catalog.books,
    );
    await send(
      `insert into in_title select (e->>'mediaType')::media_type, (e->>'tmdbId')::int, e from jsonb_array_elements($1) as e`,
      catalog.titles,
    );
    await send(
      `insert into in_adaptation select x."bookRef", x."mediaType"::media_type, x."tmdbId", x.status::adaptation_status, x."linkSource"
       from jsonb_to_recordset($1) as x("bookRef" text, "mediaType" text, "tmdbId" int, status text, "linkSource" text)`,
      catalog.adaptations,
    );
    await send(
      `insert into in_review select x."mediaType"::media_type, x."tmdbId", x.reason, ${texts('x."sourceAuthors"')}, x.suggestions
       from jsonb_to_recordset($1) as x("mediaType" text, "tmdbId" int, reason text, "sourceAuthors" jsonb, suggestions jsonb)`,
      catalog.review,
    );

    // A book first found through Open Library keeps its row, and everything
    // attached to it, when Wikidata gains an entry for it.
    await client.query(`
      update books b set wikidata_id = n.wikidata_id
      from (select distinct on (openlibrary_id) openlibrary_id, wikidata_id from in_book i
            where wikidata_id is not null and openlibrary_id is not null
              and not exists (select 1 from books e where e.wikidata_id = i.wikidata_id)
            order by openlibrary_id, wikidata_id) n
      where b.wikidata_id is null and b.openlibrary_id = n.openlibrary_id`);
    const bookColumns = `openlibrary_id = coalesce(excluded.openlibrary_id, books.openlibrary_id), title = excluded.title,
      authors = excluded.authors, first_published_year = excluded.first_published_year,
      cover_id = coalesce(excluded.cover_id, books.cover_id), updated_at = now()`;
    const bookInsert = `insert into books (wikidata_id, openlibrary_id, title, authors, first_published_year, cover_id)
      select wikidata_id, openlibrary_id, title, authors, year, cover_id from in_book`;
    await client.query(`${bookInsert} where wikidata_id is not null on conflict (wikidata_id) do update set ${bookColumns}`);
    // Skipped when a Wikidata book already has this Open Library ID; the link below finds that row.
    await client.query(`${bookInsert} i where wikidata_id is null
      and not exists (select 1 from books b where b.wikidata_id is not null and b.openlibrary_id = i.openlibrary_id)
      on conflict (openlibrary_id) where wikidata_id is null do update set ${bookColumns}`);

    await client.query(`
      insert into screen_titles (media_type, tmdb_id, title, original_title, overview, release_date, tmdb_status, poster_path,
        backdrop_path, original_language, genres, directors, "cast", runtime_minutes, season_count, episode_count, popularity, imdb_id, wikidata_id)
      select media_type, tmdb_id, data->>'title', data->>'originalTitle', data->>'overview', (data->>'date')::date, data->>'tmdbStatus',
        data->>'posterPath', data->>'backdropPath', data->>'originalLanguage', ${texts("data->'genres'")}, ${texts("data->'directors'")},
        data->'cast', (data->>'runtime')::int, (data->>'seasons')::int, (data->>'episodes')::int, (data->>'popularity')::real,
        data->>'imdbId', data->>'wikidataId'
      from in_title
      on conflict (media_type, tmdb_id) do update set title = excluded.title, original_title = excluded.original_title,
        overview = excluded.overview, release_date = excluded.release_date, tmdb_status = excluded.tmdb_status,
        poster_path = excluded.poster_path, backdrop_path = excluded.backdrop_path, original_language = excluded.original_language,
        genres = excluded.genres, directors = excluded.directors, "cast" = excluded."cast", runtime_minutes = excluded.runtime_minutes,
        season_count = excluded.season_count, episode_count = excluded.episode_count, popularity = excluded.popularity,
        imdb_id = excluded.imdb_id, wikidata_id = excluded.wikidata_id, updated_at = now()`);

    const statusUpdatesBefore = await count('select count(*) from status_updates');
    const adaptationsBefore = await count('select count(*) from adaptations');
    await client.query(`
      insert into adaptations (book_id, screen_title_id, status, link_source, last_seen_at)
      select distinct on (b.id, t.id) b.id, t.id, a.status, a.link_source, now()
      from in_adaptation a
      join in_book i using (ref)
      join lateral (
        select id from books where case when i.wikidata_id is not null then wikidata_id = i.wikidata_id else openlibrary_id = i.openlibrary_id end
        order by id limit 1
      ) b on true
      join screen_titles t on t.media_type = a.media_type and t.tmdb_id = a.tmdb_id
      order by b.id, t.id, a.link_source desc
      on conflict (book_id, screen_title_id) do update set
        status = case when adaptations.status_is_manual then adaptations.status else excluded.status end,
        link_source = case when adaptations.link_source = 'manual' then 'manual' else excluded.link_source end,
        last_seen_at = now()`);
    const newAdaptations = (await count('select count(*) from adaptations')) - adaptationsBefore;
    const statusChanges = (await count('select count(*) from status_updates')) - statusUpdatesBefore - newAdaptations;

    await client.query(`
      insert into match_reviews (screen_title_id, reason, source_authors, suggestions)
      select t.id, r.reason, r.source_authors, r.suggestions from in_review r
      join screen_titles t on t.media_type = r.media_type and t.tmdb_id = r.tmdb_id
      where not exists (select 1 from adaptations a where a.screen_title_id = t.id)
      on conflict (screen_title_id) do update set reason = excluded.reason, source_authors = excluded.source_authors, suggestions = excluded.suggestions`);
    await client.query('delete from match_reviews r where exists (select 1 from adaptations a where a.screen_title_id = r.screen_title_id)');

    const result = {
      books: await count('select count(*) from books'),
      titles: await count('select count(*) from screen_titles'),
      newAdaptations,
      statusChanges,
      toReview: await count('select count(*) from match_reviews where not is_dismissed'),
    };
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback').catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}
