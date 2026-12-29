import { Link, router } from 'expo-router';
import { Fragment, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { getThreads, RequestError, useLoad, useMore, type Loaded, type ThreadRow, type TitleDetails } from '@/api';
import { ago, count } from '@/format';
import { useNeedsAccount, useSession } from '@/session';
import { color } from '@/theme';
import { Badge, Button, ShowMore } from './controls';
import { Checkbox, Field, Problem, useAction } from './form';
import { LoadFailed, Loading } from './states';
import { Heading, T } from './text';

type Threads = { total: number; items: ThreadRow[] };
export type ThreadFilter = { titleId?: number; person?: string; main?: number };

export function useThreads({ titleId, person, main }: ThreadFilter = {}): Loaded<Threads> {
  const { user } = useSession();
  return useLoad(user === undefined ? null : `threads:${titleId}:${person}:${main}:${user?.id}`, (signal) => getThreads({ titleId, person, main }, 0, signal));
}

export const threadHref = (id: number) => ({ pathname: '/thread/[id]', params: { id: String(id) } }) as const;

/** The book and what was made from it, as a tag on a thread. */
export function About({ title }: { title: ThreadRow['title'] }) {
  return <Badge quiet={false}>{title.book_title.toLowerCase() === title.title.toLowerCase() ? title.title : `${title.book_title} → ${title.title}`}</Badge>;
}

/** Threads, latest activity first. `ad` goes after the third, or at the end of a shorter list. */
export function ThreadList({ first, filter = {}, ad }: { first: Threads; filter?: ThreadFilter; ad?: ReactNode }) {
  const { items, state, loadMore } = useMore(first.items, async (offset, signal) => (await getThreads(filter, offset, signal)).items);
  const adAfter = Math.min(3, items.length) - 1;
  return (
    <View>
      {items.map((thread, i) => (
        <Fragment key={thread.id}>
          <Link href={threadHref(thread.id)} asChild>
            <Pressable style={{ paddingVertical: 12, gap: 5, borderTopWidth: 1, borderTopColor: color.line }}>
              <T variant="strong" style={{ fontSize: 15, lineHeight: 21 }}>{thread.subject}</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                {!filter.titleId && !filter.main && <About title={thread.title} />}
                {thread.has_spoilers && <Badge>Spoilers</Badge>}
                {thread.is_removed && <Badge>Removed</Badge>}
                <T variant="small">{[!filter.person && `by ${thread.username}`, count(thread.replies, 'reply', 'replies'), thread.subthreads > 0 && count(thread.subthreads, 'subthread'), `active ${ago(thread.active_at)}`].filter(Boolean).join(' · ')}</T>
              </View>
            </Pressable>
          </Link>
          {i === adAfter && ad}
        </Fragment>
      ))}
      {items.length < first.total && <ShowMore state={state} onPress={loadMore} />}
    </View>
  );
}

/** The threads about one movie or show, on its page. */
export function ThreadSection({ title }: { title: TitleDetails }) {
  const needsAccount = useNeedsAccount();
  const threads = useThreads({ titleId: title.id });
  const { data } = threads;
  const start = () => needsAccount() && router.push({ pathname: '/new-thread', params: { title: String(title.id) } });
  return (
    <View role="region" aria-label="Discussions" style={{ gap: 14, maxWidth: 720 }}>
      <Heading>Discussions</Heading>
      {threads.failed ? <LoadFailed retry={threads.retry} /> : !data ? <Loading /> : (
        <>
          <Button label="Start a thread" onPress={start} style={{ alignSelf: 'flex-start' }} />
          {data.total > 0 ? <ThreadList first={data} filter={{ titleId: title.id }} />
            : <T style={{ color: color.muted }}>Nobody has started one yet. Ask a question or share a theory.</T>}
        </>
      )}
    </View>
  );
}

/** The subthreads of a thread, and the way to open another. */
export function Subthreads({ main, titleId, canOpen }: { main: number; titleId: number; canOpen: boolean }) {
  const needsAccount = useNeedsAccount();
  const { data, failed, retry } = useThreads({ main });
  if (failed) return <LoadFailed retry={retry} />;
  if (!data || (!data.total && !canOpen)) return null;
  const open = () => needsAccount() && router.push({ pathname: '/new-thread', params: { title: String(titleId), main: String(main) } });
  return (
    <View role="region" aria-label="Subthreads" style={{ gap: 10 }}>
      {data.total > 0 && <Heading>{count(data.total, 'subthread')}</Heading>}
      {data.total > 0 && <ThreadList first={data} filter={{ main }} />}
      {canOpen && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
          <Button label="Open a subthread" onPress={open} />
          <T variant="small">For a more specific topic</T>
        </View>
      )}
    </View>
  );
}

export interface Draft { subject: string; body: string; hasSpoilers: boolean }
const EMPTY: Draft = { subject: '', body: '', hasSpoilers: false };

const explain = (error: unknown) => (error instanceof RequestError && error.code === '42501'
  ? 'You can’t post here any more. Reload the page to see what changed.'
  : 'That didn’t work. Check your connection and try again.');

/** Writes or edits a thread, or a reply, which has no subject. Empties itself once saved. */
export function PostForm({ kind, start = EMPTY, label, action, save, onCancel }: { kind: 'thread' | 'reply'; start?: Draft; label: string; action: string; save: (draft: Draft) => Promise<void>; onCancel?: () => void }) {
  const { busy, problem, setProblem, run } = useAction(explain);
  const [draft, setDraft] = useState(start);
  const change = (part: Partial<Draft>) => {
    setDraft((old) => ({ ...old, ...part }));
    setProblem(null);
  };
  function submit() {
    if (kind === 'thread' && draft.subject.trim().length < 3) return setProblem('Give your thread a title of at least 3 characters.');
    if (kind === 'reply' && !draft.body.trim()) return setProblem('Write something first.');
    run(async () => {
      await save({ ...draft, subject: draft.subject.trim(), body: draft.body.trim() });
      setDraft(start);
    });
  }
  return (
    <View style={{ gap: 14 }}>
      {kind === 'thread' && <Field label="Title" value={draft.subject} onChangeText={(subject) => change({ subject })} maxLength={150} hint="Everyone sees this, so keep spoilers out of it" />}
      <Field label={label} value={draft.body} onChangeText={(body) => change({ body })} tall maxLength={5000} />
      <Checkbox label="Contains spoilers (hidden until tapped)" checked={draft.hasSpoilers} onChange={(hasSpoilers) => change({ hasSpoilers })} />
      <Problem>{problem}</Problem>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Button label={busy ? 'One moment…' : action} tone="primary" onPress={submit} disabled={busy} />
        {onCancel && <Button label="Cancel" onPress={onCancel} disabled={busy} />}
      </View>
    </View>
  );
}
