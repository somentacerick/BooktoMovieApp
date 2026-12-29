import { Link, router, useLocalSearchParams, type Href } from 'expo-router';
import { Fragment, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { browseTitles, searchBooks, useLoad, type BrowseOptions, type MediaType, type Sort, type Status, type TitleCard } from '@/api';
import { AdSlot, Button, Chip, MediaSwitch } from '@/components/controls';
import { BookCover } from '@/components/cover';
import { SearchBox } from '@/components/search-box';
import { Screen } from '@/components/shell';
import { Empty, LoadFailed, Loading, PageTitle } from '@/components/states';
import { Heading, T } from '@/components/text';
import { TitleRow } from '@/components/titles';
import { bookHref, count, GENRES, names, STATUS_LABEL } from '@/format';
import { useLayout } from '@/theme';

const PAGE = 30;
const STATUSES: Status[] = ['released', 'in_production', 'confirmed', 'rumored', 'canceled'];
const SORTS = [['popular', 'Popular'], ['newest', 'Newest'], ['soon', 'Coming soon'], ['title', 'A to Z']] as const satisfies readonly (readonly [Sort, string])[];

type Params = { q?: string; media?: string; status?: string; genre?: string; sort?: string };

/** Addresses can be typed by hand, so anything unknown is ignored. */
function read(params: Params) {
  const q = params.q?.trim() || undefined;
  return {
    q,
    media: params.media === 'movie' || params.media === 'tv' ? (params.media as MediaType) : undefined,
    status: STATUSES.find((s) => s === params.status),
    genre: params.genre && Object.hasOwn(GENRES, params.genre) ? params.genre : undefined,
    sort: SORTS.find(([s]) => s === params.sort)?.[0] ?? 'popular',
  };
}

export default function Search() {
  const { wide, gutter } = useLayout();
  const chosen = read(useLocalSearchParams<Params>());
  const { q, media, status, genre, sort } = chosen;
  const options: BrowseOptions = { search: q, media, with_status: status, with_genres: genre ? GENRES[genre] : undefined, sort, page_size: PAGE };
  const key = JSON.stringify(options);
  const results = useLoad(`search:${key}`, (signal) => browseTitles(options, signal));
  const books = useLoad(`books:${q ?? ''}`, async (signal) => (q ? searchBooks(q, signal) : []));

  const link = (change: Partial<typeof chosen>): Href => {
    const next = { ...chosen, ...change };
    const params = Object.fromEntries(Object.entries({ ...next, sort: next.sort === 'popular' ? undefined : next.sort }).filter(([, v]) => v)) as Record<string, string>;
    return { pathname: '/search', params };
  };
  const heading = q ? `Results for “${q}”` : genre ?? (status ? STATUS_LABEL[status] : 'All adaptations');

  return (
    <Screen aside={<AdSlot height={250} />}>
      <PageTitle>{heading}</PageTitle>
      <View style={{ gap: 14 }}>
        {!wide && <SearchBox />}
        <View style={{ flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'center' : 'stretch', justifyContent: 'space-between', gap: 14 }}>
          <Heading level={1} style={{ flexShrink: 1 }}>{heading}</Heading>
          <MediaSwitch value={media} onChange={(value) => router.replace(link({ media: value }))} />
        </View>
        <ChipRow label="Status" gutter={gutter} wide={wide}>
          <Chip label="Any status" href={link({ status: undefined })} selected={!status} />
          {STATUSES.map((s) => <Chip key={s} label={STATUS_LABEL[s]} href={link({ status: s })} selected={status === s} />)}
        </ChipRow>
        <ChipRow label="Sort" gutter={gutter} wide={wide}>
          {SORTS.map(([value, label]) => <Chip key={value} label={label} href={link({ sort: value })} selected={sort === value} />)}
        </ChipRow>
        {genre && q && <View style={{ flexDirection: 'row' }}><Chip label={`Genre: ${genre} ✕`} href={link({ genre: undefined })} /></View>}
      </View>

      {!!books.data?.length && (
        <View role="region" aria-label="Books" style={{ gap: 12 }}>
          <Heading>Books</Heading>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -gutter }} contentContainerStyle={{ gap: 16, paddingHorizontal: gutter }}>
            {books.data.map((book) => (
              <Link key={book.id} href={bookHref(book.id)} asChild>
                <Pressable style={{ width: 104, gap: 6 }}>
                  <BookCover width={104} title={book.title} coverId={book.cover_id} decorative />
                  <View>
                    <T variant="strong" book numberOfLines={2}>{book.title}</T>
                    {book.authors.length > 0 && <T variant="small" numberOfLines={1}>{names(book.authors, 1)}</T>}
                    <T variant="small">{count(book.adaptation_count, 'adaptation')}</T>
                  </View>
                </Pressable>
              </Link>
            ))}
          </ScrollView>
        </View>
      )}

      {results.failed ? <LoadFailed retry={results.retry} />
        : !results.data ? <Loading />
        : results.data.total === 0 ? <Empty title="Nothing found">{q ? 'Check the spelling, or try the author’s name. Removing a filter can help too.' : 'No adaptations match these filters yet. Try removing one.'}</Empty>
        : <Results key={key} first={results.data} options={options} heading={!!books.data?.length} />}
    </Screen>
  );
}

function ChipRow({ label, gutter, wide, children }: { label: string; gutter: number; wide: boolean; children: React.ReactNode }) {
  if (wide) return <View role="group" aria-label={label} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} role="group" aria-label={label} style={{ marginHorizontal: -gutter, flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: gutter }}>
      {children}
    </ScrollView>
  );
}

/** The list itself, with a button for the next page. Starts over when the search changes. */
function Results({ first, options, heading }: { first: { total: number; items: TitleCard[] }; options: BrowseOptions; heading: boolean }) {
  const { sidebar } = useLayout();
  const [more, setMore] = useState<TitleCard[]>([]);
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const request = useRef<AbortController>(undefined);
  useEffect(() => () => request.current?.abort(), []);
  const items = [...first.items, ...more];

  async function loadMore() {
    const abort = (request.current = new AbortController());
    setState('loading');
    try {
      const next = await browseTitles({ ...options, page_offset: items.length }, abort.signal);
      const known = new Set(items.map((title) => title.id));
      setMore([...more, ...next.items.filter((title) => !known.has(title.id))]);
      setState('idle');
    } catch (error) {
      if (abort.signal.aborted) return;
      console.error(error);
      setState('failed');
    }
  }

  return (
    <View role="region" aria-label="Movies and TV">
      {heading && <Heading>Movies and TV</Heading>}
      <T variant="small" aria-live="polite">{count(first.total, 'movie or show', 'movies and shows')}</T>
      {items.map((title, i) => (
        <Fragment key={title.id}>
          <TitleRow title={title} />
          {!sidebar && i === 2 && items.length > 5 && <AdSlot height={64} style={{ marginVertical: 12 }} />}
        </Fragment>
      ))}
      {items.length < first.total && (
        <View style={{ paddingTop: 20, gap: 10 }}>
          {state === 'failed' && <T variant="small" role="alert" style={{ textAlign: 'center' }}>The next page didn’t load. Try again.</T>}
          <Button label={state === 'loading' ? 'Loading…' : 'Show more'} onPress={loadMore} disabled={state === 'loading'} />
        </View>
      )}
    </View>
  );
}
