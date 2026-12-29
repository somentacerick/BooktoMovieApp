import { Link, router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { getReviews, refresh, saveReview, useLoad, useMore, type Loaded, type OthersReview, type PostKind, type Review, type TitleDetails, type TitleReviews } from '@/api';
import { count, longDate } from '@/format';
import { useNeedsAccount, useSession } from '@/session';
import { color } from '@/theme';
import { Button, ShowMore } from './controls';
import { Notice, Problem, useAction } from './form';
import { StarPicker, Stars } from './stars';
import { LoadFailed, Loading } from './states';
import { Heading, T } from './text';

export function useReviews(titleId: number | null) {
  const { user } = useSession();
  return useLoad(user === undefined || titleId === null ? null : `reviews:${titleId}:${user?.id}`, (signal) => getReviews(titleId!, 0, signal));
}

/** After reviewing, reporting, blocking or moderating, every rating and list of posts may differ. */
export const refreshPosts = () => refresh('reviews:', 'profile:', 'blocked:', 'threads:', 'thread:');

export const REMOVED = 'A moderator removed your review, so only you can see it.';

/** The average, and the visitor's own stars to tap. */
export function RatingBox({ title, reviews }: { title: TitleDetails; reviews: Loaded<TitleReviews> }) {
  const needsAccount = useNeedsAccount();
  const { busy, problem, run } = useAction();
  const [tapped, setTapped] = useState<number>();
  const { data } = reviews;
  if (!data) return null;
  if (!data.is_open) return <T variant="small">Ratings and reviews open once it’s out.</T>;

  const rate = (stars: number) => {
    if (!needsAccount()) return;
    setTapped(stars);
    run(async () => {
      try {
        await saveReview(title.id, stars);
        refreshPosts();
      } catch (error) {
        setTapped(undefined);
        throw error;
      }
    });
  };
  const { average, count: ratings } = data.rating;
  return (
    <View role="region" aria-label="Rating" style={{ borderWidth: 1, borderColor: color.line, borderRadius: 12, padding: 14, gap: 12, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
      <View style={{ gap: 2 }}>
        {average === null ? <T variant="strong">No ratings yet</T> : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <T variant="title">{average.toFixed(1)}</T>
              <Stars value={average} size={18} />
            </View>
            <T variant="small">{count(ratings, 'rating')}</T>
          </>
        )}
      </View>
      {!data.mine?.is_removed && (
        <View style={{ gap: 2 }}>
          <T variant="small">{data.mine ? 'Your rating' : 'Rate it'}</T>
          <StarPicker size={28} value={(busy ? tapped : undefined) ?? data.mine?.stars ?? 0} onChange={rate} disabled={busy} />
        </View>
      )}
      <Problem>{problem}</Problem>
    </View>
  );
}

export function ReviewSection({ title, reviews }: { title: TitleDetails; reviews: Loaded<TitleReviews> }) {
  const needsAccount = useNeedsAccount();
  const { data } = reviews;
  if (reviews.failed) return <LoadFailed retry={reviews.retry} />;
  if (!data) return <Loading />;
  if (!data.is_open && !data.total) return null;
  const { mine } = data;
  const write = () => needsAccount() && router.push({ pathname: '/review/[id]', params: { id: String(title.id) } });

  return (
    <View role="region" aria-label="Reviews" style={{ gap: 14, maxWidth: 720 }}>
      <Heading>Reviews</Heading>
      {mine?.body ? (
        <View style={{ padding: 14, gap: 8, borderRadius: 12, backgroundColor: color.soft }}>
          <ReviewBody review={mine} by={<T variant="strong">Your review</T>} open />
          {mine.is_removed ? <T variant="small">{REMOVED}</T>
            : <Pressable role="button" onPress={write} style={{ alignSelf: 'flex-start', paddingVertical: 4 }}><T variant="strong" style={{ color: color.accent }}>Edit or delete</T></Pressable>}
        </View>
      ) : mine?.is_removed ? <Notice><T>{REMOVED}</T></Notice>
        : data.is_open ? <Button label="Write a review" tone="primary" onPress={write} style={{ alignSelf: 'flex-start' }} /> : null}
      {data.total > 0 ? <Others titleId={title.id} first={data} /> : !mine?.body && <T style={{ color: color.muted }}>Nobody has written one yet. Yours could be the first.</T>}
    </View>
  );
}

function Others({ titleId, first }: { titleId: number; first: TitleReviews }) {
  const { items, state, loadMore } = useMore<OthersReview>(first.items, async (offset, signal) => (await getReviews(titleId, offset, signal)).items);
  return (
    <View>
      {items.map((review) => (
        <View key={review.id} role="article" style={{ paddingVertical: 14, borderTopWidth: 1, borderTopColor: color.line }}>
          <ReviewBody review={review}
            by={<Link href={{ pathname: '/user/[name]', params: { name: review.username } }}><T variant="strong">{review.username}</T></Link>}
            action={<ReportLink person={review.user_id} name={review.username} post={{ kind: 'review', id: review.id }} />} />
        </View>
      ))}
      {items.length < first.total && <ShowMore state={state} onPress={loadMore} />}
    </View>
  );
}

export function ReportLink({ person, name, post, label = 'Report' }: { person: string; name: string; post?: { kind: PostKind; id: number }; label?: string }) {
  return (
    <Link href={{ pathname: '/report', params: { person, name, ...(post && { kind: post.kind, id: String(post.id) }) } }} aria-label={post ? `Report ${name}’s ${post.kind}` : `Report ${name}`}>
      <T variant="small">{label}</T>
    </Link>
  );
}

const LONG = 700;

/** Stars, date and text. */
export function ReviewBody({ review, by, action, open = false }: { review: Review; by?: ReactNode; action?: ReactNode; open?: boolean }) {
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        {by}
        <Stars value={review.stars} />
        <T variant="small" style={{ flex: 1 }}>{longDate(review.created_at.slice(0, 10))}</T>
        {action}
      </View>
      <PostText body={review.body} hasSpoilers={review.has_spoilers} what="review" open={open} />
    </View>
  );
}

/** What someone wrote. Spoilers stay hidden until asked for, and long text is cut short. */
export function PostText({ body, hasSpoilers, what, open = false }: { body: string; hasSpoilers: boolean; what: string; open?: boolean }) {
  const [shown, setShown] = useState(open);
  const [full, setFull] = useState(false);
  const long = body.length > LONG && !full;
  if (!body) return null;
  if (hasSpoilers && !shown) {
    return (
      <Pressable role="button" onPress={() => setShown(true)} style={{ padding: 12, borderRadius: 10, backgroundColor: color.soft }}>
        <T variant="small">This {what} has spoilers. <T variant="small" style={{ color: color.accent }}>Show it</T></T>
      </Pressable>
    );
  }
  return (
    <>
      <T>{long ? `${body.slice(0, LONG).trimEnd()}…` : body}</T>
      {long && <Pressable role="button" onPress={() => setFull(true)} style={{ alignSelf: 'flex-start' }}><T variant="strong" style={{ color: color.accent }}>Read more</T></Pressable>}
    </>
  );
}
