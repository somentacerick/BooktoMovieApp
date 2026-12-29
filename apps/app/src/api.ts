import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { auth } from './auth';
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

/** Someone's opinion of a movie or show. A plain rating has no text. */
export interface Review {
  id: number;
  stars: number;
  body: string;
  has_spoilers: boolean;
  created_at: string;
}
export interface OwnReview extends Review {
  /** Taken down by a moderator. Only its writer still gets it. */
  is_removed: boolean;
}
export interface OthersReview extends Review {
  user_id: string;
  username: string;
}

export interface TitleReviews {
  rating: { average: number | null; count: number };
  /** Whether it can be rated yet, which is once it's out. */
  is_open: boolean;
  mine: OwnReview | null;
  /** How many people other than the visitor wrote something. */
  total: number;
  items: OthersReview[];
}

export interface Me {
  username: string;
  bio: string;
  /** May open the reports page. The database checks again on every action. */
  is_moderator: boolean;
}

export interface Profile {
  id: string;
  username: string;
  bio: string;
  created_at: string;
  is_me: boolean;
  /** Blocked by the visitor. */
  is_blocked: boolean;
  total: number;
  written: number;
  items: (OwnReview & { title: TitleCard })[];
}

export type ReportReason = 'personal_info' | 'harassment' | 'creepy' | 'spam' | 'hate' | 'spoiler' | 'other';

/** One review or profile that was reported, by one or more people. */
export interface ReportCase {
  id: number;
  is_review: boolean;
  username: string;
  handled_at: string | null;
  /** Null once they deleted their account. */
  person: { id: string; bio: string; created_at: string; is_banned: boolean; is_moderator: boolean; removed: number } | null;
  /** As it is now. Null for a report about a profile, or once its writer deleted it. */
  review: (OwnReview & { title: { id: number; media_type: MediaType; title: string } }) | null;
  /** Each with a copy of what it was about at the time. */
  reports: { id: number; reason: ReportReason; details: string; created_at: string; reporter: string | null; username: string; bio: string; body: string | null }[];
}

/** A request the database turned down. `code` is Postgres's, such as 23505 for a name that is taken. */
export class RequestError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

/** Calls one of the database functions in supabase/migrations. */
async function call<T>(name: string, args: object, signal?: AbortSignal, token?: string): Promise<T> {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify(args),
    signal,
  });
  const text = await response.text();
  if (!response.ok) {
    let code: string | undefined;
    try { code = JSON.parse(text).code; } catch { /* Not from the database. */ }
    throw new RequestError(`${name} failed with ${response.status}: ${text}`, code);
  }
  return (text ? JSON.parse(text) : undefined) as T;
}

/** The same, as the signed-in person if there is one. */
async function callAsMe<T>(name: string, args: object = {}, signal?: AbortSignal): Promise<T> {
  const { data } = await auth.getSession();
  return call(name, args, signal, data.session?.access_token);
}

export const browseTitles = (options: BrowseOptions, signal?: AbortSignal) =>
  call<{ total: number; items: TitleCard[] }>('browse_titles', options, signal);
export const searchBooks = (search: string, signal?: AbortSignal) =>
  call<(BookSummary & { adaptation_count: number })[]>('search_books', { search }, signal);
export const getTitle = (id: number, signal?: AbortSignal) => call<TitleDetails | null>('get_title', { title_id: id }, signal);
export const getBook = (id: number, signal?: AbortSignal) => call<BookDetails | null>('get_book', { wanted_id: id }, signal);

export const getMe = (signal?: AbortSignal) => callAsMe<Me | null>('get_me', {}, signal);
export const saveProfile = (me: Pick<Me, 'username' | 'bio'>) => callAsMe<void>('save_profile', { new_username: me.username, new_bio: me.bio });
export const deleteAccount = () => callAsMe<void>('delete_account');
export const getReviews = (titleId: number, offset = 0, signal?: AbortSignal) =>
  callAsMe<TitleReviews>('get_reviews', { title_id: titleId, page_offset: offset }, signal);
/** Leave the text out to change only the stars. */
export const saveReview = (titleId: number, stars: number, text?: { body: string; hasSpoilers: boolean }) =>
  callAsMe<void>('save_review', { title_id: titleId, new_stars: stars, ...(text && { new_body: text.body, new_has_spoilers: text.hasSpoilers }) });
export const deleteReview = (titleId: number) => callAsMe<void>('delete_review', { title_id: titleId });
export const getProfile = (username: string, offset = 0, signal?: AbortSignal) =>
  callAsMe<Profile | null>('get_profile', { wanted: username, page_offset: offset }, signal);
export const getBlocked = (signal?: AbortSignal) => callAsMe<{ id: string; username: string | null }[]>('get_blocked', {}, signal);
export const blockUser = (id: string) => callAsMe<void>('block_user', { person: id });
export const unblockUser = (id: string) => callAsMe<void>('unblock_user', { person: id });
export const reportUser = (id: string, reviewId: number | null, reason: string, details: string) =>
  callAsMe<void>('report_user', { person: id, reported_review: reviewId, why: reason, more: details });

// For moderators only.
export const getReports = (handled: boolean, offset = 0, signal?: AbortSignal) =>
  callAsMe<{ total: number; items: ReportCase[] }>('get_reports', { handled, page_offset: offset }, signal);
export const dismissReports = (ids: number[]) => callAsMe<void>('dismiss_reports', { report_ids: ids });
export const setReviewRemoved = (id: number, removed: boolean) => callAsMe<void>('set_review_removed', { review: id, removed });
export const setBanned = (id: string, banned: boolean) => callAsMe<void>('set_banned', { person: id, banned });
export const getBanned = (signal?: AbortSignal) => callAsMe<{ id: string; username: string; banned_at: string }[]>('get_banned', {}, signal);

export type Loaded<T> = { data?: T; failed: boolean; retry: () => void };

/**
 * Answers already fetched in this visit, so going back is instant. `stale`
 * goes up when an answer is out of date; it stays on screen until the new one
 * arrives.
 */
const cache = new Map<string, { data: unknown; stale: number }>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const tell = () => listeners.forEach((listener) => listener());

/** Fetches again everything whose key starts with one of these, now or when next shown. */
export function refresh(...prefixes: string[]) {
  for (const [key, entry] of cache) {
    if (prefixes.some((prefix) => key.startsWith(prefix))) cache.set(key, { data: entry.data, stale: entry.stale + 1 });
  }
  tell();
}

/** Loads something for a screen. `key` must change whenever `load` would ask for something else. Null waits. */
export function useLoad<T>(key: string | null, load: (signal: AbortSignal) => Promise<T>): Loaded<T> {
  const entry = useSyncExternalStore(subscribe, () => (key === null ? undefined : cache.get(key)));
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const stale = entry?.stale ?? -1;

  useEffect(() => {
    if (key === null || stale === 0) return;
    const abort = new AbortController();
    load(abort.signal).then(
      (data) => {
        if (abort.signal.aborted) return;
        cache.set(key, { data, stale: 0 });
        tell();
      },
      (error) => {
        if (abort.signal.aborted) return;
        console.error(error);
        setFailed(key);
      },
    );
    return () => abort.abort();
    // `load` is a new function on every render; `key` says when it matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, stale, attempt]);

  const retry = useCallback(() => {
    setFailed(null);
    setAttempt((n) => n + 1);
  }, []);
  return { data: entry?.data as T | undefined, failed: !entry && key !== null && failed === key, retry };
}

/** The pages of a list after the first. Starts over when the first page changes. */
export function useMore<T extends { id: number }>(first: T[], load: (offset: number, signal: AbortSignal) => Promise<T[]>) {
  const [more, setMore] = useState<{ after: T[]; items: T[] }>({ after: first, items: [] });
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const request = useRef<AbortController>(undefined);
  useEffect(() => () => {
    request.current?.abort();
    setState('idle');
  }, [first]);
  const items = more.after === first ? [...first, ...more.items] : first;

  async function loadMore() {
    const abort = (request.current = new AbortController());
    setState('loading');
    try {
      const next = await load(items.length, abort.signal);
      if (abort.signal.aborted) return;
      const known = new Set(items.map((item) => item.id));
      setMore({ after: first, items: [...items.slice(first.length), ...next.filter((item) => !known.has(item.id))] });
      setState('idle');
    } catch (error) {
      if (abort.signal.aborted) return;
      console.error(error);
      setState('failed');
    }
  }
  return { items, state, loadMore };
}
