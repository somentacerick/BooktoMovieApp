import type { Cache } from './cache.ts';
import { fetchJson, HttpError, mapPool, RateLimiter } from './http.ts';
import type { MediaType, TmdbTitle } from './types.ts';

const BASE = 'https://api.themoviedb.org/3';
const BASED_ON_BOOK = 818; // TMDB's "based on novel or book" keyword
const MAX_PAGES = 500; // TMDB serves no page past this one
const SOURCE_JOBS = new Set(['Novel', 'Book', 'Short Story', 'Author']);
const limiter = new RateLimiter(30);

async function get(path: string): Promise<any> {
  const token = process.env.TMDB_TOKEN;
  return fetchJson(BASE + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} }, limiter);
}

/** IDs of everything TMDB tags as based on a book. */
export async function fetchTagged(cache: Cache, mediaType: MediaType, maxAgeDays: number): Promise<number[]> {
  const key = `tagged:${mediaType}`;
  const cached = cache.get<number[]>(key, maxAgeDays);
  if (cached) return cached;
  // Sorting by a value that never changes keeps titles from slipping between pages.
  const sort = mediaType === 'movie' ? 'original_title.asc' : 'original_name.asc';
  const page = (n: number) => get(`/discover/${mediaType}?with_keywords=${BASED_ON_BOOK}&include_adult=false&sort_by=${sort}&page=${n}`);
  const first = await page(1);
  if (first.total_pages > MAX_PAGES) {
    throw new Error(`TMDB lists ${first.total_results} tagged ${mediaType} titles, more than it will page through. Split the query by year.`);
  }
  const rest = await mapPool(Array.from({ length: first.total_pages - 1 }, (_, i) => i + 2), 10, page);
  const ids = [...new Set([first, ...rest].flatMap((p) => p.results.map((r: { id: number }) => r.id)))] as number[];
  cache.set(key, ids);
  return ids;
}

/** Details for one title, or null when TMDB no longer has it. */
export async function fetchTitle(cache: Cache, mediaType: MediaType, id: number, today: string): Promise<TmdbTitle | null> {
  const key = `${mediaType}:${id}`;
  const cached = cache.get<TmdbTitle | null>(key, 30);
  if (cached === null) return null;
  if (cached) {
    // Unreleased titles change often, so they are read again daily.
    const upcoming = !cached.date || cached.date > today || !['Released', 'Ended', 'Canceled'].includes(cached.tmdbStatus);
    if (!upcoming || cache.get(key, 1)) return cached;
  }
  let title: TmdbTitle | null = null;
  try {
    const credits = mediaType === 'movie' ? 'credits' : 'aggregate_credits';
    title = toTitle(mediaType, await get(`/${mediaType}/${id}?append_to_response=${credits},external_ids`));
  } catch (error) {
    if (!(error instanceof HttpError && error.status === 404)) throw error;
  }
  cache.set(key, title);
  return title;
}

export function toTitle(mediaType: MediaType, raw: any): TmdbTitle {
  const movie = mediaType === 'movie';
  const credits = (movie ? raw.credits : raw.aggregate_credits) ?? { cast: [], crew: [] };
  const jobsOf = (person: any): string[] => (movie ? [person.job] : person.jobs.map((j: any) => j.job));
  const names = (people: any[]): string[] => [...new Set(people.map((p) => p.name as string))];
  return {
    mediaType,
    tmdbId: raw.id,
    title: movie ? raw.title : raw.name,
    originalTitle: movie ? raw.original_title : raw.original_name,
    overview: raw.overview || null,
    date: (movie ? raw.release_date : raw.first_air_date) || null,
    tmdbStatus: raw.status,
    posterPath: raw.poster_path ?? null,
    backdropPath: raw.backdrop_path ?? null,
    originalLanguage: raw.original_language ?? null,
    genres: raw.genres.map((g: any) => g.name),
    directors: names(movie ? credits.crew.filter((p: any) => p.job === 'Director') : raw.created_by),
    cast: credits.cast.slice(0, 10).map((p: any) => ({
      name: p.name,
      character: (movie ? p.character : p.roles?.[0]?.character) || null,
    })),
    sourceAuthors: names(credits.crew.filter((p: any) => jobsOf(p).some((job) => SOURCE_JOBS.has(job)))),
    runtime: movie ? raw.runtime || null : null,
    seasons: movie ? null : (raw.number_of_seasons ?? null),
    episodes: movie ? null : (raw.number_of_episodes ?? null),
    popularity: raw.popularity ?? 0,
    imdbId: raw.external_ids?.imdb_id || null,
    wikidataId: raw.external_ids?.wikidata_id || null,
    adult: Boolean(raw.adult || raw.softcore),
  };
}
