import type { MediaType, Status, TitleCard } from './api';

export const STATUS_LABEL: Record<Status, string> = {
  released: 'Released',
  in_production: 'In production',
  confirmed: 'Confirmed',
  rumored: 'Rumored',
  canceled: 'Canceled',
};

/** What the genre tiles mean in TMDB's genres, which differ between movies and TV. */
export const GENRES: Record<string, string[]> = {
  Fantasy: ['Fantasy', 'Sci-Fi & Fantasy'],
  'Sci-fi': ['Science Fiction', 'Sci-Fi & Fantasy'],
  Romance: ['Romance'],
  Thriller: ['Thriller'],
  Mystery: ['Mystery'],
  Crime: ['Crime'],
  Horror: ['Horror'],
  Adventure: ['Adventure', 'Action & Adventure'],
  Comedy: ['Comedy'],
  History: ['History'],
  'War & politics': ['War', 'War & Politics'],
  Family: ['Family', 'Kids'],
};

export const year = (date: string | null) => date?.slice(0, 4) ?? null;

/** Dates are plain days, so they are read in UTC to avoid slipping to the day before. */
export function longDate(date: string, withYear = true) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', {
    timeZone: 'UTC', month: 'short', day: 'numeric', ...(withYear && { year: 'numeric' }),
  });
}

/** How long ago something was posted. */
export function ago(time: string) {
  const minutes = Math.floor((Date.now() - Date.parse(time)) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h ago`;
  if (minutes < 7 * 24 * 60) return `${Math.floor(minutes / (24 * 60))}d ago`;
  return `on ${longDate(time.slice(0, 10))}`;
}

export function runtime(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours && `${hours}h`, rest && `${rest}m`].filter(Boolean).join(' ');
}

export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

export function names(list: string[], max = 2) {
  if (list.length <= max) return list.join(' and ');
  return `${list.slice(0, max).join(', ')} and ${list.length - max} more`;
}

export const mediaLabel = (media: MediaType) => (media === 'tv' ? 'TV series' : 'Movie');

export const titleHref = (title: { id: number; media_type: MediaType }) =>
  title.media_type === 'tv'
    ? ({ pathname: '/show/[id]', params: { id: String(title.id) } } as const)
    : ({ pathname: '/movie/[id]', params: { id: String(title.id) } } as const);

export const bookHref = (id: number) => ({ pathname: '/book/[id]', params: { id: String(id) } }) as const;

/** The line under a card: when it is out, or how far along it is. */
export function cardNote(title: TitleCard) {
  const kind = title.media_type === 'tv' ? 'TV' : 'Movie';
  if (title.status === 'released') return [kind, year(title.release_date)].filter(Boolean).join(' · ');
  if (title.release_date) return `${kind} · ${longDate(title.release_date)}`;
  return `${kind} · ${STATUS_LABEL[title.status]}`;
}
