import { useCallback, useEffect, useState } from 'react';
import { SUPABASE_KEY, SUPABASE_URL } from './config';

export type MediaType = 'movie' | 'tv';
export type Status = 'rumored' | 'confirmed' | 'in_production' | 'released' | 'canceled';
export type Sort = 'popular' | 'newest' | 'title' | 'soon' | 'upcoming' | 'recent';

/** A movie or show in a list, with the book it comes from. */
export interface TitleCard {
  id: number;
  media_type: MediaType;
  title: string;
  release_date: string | null;
  poster_path: string | null;
  genres: string[];
  directors: string[];
  season_count: number | null;
  status: Status;
  book_count: number;
  book_id: number;
  book_title: string;
  book_authors: string[];
  book_cover_id: number | null;
}

export interface BookSummary {
  id: number;
  title: string;
  authors: string[];
  first_published_year: number | null;
  cover_id: number | null;
}

export interface TitleDetails {
  id: number;
  media_type: MediaType;
  tmdb_id: number;
  imdb_id: string | null;
  title: string;
  original_title: string;
  overview: string | null;
  release_date: string | null;
  tmdb_status: string;
  poster_path: string | null;
  genres: string[];
  directors: string[];
  cast: { name: string; character: string | null }[];
  runtime_minutes: number | null;
  season_count: number | null;
  episode_count: number | null;
  status: Status;
  status_source_url: string | null;
  books: BookSummary[];
  related: TitleCard[];
}

export interface BookDetails extends BookSummary {
  openlibrary_id: string | null;
  titles: TitleCard[];
}

export interface BrowseOptions {
  search?: string;
  media?: MediaType;
  with_status?: Status;
  with_genres?: string[];
  sort?: Sort;
  page_size?: number;
  page_offset?: number;
}

/** Calls one of the database functions in supabase/migrations. */
async function call<T>(name: string, args: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
    signal,
  });
  if (!response.ok) throw new Error(`${name} failed with ${response.status}: ${await response.text()}`);
  return response.json();
}

export const browseTitles = (options: BrowseOptions, signal?: AbortSignal) =>
  call<{ total: number; items: TitleCard[] }>('browse_titles', options, signal);
export const searchBooks = (search: string, signal?: AbortSignal) =>
  call<(BookSummary & { adaptation_count: number })[]>('search_books', { search }, signal);
export const getTitle = (id: number, signal?: AbortSignal) => call<TitleDetails | null>('get_title', { title_id: id }, signal);
export const getBook = (id: number, signal?: AbortSignal) => call<BookDetails | null>('get_book', { wanted_id: id }, signal);

export type Loaded<T> = { data?: T; failed: boolean; retry: () => void };

/** Answers already fetched in this visit, so going back is instant. */
const cache = new Map<string, unknown>();

/** Loads something for a screen. `key` must change whenever `load` would ask for something else. */
export function useLoad<T>(key: string, load: (signal: AbortSignal) => Promise<T>): Loaded<T> {
  const [state, setState] = useState<{ key: string; data?: T; failed: boolean }>({ key: '', failed: false });
  const [attempt, setAttempt] = useState(0);
  const cached = cache.get(key) as T | undefined;

  useEffect(() => {
    if (cache.has(key)) return;
    const abort = new AbortController();
    load(abort.signal).then(
      (data) => {
        cache.set(key, data);
        if (!abort.signal.aborted) setState({ key, data, failed: false });
      },
      (error) => {
        if (abort.signal.aborted) return;
        console.error(error);
        setState({ key, failed: true });
      },
    );
    return () => abort.abort();
    // `load` is a new function on every render; `key` says when it matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);

  const retry = useCallback(() => {
    setState({ key: '', failed: false });
    setAttempt((n) => n + 1);
  }, []);
  const current = state.key === key ? state : undefined;
  return { data: cached ?? current?.data, failed: current?.failed ?? false, retry };
}
