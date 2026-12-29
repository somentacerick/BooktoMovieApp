import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { getBook, useLoad, type BookDetails } from '@/api';
import { AdSlot } from '@/components/controls';
import { BookCover } from '@/components/cover';
import { Screen } from '@/components/shell';
import { Empty, LoadFailed, Loading, PageTitle } from '@/components/states';
import { ExternalLink, Heading, T } from '@/components/text';
import { TitleRow } from '@/components/titles';
import { count, names } from '@/format';
import { useLayout } from '@/theme';

export default function BookPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const number = /^\d{1,15}$/.test(id) ? Number(id) : null;
  const page = useLoad(`book:${number}`, async (signal) => (number ? getBook(number, signal) : null));
  return (
    <Screen aside={page.data && <AdSlot height={250} />}>
      {page.failed ? <LoadFailed retry={page.retry} />
        : page.data === undefined ? <Loading />
        : page.data === null ? <><PageTitle>Not found</PageTitle><Empty title="We can’t find that book">It may have been removed from the catalog. Try searching for it instead.</Empty></>
        : <Details book={page.data} />}
    </Screen>
  );
}

function Details({ book }: { book: BookDetails }) {
  const { wide, sidebar } = useLayout();
  const movies = book.titles.filter((title) => title.media_type === 'movie').length;
  const shows = book.titles.length - movies;
  return (
    <>
      <PageTitle>{book.title}</PageTitle>
      <View style={{ flexDirection: 'row', gap: wide ? 32 : 16 }}>
        <BookCover width={wide ? 176 : 112} title={book.title} coverId={book.cover_id} />
        <View style={{ flex: 1, minWidth: 0, gap: 8 }}>
          <T variant="small">Book</T>
          <Heading level={1} book>{book.title}</Heading>
          {book.authors.length > 0 && <T>by {names(book.authors, 3)}</T>}
          {book.first_published_year && <T variant="small">First published {book.first_published_year < 0 ? `${-book.first_published_year} BC` : book.first_published_year}</T>}
          {book.openlibrary_id && <ExternalLink href={`https://openlibrary.org/works/${book.openlibrary_id}`}>View on Open Library</ExternalLink>}
        </View>
      </View>
      {!sidebar && <AdSlot height={wide ? 90 : 64} />}
      <View role="region" aria-label="On screen">
        <Heading>On screen</Heading>
        <T variant="small">{[movies && count(movies, 'movie'), shows && count(shows, 'TV series', 'TV series')].filter(Boolean).join(' · ') || 'No adaptations listed.'}</T>
        {book.titles.map((title) => <TitleRow key={title.id} title={title} />)}
      </View>
    </>
  );
}
