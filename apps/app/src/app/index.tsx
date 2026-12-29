import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { browseTitles, useLoad, type MediaType } from '@/api';
import { AdSlot, MediaSwitch } from '@/components/controls';
import { SearchBox } from '@/components/search-box';
import { Screen } from '@/components/shell';
import { PageTitle } from '@/components/states';
import { Heading, T } from '@/components/text';
import { CardSection } from '@/components/titles';
import { STATUS_LABEL, titleHref } from '@/format';
import { color, useLayout } from '@/theme';

export default function Home() {
  const { wide, sidebar } = useLayout();
  const [media, setMedia] = useState<MediaType>();
  const popular = useLoad(`home:popular:${media}`, (signal) => browseTitles({ media, page_size: 12 }, signal));
  const upcoming = useLoad(`home:upcoming:${media}`, (signal) => browseTitles({ media, sort: 'upcoming', page_size: 12 }, signal));
  const recent = useLoad(`home:recent:${media}`, (signal) => browseTitles({ media, sort: 'recent', page_size: 12 }, signal));

  return (
    <Screen aside={<><Rumors media={media} /><AdSlot height={250} /></>}>
      <PageTitle />
      <View style={{ flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'center' : 'stretch', justifyContent: 'space-between', gap: 14 }}>
        <Heading level={1}>Books on screen</Heading>
        {!wide && <SearchBox />}
        <MediaSwitch value={media} onChange={setMedia} />
      </View>
      <CardSection heading="Coming soon" note="The most anticipated adaptations with a release date" list={upcoming} seeAll={{ pathname: '/search', params: { sort: 'soon', ...(media && { media }) } }} />
      <AdSlot />
      <CardSection heading="Just released" note="Out in the last few months" list={recent} seeAll={{ pathname: '/search', params: { sort: 'newest', status: 'released', ...(media && { media }) } }} />
      <CardSection heading="Popular now" note="What people are looking up on TMDB" list={popular} rows={2} seeAll={{ pathname: '/search', params: media ? { media } : {} }} />
      {!sidebar && <Rumors media={media} />}
    </Screen>
  );
}

function Rumors({ media }: { media?: MediaType }) {
  const rumored = useLoad(`home:rumors:${media}`, (signal) => browseTitles({ media, with_status: 'rumored', page_size: 5 }, signal));
  const confirmed = useLoad(`home:confirmed:${media}`, (signal) => browseTitles({ media, with_status: 'confirmed', page_size: 3 }, signal));
  const items = [...(rumored.data?.items ?? []), ...(confirmed.data?.items ?? [])];
  if (!items.length) return null;
  return (
    <View role="region" aria-label="Rumored and confirmed" style={{ borderWidth: 1, borderColor: color.line, borderRadius: 12, padding: 16, gap: 4 }}>
      <Heading style={{ fontSize: 16 }}>Rumored and confirmed</Heading>
      {items.map((title) => (
        <Link key={title.id} href={titleHref(title)} asChild>
          <Pressable style={{ paddingVertical: 6 }}>
            <T variant="strong">{title.title}</T>
            <T variant="small">{title.media_type === 'tv' ? 'TV' : 'Movie'} · {STATUS_LABEL[title.status]}</T>
          </Pressable>
        </Link>
      ))}
    </View>
  );
}
