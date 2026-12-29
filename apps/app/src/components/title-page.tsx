import { Link, Redirect, useLocalSearchParams } from 'expo-router';
import { Pressable, View } from 'react-native';
import { getTitle, useLoad, type BookSummary, type MediaType, type TitleDetails } from '@/api';
import { bookHref, count, longDate, mediaLabel, names, runtime, titleHref, year } from '@/format';
import { color, useLayout } from '@/theme';
import { AdSlot, Badge, StatusBadge } from './controls';
import { BookCover, Poster } from './cover';
import { Icon } from './icon';
import { RatingBox, ReviewSection, useReviews } from './reviews';
import { Screen } from './shell';
import { Empty, LoadFailed, Loading, PageTitle } from './states';
import { ExternalLink, Heading, T } from './text';
import { ThreadSection } from './threads';
import { CardSection } from './titles';

/** The movie page and the show page. They share one address space, so /movie/5 sends you on if 5 is a show. */
export function TitlePage({ media }: { media: MediaType }) {
  const { id } = useLocalSearchParams<{ id: string }>();
  const number = /^\d{1,15}$/.test(id) ? Number(id) : null;
  const page = useLoad(`title:${number}`, async (signal) => (number ? getTitle(number, signal) : null));
  if (page.data && page.data.media_type !== media) return <Redirect href={titleHref(page.data)} />;
  return (
    <Screen aside={page.data && <AdSlot height={250} />}>
      {page.failed ? <LoadFailed retry={page.retry} />
        : page.data === undefined ? <Loading />
        : page.data === null ? <><PageTitle>Not found</PageTitle><Empty title="We can’t find that one">It may have been removed from the catalog. Try searching for it instead.</Empty></>
        : <Details title={page.data} />}
    </Screen>
  );
}

function Details({ title }: { title: TitleDetails }) {
  const { wide, sidebar, main } = useLayout();
  const book = title.books[0]!;
  const released = title.release_date && (title.status === 'released' ? year(title.release_date) : longDate(title.release_date));
  const cover = wide ? 176 : Math.min(150, Math.floor((main - 44) / 2));
  const others = title.books.slice(1);
  const reviews = useReviews(title.id);

  return (
    <>
      <PageTitle>{released ? `${title.title} (${year(title.release_date)})` : title.title}</PageTitle>
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: wide ? 32 : 20 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, alignSelf: wide ? 'flex-start' : 'center' }}>
          <Link href={bookHref(book.id)} asChild>
            <Pressable aria-label={`Book: ${book.title}`}><BookCover width={cover} title={book.title} coverId={book.cover_id} decorative /></Pressable>
          </Link>
          <Icon name="arrow" color={color.muted} />
          <Poster width={cover} title={title.title} path={title.poster_path} />
        </View>
        <View style={{ flex: wide ? 1 : undefined, minWidth: 0, gap: 14 }}>
          <View style={{ gap: 4 }}>
            <Heading level={1}>{title.title}</Heading>
            {title.original_title !== title.title && <T variant="small">Original title: {title.original_title}</T>}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <StatusBadge status={title.status} />
            <Badge>{mediaLabel(title.media_type)}</Badge>
            {released && <T variant="small">{released}</T>}
            {title.runtime_minutes ? <T variant="small">{runtime(title.runtime_minutes)}</T> : null}
            {title.status_source_url && <ExternalLink href={title.status_source_url}>Source</ExternalLink>}
          </View>
          <BookLine book={book} />
          {title.media_type === 'tv' && title.season_count ? (
            <View style={{ padding: 12, borderRadius: 12, backgroundColor: color.soft }}>
              <T variant="strong">{[count(title.season_count, 'season'), title.episode_count && count(title.episode_count, 'episode')].filter(Boolean).join(' · ')}</T>
            </View>
          ) : null}
          <RatingBox title={title} reviews={reviews} />
        </View>
      </View>

      {!sidebar && <AdSlot height={wide ? 90 : 64} />}

      <View style={{ gap: 20, maxWidth: 720 }}>
        <View style={{ gap: 6 }}>
          <Heading>About the {title.media_type === 'tv' ? 'show' : 'movie'}</Heading>
          <T>{title.overview || 'No description yet.'}</T>
        </View>
        <View style={{ gap: 8 }}>
          <Fact label={title.media_type === 'tv' ? 'Created by' : 'Directed by'} value={title.directors.join(', ')} />
          <Fact label="Starring" value={title.cast.slice(0, 8).map((c) => c.name).join(', ')} />
          <Fact label="Genres" value={title.genres.join(', ')} />
        </View>
      </View>

      <ReviewSection title={title} reviews={reviews} />
      <ThreadSection title={title} />

      {others.length > 0 && (
        <View role="region" aria-label="Also based on" style={{ gap: 12 }}>
          <Heading>Also based on</Heading>
          {others.map((other) => <BookLine key={other.id} book={other} />)}
        </View>
      )}
      {title.related.length > 0 && (
        <CardSection heading={title.books.length > 1 ? 'More from these books' : `More from ${book.title}`} rows={3} list={{ data: { items: title.related }, failed: false, retry: () => {} }} seeAll={bookHref(book.id)} />
      )}
    </>
  );
}

function BookLine({ book }: { book: BookSummary }) {
  return (
    <Link href={bookHref(book.id)} asChild>
      <Pressable style={{ gap: 1 }}>
        <T variant="small">Based on the book</T>
        <T variant="heading" book style={{ color: color.accent }}>{book.title}</T>
        <T variant="small">{[book.authors.length ? `by ${names(book.authors)}` : null, book.first_published_year].filter(Boolean).join(' · ')}</T>
      </Pressable>
    </Link>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <T variant="small" style={{ width: 84 }}>{label}</T>
      <T style={{ flex: 1, fontSize: 14, lineHeight: 20 }}>{value}</T>
    </View>
  );
}
