import type { AdaptationStatus, TmdbTitle } from './types.ts';

/**
 * Turns TMDB's status into the app's. TMDB can say "Released" before the
 * release date, so nothing counts as released until its date has passed.
 */
export function toStatus(title: Pick<TmdbTitle, 'mediaType' | 'tmdbStatus' | 'date'>, today: string): AdaptationStatus {
  const dateIsAhead = title.date !== null && title.date > today;
  const hasAired = title.date !== null && !dateIsAhead;

  if (title.mediaType === 'tv') {
    // "Canceled" on a show that aired means no more seasons; people can still watch it.
    if (hasAired) return 'released';
    switch (title.tmdbStatus) {
      case 'Canceled': return 'canceled';
      case 'Planned': return 'confirmed';
      case 'Ended': return dateIsAhead ? 'in_production' : 'released';
      default: return 'in_production';
    }
  }

  switch (title.tmdbStatus) {
    case 'Rumored': return 'rumored';
    case 'Planned': return 'confirmed';
    case 'Canceled': return 'canceled';
    case 'Released': return dateIsAhead ? 'in_production' : 'released';
    default: return 'in_production';
  }
}
