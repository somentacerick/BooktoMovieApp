import { router } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { refresh } from '@/api';
import { AdSlot, Button } from '@/components/controls';
import { Screen } from '@/components/shell';
import { Empty, LoadFailed, Loading, PageTitle } from '@/components/states';
import { Heading, T } from '@/components/text';
import { ThreadList, useThreads } from '@/components/threads';
import { useNeedsAccount } from '@/session';
import { color, useLayout } from '@/theme';

export default function Discuss() {
  const { wide, sidebar } = useLayout();
  const needsAccount = useNeedsAccount('/new-thread');
  const { data, failed, retry } = useThreads();
  // What was fetched earlier in this visit shows at once, then the latest.
  useEffect(() => refresh('threads:'), []);
  return (
    <Screen aside={<AdSlot height={250} />}>
      <PageTitle>Discuss</PageTitle>
      <View style={{ width: '100%', maxWidth: 720, gap: 20 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ gap: 4 }}>
            <Heading level={1}>Discuss</Heading>
            <T style={{ color: color.muted }}>What people are talking about, latest first</T>
          </View>
          <Button label="Start a thread" tone="primary" onPress={() => needsAccount() && router.push('/new-thread')} />
        </View>
        {failed ? <LoadFailed retry={retry} />
          : !data ? <Loading />
          : data.total ? <ThreadList first={data} ad={!sidebar && <AdSlot height={wide ? 90 : 64} style={{ marginVertical: 10 }} />} />
          : <Empty title="No discussions yet">Start the first one about any movie or show.</Empty>}
      </View>
    </Screen>
  );
}
