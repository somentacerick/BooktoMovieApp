import { Link, type Href } from 'expo-router';
import { Pressable, ScrollView, View } from 'react-native';
import type { Loaded, TitleCard } from '@/api';
import { cardNote, count, names, titleHref, year } from '@/format';
import { color, useLayout } from '@/theme';
import { StatusBadge } from './controls';
import { BookCover, Poster } from './cover';
import { LoadFailed } from './states';
import { Heading, T } from './text';

const GAP = 20;

/** The book and what was made from it, side by side. */
export function Pair({ title, width }: { title: TitleCard; width: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 4 }}>
      <BookCover width={width} title={title.book_title} coverId={title.book_cover_id} decorative />
      <Poster width={width} title={title.title} path={title.poster_path} decorative />
    </View>
  );
}

const sameName = (title: TitleCard) => title.book_title.toLowerCase() === title.title.toLowerCase();

function Card({ title, width }: { title: TitleCard; width: number }) {
  return (
    <Link href={titleHref(title)} asChild>
      <Pressable style={{ width, gap: 6 }}>
        <Pair title={title} width={(width - 4) / 2} />
        <View style={{ gap: 1 }}>
          <T variant="strong" numberOfLines={2}>{title.title}</T>
          {!sameName(title) && <T variant="small" numberOfLines={1}>from <T variant="small" book>{title.book_title}</T></T>}
          <T variant="small">{cardNote(title)}</T>
        </View>
      </Pressable>
    </Link>
  );
}

function CardSkeleton({ width }: { width: number }) {
  return <View style={{ width, height: ((width - 4) / 2) * 1.5 + 62, borderRadius: 6, backgroundColor: color.soft }} />;
}

/** A titled group of cards: a sideways list on phones, a grid on wider screens. */
export function CardSection({ heading, note, seeAll, list, rows = 1 }: { heading: string; note?: string; seeAll?: Href; list: Loaded<{ items: TitleCard[] }>; rows?: number }) {
  const { wide, gutter, main } = useLayout();
  const columns = Math.max(3, Math.floor((main + GAP) / (190 + GAP)));
  const width = wide ? Math.floor((main - GAP * (columns - 1)) / columns) : 148;
  const items = list.data?.items.slice(0, wide ? columns * rows : 12);
  if (items?.length === 0) return null;

  const cards = items?.map((title) => <Card key={title.id} title={title} width={width} />)
    ?? Array.from({ length: wide ? columns * rows : 3 }, (_, i) => <CardSkeleton key={i} width={width} />);
  return (
    <View role="region" aria-label={heading} style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Heading>{heading}</Heading>
          {note && <T variant="small">{note}</T>}
        </View>
        {seeAll && <Link href={seeAll} aria-label={`See all: ${heading}`} style={{ paddingVertical: 4 }}><T variant="strong" style={{ color: color.accent }}>See all</T></Link>}
      </View>
      {list.failed ? <LoadFailed retry={list.retry} />
        : wide ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: GAP, rowGap: 24 }}>{cards}</View>
        : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -gutter }} contentContainerStyle={{ gap: 14, paddingHorizontal: gutter }}>
            {cards}
          </ScrollView>
        )}
    </View>
  );
}

function details(title: TitleCard) {
  const by = title.book_authors.length ? `by ${names(title.book_authors)}` : null;
  const made = title.media_type === 'tv'
    ? ['TV series', title.season_count ? count(title.season_count, 'season') : null]
    : [title.directors.length ? `directed by ${names(title.directors)}` : null];
  return [by, ...made].filter(Boolean).join(' · ');
}

/** One line of a results list: "Book → Movie (year)". */
export function TitleRow({ title }: { title: TitleCard }) {
  const { wide } = useLayout();
  const released = year(title.release_date);
  return (
    <Link href={titleHref(title)} asChild>
      <Pressable style={{ flexDirection: 'row', gap: 14, alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: color.line }}>
        <Pair title={title} width={wide ? 56 : 44} />
        <View style={{ flex: 1, gap: 3, minWidth: 0 }}>
          <T variant="strong" style={{ fontSize: 15, lineHeight: 21 }}>
            <T variant="strong" book style={{ fontSize: 15, lineHeight: 21 }}>{title.book_title}</T> → {title.title}{released && ` (${released})`}
          </T>
          <T variant="small" numberOfLines={2}>{details(title)}</T>
          <View style={{ flexDirection: 'row' }}><StatusBadge status={title.status} /></View>
        </View>
      </Pressable>
    </Link>
  );
}
