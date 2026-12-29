import { Redirect, useLocalSearchParams } from 'expo-router';
import { FormScreen } from '@/components/form';
import { ProfileForm } from '@/components/profile-form';
import { Screen } from '@/components/shell';
import { LoadFailed, Loading } from '@/components/states';
import { GoTo, safeNext, useSession } from '@/session';

/** The last step of signing up, and where the link in the confirmation email opens. */
export default function Welcome() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  const { user, me, failed, retry } = useSession();
  if (user === null) return <Redirect href="/sign-in" />;
  if (me) return <GoTo href={safeNext(next)} />;
  if (failed) return <Screen><LoadFailed retry={retry} /></Screen>;
  if (me === undefined) return <Screen><Loading /></Screen>;
  return (
    <FormScreen title="Pick a username" note="It’s the name on your ratings and reviews. You can change it later.">
      <ProfileForm me={null} action="Finish" />
    </FormScreen>
  );
}
