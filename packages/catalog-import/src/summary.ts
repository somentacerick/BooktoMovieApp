import type { Catalog, MediaType } from './types.ts';

const percent = (part: number, whole: number) => `${whole ? Math.round((100 * part) / whole) : 0}%`;

function tally<T>(items: T[], key: (item: T) => string): string {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([name, n]) => `${name} ${n}`).join(', ');
}

export function summarize(catalog: Catalog): string {
  const { books, adaptations, review } = catalog;
  const of = (mediaType: MediaType) => adaptations.filter((a) => a.mediaType === mediaType);
  const linkedTitles = new Set(adaptations.map((a) => `${a.mediaType}:${a.tmdbId}`));
  const linked = catalog.titles.filter((t) => linkedTitles.has(`${t.mediaType}:${t.tmdbId}`));
  return [
    `Books: ${books.length} (${percent(books.filter((b) => b.coverId).length, books.length)} with a cover)`,
    `Titles: ${linked.length} (${percent(linked.filter((t) => t.posterPath).length, linked.length)} with a poster)`,
    `Adaptations: ${adaptations.length} (${of('movie').length} movies, ${of('tv').length} TV)`,
    `  Movie status: ${tally(of('movie'), (a) => a.status)}`,
    `  TV status: ${tally(of('tv'), (a) => a.status)}`,
    `  Link found by: ${tally(adaptations, (a) => a.linkSource)}`,
    `Waiting for a book to be picked: ${review.length} (${tally(review, (r) => r.reason)})`,
  ].join('\n');
}
