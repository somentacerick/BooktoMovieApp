import { Link, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { addReply, deleteReply, deleteThread, editReply, editThread, getThread, refresh, useLoad, useMore, type Reply, type Thread } from '@/api';
import { AdSlot, Button, ConfirmButton, ShowMore } from '@/components/controls';
import { Notice, Problem, useAction } from '@/components/form';
import { PostText, ReportLink } from '@/components/reviews';
import { Screen } from '@/components/shell';
import { Empty, LoadFailed, Loading, PageTitle } from '@/components/states';
import { Heading, T } from '@/components/text';
import { About, PostForm, Subthreads, threadHref } from '@/components/threads';
import { ago, count, titleHref } from '@/format';
import { useNeedsAccount, useSession } from '@/session';
import { color, useLayout } from '@/theme';

export default function ThreadPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const number = /^\d{1,15}$/.test(id) ? Number(id) : null;
  const { user } = useSession();
  const page = useLoad(user === undefined ? null : `thread:${number}:${user?.id}`, async (signal) => (number ? getThread(number, 0, signal) : null));
  // Others may have replied since it was last open.
  useEffect(() => refresh(`thread:${number}:`, `threads:undefined:undefined:${number}:`), [number]);
  return (
    <Screen aside={page.data && <AdSlot height={250} />}>
      {page.failed ? <LoadFailed retry={page.retry} />
        : page.data === undefined ? <Loading />
        : page.data === null ? <><PageTitle>Not found</PageTitle><Empty title="This thread isn’t here">It may have been deleted, or it isn’t available to you.</Empty></>
        : <Conversation key={user?.id} thread={page.data} />}
    </Screen>
  );
}

const group = (reply: Reply) => reply.parent_id ?? reply.id;

function Conversation({ thread }: { thread: Thread }) {
  const { wide, sidebar } = useLayout();
  const { user, me } = useSession();
  const needsAccount = useNeedsAccount();
  const { busy, problem, run } = useAction();
  const [editing, setEditing] = useState(false);
  /** The reply being answered. */
  const [answering, setAnswering] = useState<number>();
  // What the visitor wrote, changed or deleted (null) since the page loaded, so
  // it shows in its place without fetching every page of replies again.
  const [changes, setChanges] = useState<ReadonlyMap<number, Reply | null>>(new Map());
  const deleted = [...changes.values()].filter((reply) => reply === null).length;
  const { items, state, loadMore } = useMore(thread.items, async (offset, signal) => (await getThread(thread.id, offset - deleted, signal))?.items ?? []);

  const known = new Set(items.map((reply) => reply.id));
  const added = [...changes].filter(([id, reply]) => reply && !known.has(id)).length;
  const replies = [...items.filter((reply) => !changes.has(reply.id)), ...[...changes.values()].filter((reply) => reply !== null)]
    .sort((a, b) => group(a) - group(b) || a.id - b.id);
  const shown = new Set(replies.map((reply) => reply.id));
  const total = Math.max(replies.length, thread.total + added - deleted);

  function change(id: number, reply: Reply | null) {
    setChanges((old) => new Map(old).set(id, reply));
    refresh('threads:');
  }
  // The compiler may read `me` while rendering, when it can still be null.
  async function send(body: string, hasSpoilers: boolean, parent: number | null) {
    const id = await addReply(thread.id, body, hasSpoilers, parent);
    change(id, { id, parent_id: parent, body, has_spoilers: hasSpoilers, is_removed: false, is_edited: false, is_mine: true, created_at: new Date().toISOString(), user_id: user?.id ?? '', username: me?.username ?? '' });
    setAnswering(undefined);
  }

  return (
    <View style={{ width: '100%', maxWidth: 720, gap: 20 }}>
      <PageTitle>{thread.subject}</PageTitle>
      {editing ? (
        <View style={{ gap: 14 }}>
          <Heading level={1}>Edit your thread</Heading>
          <PostForm kind="thread" label="Your post (optional)" action="Save" start={{ subject: thread.subject, body: thread.body, hasSpoilers: thread.has_spoilers }} onCancel={() => setEditing(false)}
            save={async ({ subject, body, hasSpoilers }) => {
              await editThread(thread.id, subject, body, hasSpoilers);
              refresh('threads:', `thread:${thread.id}:`);
              setEditing(false);
            }} />
          <ConfirmButton label="Delete" question="This deletes the thread and every reply in it, for everyone. Subthreads stay, as threads of their own." confirm="Delete thread" disabled={busy}
            onConfirm={() => run(async () => {
              await deleteThread(thread.id);
              refresh('threads:');
              if (router.canGoBack()) router.back();
              else router.replace('/discuss');
              refresh(`thread:${thread.id}:`);
            })} />
          <Problem>{problem}</Problem>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          {thread.main && (
            <Link href={threadHref(thread.main.id)} style={{ alignSelf: 'flex-start', paddingVertical: 4 }}>
              <T variant="small">Subthread of <T variant="small" style={{ color: color.accent }}>{thread.main.subject}</T></T>
            </Link>
          )}
          <Link href={titleHref(thread.title)} style={{ alignSelf: 'flex-start' }}><About title={thread.title} /></Link>
          <Heading level={1}>{thread.subject}</Heading>
          <Byline post={thread} action={!thread.is_mine && <ReportLink person={thread.user_id} name={thread.username} post={{ kind: 'thread', id: thread.id }} />} />
          <PostText body={thread.body} hasSpoilers={thread.has_spoilers} what="post" open={thread.is_mine} />
          {thread.is_removed ? <Notice><T>A moderator removed your thread, so only you can see it.</T></Notice>
            : thread.is_mine && <Action label="Edit or delete" onPress={() => setEditing(true)} />}
        </View>
      )}

      {!sidebar && <AdSlot height={wide ? 90 : 64} />}

      {!thread.is_subthread && <Subthreads main={thread.id} titleId={thread.title.id} canOpen={!thread.is_removed} />}

      <View role="region" aria-label="Replies">
        <Heading style={{ marginBottom: 8 }}>{total ? count(total, 'reply', 'replies') : 'No replies yet'}</Heading>
        {replies.map((reply, i) => {
          const parentGone = reply.parent_id !== null && !shown.has(reply.parent_id);
          const top = group(reply);
          return (
            <View key={reply.id}>
              {parentGone && (i === 0 || group(replies[i - 1]!) !== top) && (
                <T variant="small" style={{ paddingVertical: 14, borderTopWidth: 1, borderTopColor: color.line }}>This reply isn’t available.</T>
              )}
              <ReplyItem reply={reply} onChange={(changed) => change(reply.id, changed)}
                onAnswer={thread.is_removed || parentGone || reply.is_removed ? undefined : () => needsAccount() && setAnswering(reply.id)} />
              {answering === reply.id && (
                <View style={{ paddingLeft: 24, paddingBottom: 14 }}>
                  <PostForm kind="reply" label={`Reply to ${reply.username}`} action="Reply" onCancel={() => setAnswering(undefined)}
                    // Answers to an answer sit beside it, so they say who they are for.
                    start={{ subject: '', body: reply.parent_id === null ? '' : `@${reply.username} `, hasSpoilers: false }}
                    save={({ body, hasSpoilers }) => send(body, hasSpoilers, top)} />
                </View>
              )}
            </View>
          );
        })}
        {items.length < thread.total && <ShowMore state={state} onPress={loadMore} />}
      </View>

      {!thread.is_removed && (me
        ? <PostForm kind="reply" label="Write a reply" action="Reply" save={({ body, hasSpoilers }) => send(body, hasSpoilers, null)} />
        : <Button label="Write a reply" tone="primary" onPress={() => void needsAccount()} style={{ alignSelf: 'flex-start' }} />)}
    </View>
  );
}

function ReplyItem({ reply, onAnswer, onChange }: { reply: Reply; onAnswer?: () => void; onChange: (reply: Reply | null) => void }) {
  const [editing, setEditing] = useState(false);
  const { busy, problem, run } = useAction();
  return (
    <View role="article" aria-label={`Reply by ${reply.username}`} style={{ paddingVertical: 14, gap: 6, borderTopWidth: 1, borderTopColor: color.line, marginLeft: reply.parent_id === null ? 0 : 24 }}>
      <Byline post={reply} action={!reply.is_mine && <ReportLink person={reply.user_id} name={reply.username} post={{ kind: 'reply', id: reply.id }} />} />
      {editing ? (
        <View style={{ gap: 14 }}>
          <PostForm kind="reply" label="Edit your reply" action="Save" start={{ subject: '', body: reply.body, hasSpoilers: reply.has_spoilers }} onCancel={() => setEditing(false)}
            save={async ({ body, hasSpoilers }) => {
              await editReply(reply.id, body, hasSpoilers);
              onChange({ ...reply, body, has_spoilers: hasSpoilers, is_edited: true });
              setEditing(false);
            }} />
          <ConfirmButton label="Delete" question="This deletes your reply. Answers to it stay." confirm="Delete reply" disabled={busy} onConfirm={() => run(async () => { await deleteReply(reply.id); onChange(null); })} />
          <Problem>{problem}</Problem>
        </View>
      ) : (
        <>
          <PostText body={reply.body} hasSpoilers={reply.has_spoilers} what="reply" open={reply.is_mine} />
          {reply.is_removed && <T variant="small">A moderator removed your reply, so only you can see it.</T>}
          <View style={{ flexDirection: 'row', gap: 18 }}>
            {onAnswer && <Action label="Reply" name={`Reply to ${reply.username}`} onPress={onAnswer} />}
            {reply.is_mine && !reply.is_removed && <Action label="Edit or delete" onPress={() => setEditing(true)} />}
          </View>
        </>
      )}
    </View>
  );
}

/** Who wrote it and when. */
function Byline({ post, action }: { post: Thread | Reply; action: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
      <Link href={{ pathname: '/user/[name]', params: { name: post.username } }}><T variant="strong">{post.username}</T></Link>
      <T variant="small" style={{ flex: 1 }}>{ago(post.created_at)}{post.is_edited && ' · edited'}</T>
      {action}
    </View>
  );
}

function Action({ label, name = label, onPress }: { label: string; name?: string; onPress: () => void }) {
  return <Pressable role="button" aria-label={name} onPress={onPress} style={{ alignSelf: 'flex-start', paddingVertical: 4 }}><T variant="strong" style={{ color: color.accent }}>{label}</T></Pressable>;
}
