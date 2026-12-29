import { Link, Redirect } from 'expo-router';
import { View } from 'react-native';
import { deleteAccount, getBlocked, unblockUser, useLoad } from '@/api';
import { auth } from '@/auth';
import { Button, ConfirmButton } from '@/components/controls';
import { FormScreen, Problem, useAction } from '@/components/form';
import { ProfileForm } from '@/components/profile-form';
import { refreshPosts } from '@/components/reviews';
import { Screen } from '@/components/shell';
import { LoadFailed, Loading } from '@/components/states';
import { Heading, T } from '@/components/text';
import { useSession } from '@/session';
import { color } from '@/theme';

export default function Settings() {
  const { user, me, failed, retry } = useSession();
  const { busy, problem, run } = useAction();
  if (user === null) return <Redirect href="/" />;
  if (me === null) return <Redirect href="/welcome" />;
  if (!user || !me) return <Screen>{failed ? <LoadFailed retry={retry} /> : <Loading />}</Screen>;

  // "local" signs out this device only, and works even when offline.
  const signOut = async () => void (await auth.signOut({ scope: 'local' }));
  return (
    <FormScreen title="Settings">
      <ProfileForm me={me} action="Save" />
      <Blocked userId={user.id} />
      <View role="region" aria-label="Account" style={{ gap: 14 }}>
        <Heading>Account</Heading>
        <T>Signed in as {user.email}. Only you can see this address.</T>
        <Link href="/reset-password"><T style={{ color: color.accent }}>Change password</T></Link>
        <Button label="Sign out" onPress={() => run(signOut)} disabled={busy} style={{ alignSelf: 'flex-start' }} />
        <ConfirmButton label="Delete account" question="This deletes your account, profile, ratings, reviews and replies for good, and the threads you started with everyone’s replies in them." confirm="Delete everything" disabled={busy}
          onConfirm={() => run(async () => { await deleteAccount(); await signOut(); refreshPosts(); })} />
        <Problem>{problem}</Problem>
      </View>
    </FormScreen>
  );
}

function Blocked({ userId }: { userId: string }) {
  const { data } = useLoad(`blocked:${userId}`, (signal) => getBlocked(signal));
  const { busy, problem, run } = useAction();
  if (!data?.length) return null;
  return (
    <View role="region" aria-label="Blocked people" style={{ gap: 8 }}>
      <Heading>Blocked people</Heading>
      {data.map(({ id, username }) => (
        <View key={id} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <T>{username ?? 'Someone whose profile is hidden'}</T>
          <Button label="Unblock" disabled={busy} onPress={() => run(async () => { await unblockUser(id); refreshPosts(); })} />
        </View>
      ))}
      <Problem>{problem}</Problem>
    </View>
  );
}
