import { Redirect } from 'expo-router';
import { Screen } from '@/components/shell';
import { LoadFailed, Loading } from '@/components/states';
import { useSession } from '@/session';

/** The Profile tab: your own page, or signing in to get one. */
export default function ProfileTab() {
  const { user, me, failed, retry } = useSession();
  if (user === null) return <Redirect href="/sign-in" />;
  if (me) return <Redirect href={{ pathname: '/user/[name]', params: { name: me.username } }} />;
  if (me === null) return <Redirect href="/welcome" />;
  return <Screen>{failed ? <LoadFailed retry={retry} /> : <Loading />}</Screen>;
}
