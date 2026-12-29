import { Link, Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { browseTitles, getThread, getTitle, refresh, startThread, useLoad } from '@/api';
import { BookCover, Poster } from '@/components/cover';
import { Field, FormScreen } from '@/components/form';
import { Screen } from '@/components/shell';
import { Empty, LoadFailed, Loading } from '@/components/states';
import { T } from '@/components/text';
import { PostForm, threadHref } from '@/components/threads';
import { Pair } from '@/components/titles';
import { cardNote } from '@/format';
import { useSession } from '@/session';
import { color } from '@/theme';

/** Starts a thread, or a subthread of `main`. Without a title in the address, asks which one it is about first. */
export default function NewThread() {
  const { title, main } = useLocalSearchParams<{ title?: string; main?: string }>();
  const { user, me } = useSession();
  const next = title ? `/new-thread?${new URLSearchParams({ title, ...(main && { main }) })}` : '/new-thread';
  if (user === null) return <Redirect href={{ pathname: '/sign-in', params: { next } }} />;
  if (user && me === null) return <Redirect href={{ pathname: '/welcome', params: { next } }} />;
  return title ? <Write id={toId(title)} mainId={main === undefined ? undefined : toId(main)} /> : <PickTitle />;
}

const toId = (text: string) => (/^\d{1,15}$/.test(text) ? Number(text) : null);

function Write({ id, mainId }: { id: number | null; mainId?: number | null }) {
  const { user } = useSession();
  const { data: title, failed, retry } = useLoad(`title:${id}`, async (signal) => (id ? getTitle(id, signal) : null));
  const inside = useLoad(user === undefined || mainId === undefined ? null : `thread:${mainId}:${user?.id}`, async (signal) => (mainId ? getThread(mainId, 0, signal) : null));
  const main = inside.data;
  if (failed || inside.failed) return <Screen><LoadFailed retry={() => { retry(); inside.retry(); }} /></Screen>;
  if (title === undefined || (mainId !== undefined && main === undefined)) return <Screen><Loading /></Screen>;
  if (title === null) return <Screen><Empty title="We can’t find that one">It may have been removed from the catalog.</Empty></Screen>;
  if (main === null) return <Screen><Empty title="This thread isn’t here">It may have been deleted, or it isn’t available to you.</Empty></Screen>;
  const book = title.books[0]!;
  return (
    <FormScreen title={main ? 'Open a subthread' : 'Start a thread'} note={main ? `For a more specific topic in “${main.subject}”` : undefined}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flexDirection: 'row', gap: 4 }}>
          <BookCover width={44} title={book.title} coverId={book.cover_id} decorative />
          <Poster width={44} title={title.title} path={title.poster_path} decorative />
        </View>
        <T variant="strong" style={{ flex: 1 }}><T variant="strong" book>{book.title}</T> → {title.title}</T>
      </View>
      <PostForm kind="thread" label="Your post (optional)" action="Post" save={async ({ subject, body, hasSpoilers }) => {
        const thread = await startThread(title.id, subject, body, hasSpoilers, main?.id);
        refresh('threads:');
        router.replace(threadHref(thread));
      }} />
    </FormScreen>
  );
}

function PickTitle() {
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSearch(text.trim()), 350);
    return () => clearTimeout(timer);
  }, [text]);
  const { data, failed, retry } = useLoad(search ? `pick:${search}` : null, (signal) => browseTitles({ search, page_size: 8 }, signal));
  return (
    <FormScreen title="Start a thread" note="Which movie or show is it about?">
      <Field label="Search by title, book or author" value={text} onChangeText={setText} autoCorrect={false} autoFocus />
      {!search ? null : failed ? <LoadFailed retry={retry} /> : !data ? <Loading />
        : !data.items.length ? <Empty title="No matches">Check the spelling, or try the book’s title or author.</Empty>
        : (
          <View>
            {data.items.map((title) => (
              <Link key={title.id} replace href={{ pathname: '/new-thread', params: { title: String(title.id) } }} asChild>
                <Pressable style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: color.line }}>
                  <Pair title={title} width={32} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T variant="strong"><T variant="strong" book>{title.book_title}</T> → {title.title}</T>
                    <T variant="small">{cardNote(title)}</T>
                  </View>
                </Pressable>
              </Link>
            ))}
          </View>
        )}
    </FormScreen>
  );
}
