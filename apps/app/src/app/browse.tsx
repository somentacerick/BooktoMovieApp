import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { browseTitles, useLoad, type MediaType, type Status } from '@/api';
import { AdSlot, Chip, MediaSwitch } from '@/components/controls';
import { SearchBox } from '@/components/search-box';
import { Screen } from '@/components/shell';
import { PageTitle } from '@/components/states';
import { Heading, T } from '@/components/text';
import { CardSection } from '@/components/titles';
import { GENRES, STATUS_LABEL } from '@/format';
import { color, useLayout } from '@/theme';

const STATUSES: Status[] = ['released', 'in_production', 'confirmed', 'rumored'];

export default function Browse() {
  const { wide, sidebar, main } = useLayout();
  const [media, setMedia] = useState<MediaType>();
  const only = media ? { media } : {};
  const popular = useLoad(`home:popular:${media}`, (signal) => browseTitles({ media, page_size: 12 }, signal));
  const recent = useLoad(`home:recent:${media}`, (signal) => browseTitles({ media, sort: 'recent', page_size: 12 }, signal));
  const columns = main >= 760 ? 4 : main >= 520 ? 3 : 2;

  return (
    <Screen aside={<AdSlot height={250} />}>
      <PageTitle>Browse</PageTitle>
      <View style={{ gap: 14 }}>
        <View style={{ flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'center' : 'stretch', justifyContent: 'space-between', gap: 14 }}>
          <Heading level={1}>Browse</Heading>
          {!wide && <SearchBox />}
          <MediaSwitch value={media} onChange={setMedia} />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {STATUSES.map((status) => <Chip key={status} label={STATUS_LABEL[status]} href={{ pathname: '/search', params: { status, ...only } }} />)}
        </View>
      </View>
      <View role="region" aria-label="Browse by genre" style={{ gap: 12 }}>
        <Heading>Browse by genre</Heading>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {Object.keys(GENRES).map((genre) => (
            <Link key={genre} href={{ pathname: '/search', params: { genre, ...only } }} asChild>
              <Pressable style={{ width: Math.floor((main - 8 * (columns - 1)) / columns), paddingVertical: 14, paddingHorizontal: 12, borderRadius: 10, backgroundColor: color.soft }}>
                <T variant="strong">{genre}</T>
              </Pressable>
            </Link>
          ))}
        </View>
      </View>
      <CardSection heading="Popular now" note="What people are looking up on TMDB" list={popular} seeAll={{ pathname: '/search', params: only }} />
      {!sidebar && <AdSlot height={wide ? 90 : 64} />}
      <CardSection heading="New releases" note="Out in the last few months" list={recent} seeAll={{ pathname: '/search', params: { sort: 'newest', status: 'released', ...only } }} />
    </Screen>
  );
}
