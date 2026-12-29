import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { deleteReview, getTitle, saveReview, useLoad, type OwnReview, type TitleDetails } from '@/api';
import { Button, ConfirmButton } from '@/components/controls';
import { BookCover, Poster } from '@/components/cover';
import { Checkbox, Field, FormScreen, Problem, useAction } from '@/components/form';
import { REMOVED, refreshReviews, useReviews } from '@/components/reviews';
import { Screen } from '@/components/shell';
import { StarPicker } from '@/components/stars';
import { Empty, LoadFailed, Loading } from '@/components/states';
import { T } from '@/components/text';
import { titleHref } from '@/format';
import { useSession } from '@/session';

export default function ReviewPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const number = /^\d{1,15}$/.test(id) ? Number(id) : null;
  const { user, me } = useSession();
  const page = useLoad(`title:${number}`, async (signal) => (number ? getTitle(number, signal) : null));
  const reviews = useReviews(number);
  const next = `/review/${id}`;
  if (user === null) return <Redirect href={{ pathname: '/sign-in', params: { next } }} />;
  if (user && me === null) return <Redirect href={{ pathname: '/welcome', params: { next } }} />;
  if (page.failed || reviews.failed) return <Screen><LoadFailed retry={() => { page.retry(); reviews.retry(); }} /></Screen>;
  if (page.data === null) return <Screen><Empty title="We can’t find that one">It may have been removed from the catalog.</Empty></Screen>;
  if (!page.data || !reviews.data) return <Screen><Loading /></Screen>;
  if (reviews.data.mine?.is_removed) return <Screen><Empty title="This review was removed">{REMOVED}</Empty></Screen>;
  if (!reviews.data.is_open) return <Screen><Empty title="It isn’t out yet">Ratings and reviews open once it’s out.</Empty></Screen>;
  return <Editor title={page.data} mine={reviews.data.mine} />;
}

function Editor({ title, mine }: { title: TitleDetails; mine: OwnReview | null }) {
  const { busy, problem, setProblem, run } = useAction();
  const [stars, setStars] = useState(mine?.stars ?? 0);
  const [body, setBody] = useState(mine?.body ?? '');
  const [hasSpoilers, setHasSpoilers] = useState(mine?.has_spoilers ?? false);
  const book = title.books[0]!;
  const leave = () => {
    refreshReviews();
    router.dismissTo(titleHref(title));
  };
  function submit() {
    if (!stars) return setProblem('Tap a star to give your rating first.');
    run(async () => {
      await saveReview(title.id, stars, { body, hasSpoilers });
      leave();
    });
  }
  return (
    <FormScreen title={mine?.body ? 'Edit your review' : 'Write a review'}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flexDirection: 'row', gap: 4 }}>
          <BookCover width={44} title={book.title} coverId={book.cover_id} decorative />
          <Poster width={44} title={title.title} path={title.poster_path} decorative />
        </View>
        <T variant="strong" style={{ flex: 1 }}><T variant="strong" book>{book.title}</T> → {title.title}</T>
      </View>
      <View style={{ gap: 4 }}>
        <T variant="strong">Your rating</T>
        <StarPicker value={stars} onChange={setStars} />
      </View>
      <Field label="Review (optional)" value={body} onChangeText={setBody} tall maxLength={5000} placeholder="What worked, what didn’t…" />
      <Checkbox label="Contains spoilers (hidden until tapped)" checked={hasSpoilers} onChange={setHasSpoilers} />
      <Problem>{problem}</Problem>
      <Button label={busy ? 'Saving…' : mine ? 'Save' : 'Post'} tone="primary" onPress={submit} disabled={busy} style={{ alignSelf: 'stretch' }} />
      {mine && <ConfirmButton label="Delete" question="This deletes your rating and your review." confirm="Delete" disabled={busy} onConfirm={() => run(async () => { await deleteReview(title.id); leave(); })} />}
    </FormScreen>
  );
}
