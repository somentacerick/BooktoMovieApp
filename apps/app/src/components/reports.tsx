import { Link, useFocusEffect } from 'expo-router';
import { useCallback, type ReactNode } from 'react';
import { View } from 'react-native';
import { dismissReports, getReports, refresh, setBanned, setRemoved, useLoad, type ReportCase, type ReportReason } from '@/api';
import { count, longDate, titleHref } from '@/format';
import { useSession } from '@/session';
import { color } from '@/theme';
import { Badge, Button, ConfirmButton } from './controls';
import { Problem, useAction } from './form';
import { refreshPosts } from './reviews';
import { Stars } from './stars';
import { T } from './text';
import { threadHref } from './threads';

const REASON: Record<ReportReason, string> = {
  personal_info: 'Personal info',
  harassment: 'Harassment',
  creepy: 'Creepy',
  spam: 'Scam or spam',
  hate: 'Hate speech',
  spoiler: 'Unmarked spoiler',
  other: 'Something else',
};

const day = (time: string) => longDate(time.slice(0, 10));

/** Asks again each time the screen comes back, since new reports can arrive at any moment. */
export function useReports(handled: boolean) {
  const { user } = useSession();
  useFocusEffect(useCallback(() => refresh('reports:'), []));
  return useLoad(`reports:${handled}:${user?.id}`, (signal) => getReports(handled, 0, signal));
}

export function refreshReports() {
  refresh('reports:', 'banned:');
  refreshPosts();
}

const KIND = { profile: 'Profile', review: 'Review', thread: 'Thread', reply: 'Reply' };

/** One reported post or profile, and what can be done about it. */
export function ReportCard({ item, onDone }: { item: ReportCase; onDone: (what: string) => void }) {
  const { busy, problem, run } = useAction();
  const { person, post, reports, username, kind } = item;
  // The reports' copy of a thread starts with its title.
  const text = post && [kind === 'thread' && post.subject, post.body].filter(Boolean).join('\n\n');
  const open = item.handled_at === null;
  const act = (action: () => Promise<void>, what: string) => run(async () => {
    await action();
    onDone(what);
    refreshReports();
  });

  return (
    <View role="article" aria-label={`${username}’s ${kind}`} style={{ borderWidth: 1, borderColor: color.line, borderRadius: 12, padding: 16, gap: 14 }}>
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <Badge>{KIND[kind]}</Badge>
          {person && !person.is_banned
            ? <Link href={{ pathname: '/user/[name]', params: { name: username } }}><T variant="strong" style={{ color: color.accent }}>{username}</T></Link>
            : <T variant="strong">{username}</T>}
          {person?.is_banned && <Badge>Banned</Badge>}
          {post?.is_removed && <Badge>{`${KIND[kind]} removed`}</Badge>}
        </View>
        <T variant="small">
          {person ? [`Joined ${day(person.created_at)}`, person.removed > 0 && `${count(person.removed, 'post')} removed`].filter(Boolean).join(' · ') : 'Deleted their account'}
        </T>
      </View>

      <View style={{ padding: 14, gap: 8, borderRadius: 10, backgroundColor: color.soft }}>
        {post ? (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
              <Link href={titleHref(post.title)}><T variant="strong">{post.title.title}</T></Link>
              {post.stars !== null && <Stars value={post.stars} />}
              <T variant="small">{day(post.created_at)}</T>
            </View>
            {post.thread_id !== null && (
              <Link href={threadHref(post.thread_id)}><T variant="strong" style={{ color: color.accent }}>{kind === 'reply' ? `In “${post.subject}”` : post.subject}</T></Link>
            )}
            {post.body !== '' && <T>{post.body}</T>}
            {kind === 'review' && post.body === '' && <T variant="small">The text is gone. Only the stars are left.</T>}
            {post.has_spoilers && <T variant="small">Marked as having spoilers</T>}
          </>
        ) : kind !== 'profile' ? (
          <>
            <T>{reports[0]!.body}</T>
            <T variant="small">This is a copy. The {kind} has since been deleted.</T>
          </>
        ) : <T>{(person ? person.bio : reports[0]!.bio) || 'Nothing written on their profile.'}</T>}
      </View>

      <View style={{ gap: 10 }}>
        <T variant="strong">{count(reports.length, 'report')}</T>
        {reports.map((report) => (
          <View key={report.id} style={{ gap: 2 }}>
            <T>{REASON[report.reason]}{report.details !== '' && `: “${report.details}”`}</T>
            <T variant="small">{report.reporter ?? 'Someone who deleted their account'} · {day(report.created_at)}</T>
            {post && report.body !== text && <Before>{report.body || 'No text'}</Before>}
            {kind === 'profile' && person && report.username !== username && <Before>{`Username ${report.username}`}</Before>}
            {kind === 'profile' && person && report.bio !== person.bio && <Before>{report.bio || 'Nothing written on their profile'}</Before>}
          </View>
        ))}
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {open && <Button label="Dismiss" disabled={busy} onPress={() => act(() => dismissReports(reports.map((report) => report.id)), 'Dismissed. Nothing was changed.')} />}
        {post && kind !== 'profile' && (post.is_removed
          ? <Button label={`Put ${kind} back`} disabled={busy} onPress={() => act(() => setRemoved(kind, post.id, false), `${username}’s ${kind} is back.`)} />
          : <Button label={`Remove ${kind}`} disabled={busy} onPress={() => act(() => setRemoved(kind, post.id, true), `${username}’s ${kind} was removed. You can put it back under Handled.`)} />)}
        {person && !person.is_banned && !person.is_moderator && (
          <ConfirmButton label="Ban account" confirm={`Ban ${username}`} disabled={busy}
            question={`${username} won’t be able to sign in or post, and nobody will see their profile or anything they posted, including replies in threads they started. This also closes every open report about them. You can lift the ban later.`}
            onConfirm={() => act(() => setBanned(person.id, true), `${username} is banned. You can lift the ban under Banned.`)} />
        )}
        {person?.is_banned && <LiftBan id={person.id} username={username} disabled={busy} act={act} />}
      </View>
      <Problem>{problem}</Problem>
    </View>
  );
}

export function LiftBan({ id, username, disabled, act }: { id: string; username: string; disabled: boolean; act: (action: () => Promise<void>, what: string) => void }) {
  return <Button label="Lift ban" disabled={disabled} onPress={() => act(() => setBanned(id, false), `${username} can sign in again, and everyone can see what they posted.`)} />;
}

/** What a report was about, when it has been edited since. */
function Before({ children }: { children: ReactNode }) {
  return <T variant="small" style={{ paddingLeft: 10, borderLeftWidth: 2, borderLeftColor: color.line }}>Before they edited it: {children}</T>;
}
