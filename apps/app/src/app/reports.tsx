import { Redirect, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { getBanned, getReports, useLoad, useMore } from '@/api';
import { Chip, ShowMore } from '@/components/controls';
import { Notice, Problem, useAction } from '@/components/form';
import { LiftBan, refreshReports, ReportCard, useReports } from '@/components/reports';
import { Screen } from '@/components/shell';
import { Empty, LoadFailed, Loading, PageTitle } from '@/components/states';
import { Heading, T } from '@/components/text';
import { longDate } from '@/format';
import { useSession } from '@/session';
import { color } from '@/theme';

/** Where moderators deal with reports. For anyone else this page doesn't exist. */
export default function Reports() {
  const { show } = useLocalSearchParams<{ show?: string }>();
  const { user, me, failed, retry } = useSession();
  const [done, setDone] = useState<{ text: string; on?: string }>();
  if (user === null) return <Redirect href={{ pathname: '/sign-in', params: { next: '/reports' } }} />;
  if (me === undefined) return <Screen>{failed ? <LoadFailed retry={retry} /> : <Loading />}</Screen>;
  if (!me?.is_moderator) return <Screen><PageTitle>Page not found</PageTitle><Empty title="This page doesn’t exist">Use the menu or the search box to find what you were looking for.</Empty></Screen>;

  const onDone = (text: string) => setDone({ text, on: show });
  return (
    <Screen>
      <PageTitle>Reports</PageTitle>
      <View style={{ width: '100%', maxWidth: 720, gap: 20 }}>
        <View style={{ gap: 6 }}>
          <Heading level={1}>Reports</Heading>
          <T style={{ color: color.muted }}>Only moderators can see this page.</T>
        </View>
        <View role="navigation" aria-label="Reports" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Chip label="Open" href="/reports" selected={show !== 'handled' && show !== 'banned'} />
          <Chip label="Handled" href="/reports?show=handled" selected={show === 'handled'} />
          <Chip label="Banned" href="/reports?show=banned" selected={show === 'banned'} />
        </View>
        {done && done.on === show && <Notice><T>{done.text}</T></Notice>}
        {show === 'banned' ? <Banned onDone={onDone} /> : <Cases key={show} handled={show === 'handled'} onDone={onDone} />}
      </View>
    </Screen>
  );
}

const NONE: never[] = [];

function Cases({ handled, onDone }: { handled: boolean; onDone: (what: string) => void }) {
  const { data, failed, retry } = useReports(handled);
  const { items, state, loadMore } = useMore(data?.items ?? NONE, async (offset, signal) => (await getReports(handled, offset, signal)).items);
  if (failed) return <LoadFailed retry={retry} />;
  if (!data) return <Loading />;
  if (!items.length) return handled ? <Empty title="Nothing handled yet">Reports you’ve dealt with are kept here.</Empty> : <Empty title="No open reports">When someone reports a review or a profile, it shows up here.</Empty>;
  return (
    <View style={{ gap: 16 }}>
      {items.map((item) => <ReportCard key={item.id} item={item} onDone={onDone} />)}
      {items.length < data.total && <ShowMore state={state} onPress={loadMore} />}
    </View>
  );
}

function Banned({ onDone }: { onDone: (what: string) => void }) {
  const { user } = useSession();
  const { data, failed, retry } = useLoad(`banned:${user?.id}`, (signal) => getBanned(signal));
  const { busy, problem, run } = useAction();
  if (failed) return <LoadFailed retry={retry} />;
  if (!data) return <Loading />;
  if (!data.length) return <Empty title="Nobody is banned">Ban someone from a report about them.</Empty>;
  return (
    <View style={{ gap: 12 }}>
      {data.map(({ id, username, banned_at }) => (
        <View key={id} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <T variant="strong">{username}</T>
            <T variant="small">Banned {longDate(banned_at.slice(0, 10))}</T>
          </View>
          <LiftBan id={id} username={username} disabled={busy} act={(action, what) => run(async () => { await action(); onDone(what); refreshReports(); })} />
        </View>
      ))}
      <Problem>{problem}</Problem>
    </View>
  );
}
