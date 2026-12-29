export type MediaType = 'movie' | 'tv';
export type AdaptationStatus = 'rumored' | 'confirmed' | 'in_production' | 'released' | 'canceled';

/** One "based on" link from Wikidata. */
export interface WikidataLink {
  workId: string;
  sourceId: string;
  mediaType: MediaType;
  tmdbId: number;
}

/** What Wikidata knows about the thing a film or show is based on. */
export interface WikidataSource {
  id: string;
  title: string | null;
  /** Other names to match on: the original title and labels in other languages. */
  altTitles: string[];
  authors: string[];
  types: string[];
  forms: string[];
  year: number | null;
  openLibraryIds: string[];
}

export interface TmdbTitle {
  mediaType: MediaType;
  tmdbId: number;
  title: string;
  originalTitle: string;
  overview: string | null;
  /** Release date for movies, first air date for TV. */
  date: string | null;
  tmdbStatus: string;
  posterPath: string | null;
  backdropPath: string | null;
  originalLanguage: string | null;
  genres: string[];
  /** Directors for movies, creators for TV. */
  directors: string[];
  cast: { name: string; character: string | null }[];
  /** People credited for the book the title is based on. */
  sourceAuthors: string[];
  runtime: number | null;
  seasons: number | null;
  episodes: number | null;
  popularity: number;
  imdbId: string | null;
  wikidataId: string | null;
  adult: boolean;
}

export interface OpenLibraryWork {
  key: string;
  title: string;
  authors: string[];
  coverId: number | null;
  year: number | null;
  editions: number;
}

export interface Book {
  /** Stable within one import: the Wikidata ID, else the Open Library ID. */
  ref: string;
  wikidataId: string | null;
  openLibraryId: string | null;
  title: string;
  authors: string[];
  year: number | null;
  coverId: number | null;
}

export interface Adaptation {
  bookRef: string;
  mediaType: MediaType;
  tmdbId: number;
  status: AdaptationStatus;
  /** Where the book-to-screen link came from. */
  linkSource: 'wikidata' | 'title_match';
}

/** A title TMDB says is based on a book, where the book still has to be picked by hand. */
export interface ReviewItem {
  mediaType: MediaType;
  tmdbId: number;
  reason: 'no_author_credited' | 'no_book_found' | 'title_differs';
  sourceAuthors: string[];
  suggestions: OpenLibraryWork[];
}

export interface Catalog {
  generatedAt: string;
  books: Book[];
  titles: TmdbTitle[];
  adaptations: Adaptation[];
  review: ReviewItem[];
}
