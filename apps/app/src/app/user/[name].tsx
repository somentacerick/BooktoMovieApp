import { Link, router, useLocalSearchParams } from 'expo-router';
import { Pressable, View } from 'react-native';
import { blockUser, getProfile, unblockUser, useLoad, useMore, type Profile } from '@/api';
import { Button, ConfirmButton, ShowMore } from '@/components/controls';
import { Notice, Problem, useAction } from '@/components/form';
import { useReports } from '@/components/reports';
import { REMOVED, refreshPosts, ReportLink, ReviewBody } from '@/components/reviews';
import { Screen } from '@/components/shell';
import { Empty, LoadFailed, Loading, PageTitle } from '@/components/states';
import { Heading, T } from '@/components/text';
import { ThreadList, useThreads } from '@/components/threads';
import { Pair } from '@/components/titles';
import { count, longDate, titleHref } from '@/format';
import { useNeedsAccount, useSession } from '@/session';
import { color } from '@/theme';

export default function ProfilePage() {
  const { name } = useLocalSearchParams<{ name: string }>();
  const { user } = useSession();
  const page = useLoad(user === undefined ? null : `profile:${user?.id}:${name.toLowerCase()}`, (signal) => getProfile(name, 0, signal));
  return (
    <Screen>
      {page.failed ? <LoadFailed retry={page.retry} />
        : page.data === undefined ? <Loading />
        : page.data === null ? <><PageTitle>Not found</PageTitle><Empty title="We can’t find that person">They may have changed their username or deleted their account.</Empty></>
        : <Details profile={page.data} />}
    </Screen>
  );
}

function ReportsButton() {
  const { data } = useReports(false);
  return <Button label={data?.total ? `Reports (${data.total})` : 'Reports'} tone={data?.total ? 'primary' : 'plain'} onPress={() => router.push('/reports')} />;
}

function Details({ profile }: { profile: Profile }) {
  const needsAccount = useNeedsAccount();
  const { me } = useSession();
  const { busy, problem, run } = useAction();
  const { items, state, loadMore } = useMore(profile.items, async (offset, signal) => (await getProfile(profile.username, offset, signal))?.items ?? []);
  const change = (action: (id: string) => Promise<void>) => needsAccount() && run(async () => {
    await action(profile.id);
    refreshPosts();
  });
  return (
    <View style={{ maxWidth: 720, gap: 24 }}>
      <PageTitle>{profile.username}</PageTitle>
      <View style={{ gap: 10 }}>
        <View style={{ gap: 2 }}>
          <Heading level={1}>{profile.username}</Heading>
          <T variant="small">
            {profile.is_blocked ? 'Blocked' : `${count(profile.total, 'rating')} · ${count(profile.written, 'review')} · Joined ${longDate(profile.created_at.slice(0, 10))}`}
          </T>
        </View>
        {profile.bio !== '' && !profile.is_blocked && <T>{profile.bio}</T>}
        {profile.is_me ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <Button label="Edit profile and settings" onPress={() => router.push('/settings')} />
            {me?.is_moderator && <ReportsButton />}
          </View>
        )
          : profile.is_blocked ? (
            <Notice>
              <T>You blocked {profile.username}. You don’t see each other’s posts.</T>
              <Button label="Unblock" onPress={() => change(unblockUser)} disabled={busy} style={{ alignSelf: 'flex-start' }} />
            </Notice>
          ) : (
            <>
              <ConfirmButton label="Block" question={`You and ${profile.username} won’t see each other’s profile or posts. We don’t tell them.`} confirm="Block" onConfirm={() => change(blockUser)} disabled={busy} />
              <ReportLink person={profile.id} name={profile.username} label={`Report ${profile.username}`} />
            </>
          )}
        <Problem>{problem}</Problem>
      </View>

      {!profile.is_blocked && (
        <View role="region" aria-label="Ratings and reviews">
          <Heading style={{ marginBottom: 8 }}>Ratings and reviews</Heading>
          {items.length === 0 && <T style={{ color: color.muted }}>{profile.is_me ? 'Nothing here yet. Find a movie or show you’ve seen and tap its stars.' : 'Nothing here yet.'}</T>}
          {items.map((review) => (
            <View key={review.id} role="article" style={{ flexDirection: 'row', gap: 14, paddingVertical: 14, borderTopWidth: 1, borderTopColor: color.line }}>
              <Link href={titleHref(review.title)} asChild>
                <Pressable aria-label={review.title.title}><Pair title={review.title} width={44} /></Pressable>
              </Link>
              <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                <Link href={titleHref(review.title)}>
                  <T variant="strong"><T variant="strong" book>{review.title.book_title}</T> → {review.title.title}</T>
                </Link>
                <ReviewBody review={review} open={profile.is_me} action={!profile.is_me && review.body ? <ReportLink person={profile.id} name={profile.username} post={{ kind: 'review', id: review.id }} /> : undefined} />
                {review.is_removed && <T variant="small">{REMOVED}</T>}
              </View>
            </View>
          ))}
          {items.length < profile.total && <ShowMore state={state} onPress={loadMore} />}
        </View>
      )}
      {!profile.is_blocked && <Threads person={profile.id} />}
    </View>
  );
}

function Threads({ person }: { person: string }) {
  const { data } = useThreads({ person });
  if (!data?.total) return null;
  return (
    <View role="region" aria-label="Threads">
      <Heading style={{ marginBottom: 8 }}>Threads</Heading>
      <ThreadList first={data} filter={{ person }} />
    </View>
  );
}
