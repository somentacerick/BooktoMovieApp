import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { buildCatalog, titleKey } from './build.ts';
import { Cache } from './cache.ts';
import { isBook } from './classify.ts';
import { connectPostgres, connectSupabase } from './database.ts';
import { mapPool } from './http.ts';
import { loadCatalog } from './load.ts';
import { fetchWorks, findBooks } from './openlibrary.ts';
import { summarize } from './summary.ts';
import { fetchTagged, fetchTitle } from './tmdb.ts';
import type { Catalog, MediaType, TmdbTitle } from './types.ts';
import { fetchLinks, fetchSources } from './wikidata.ts';

const DATA = join(import.meta.dirname, '..', 'data');
const CATALOG = join(DATA, 'catalog.json');
const log = (line: string) => console.log(line);

const HELP = `Usage: npm run import -- <command>

  build   Download from Wikidata, TMDB and Open Library, and write data/catalog.json
  load    Write data/catalog.json to the database set in .env
  all     build, then load

An interrupted build carries on where it stopped.`;

async function build(): Promise<void> {
  mkdirSync(DATA, { recursive: true });
  const today = new Date().toISOString().slice(0, 10);
  const wikidata = new Cache(DATA, 'wikidata');
  const tmdb = new Cache(DATA, 'tmdb');
  const openLibrary = new Cache(DATA, 'openlibrary');

  log('Wikidata: reading "based on" links');
  const links = await fetchLinks(wikidata, 1);
  const sources = await fetchSources(wikidata, [...new Set(links.map((l) => l.sourceId))], 30);
  const bookLinks = links.filter((l) => isBook(sources.get(l.sourceId)!));
  log(`  ${links.length} links, ${bookLinks.length} of them to books`);

  log('TMDB: listing titles tagged as based on a book');
  const tagged = new Set<string>();
  for (const mediaType of ['movie', 'tv'] as MediaType[]) {
    for (const tmdbId of await fetchTagged(tmdb, mediaType, 1)) tagged.add(titleKey({ mediaType, tmdbId }));
  }
  log(`  ${tagged.size} titles`);

  const wanted = [...new Set([...bookLinks.map(titleKey), ...tagged])];
  log(`TMDB: reading details of ${wanted.length} titles`);
  let done = 0;
  const titles = await mapPool(wanted, 25, async (key) => {
    const [mediaType, id] = key.split(':') as [MediaType, string];
    const title = await fetchTitle(tmdb, mediaType, Number(id), today);
    if (++done % 5000 === 0) log(`  ${done} of ${wanted.length}`);
    return title;
  });

  log('Open Library: reading covers and matching the rest');
  const workIds = new Set([...sources.values()].filter(isBook).flatMap((s) => s.openLibraryIds));
  const worksById = await fetchWorks(openLibrary, [...workIds], log);
  const catalog = await buildCatalog({
    today,
    links,
    sources,
    titles: titles.filter((t): t is TmdbTitle => t !== null),
    tagged,
    worksById,
    findBooks: (queries) => findBooks(openLibrary, queries, log),
  });

  writeFileSync(`${CATALOG}.tmp`, JSON.stringify(catalog));
  renameSync(`${CATALOG}.tmp`, CATALOG);
  log(`\n${summarize(catalog)}\n\nSaved to ${CATALOG}`);
}

async function load(): Promise<void> {
  const { DATABASE_URL, SUPABASE_PROJECT_REF, SUPABASE_ACCESS_TOKEN } = process.env;
  if (!DATABASE_URL && !SUPABASE_PROJECT_REF) throw new Error('Set DATABASE_URL or SUPABASE_PROJECT_REF in .env.');
  const catalog: Catalog = JSON.parse(readFileSync(CATALOG, 'utf8'));
  const db = DATABASE_URL ? await connectPostgres(DATABASE_URL) : connectSupabase(SUPABASE_PROJECT_REF!, SUPABASE_ACCESS_TOKEN);
  const result = await loadCatalog(db, catalog).finally(() => db.close());
  log(`Database now holds ${result.books} books and ${result.titles} movies and shows.`);
  log(`${result.newAdaptations} new adaptations, ${result.statusChanges} status changes, ${result.toReview} titles waiting for a book to be picked.`);
}

const { positionals } = parseArgs({ allowPositionals: true });
const command = positionals[0];
try {
  if (command === 'build' || command === 'all') await build();
  if (command === 'load' || command === 'all') await load();
  if (!['build', 'load', 'all'].includes(command ?? '')) {
    log(HELP);
    if (command) process.exitCode = 1;
  }
} catch (error) {
  console.error(error instanceof Error ? `Import failed: ${error.message}` : error);
  process.exitCode = 1;
}
