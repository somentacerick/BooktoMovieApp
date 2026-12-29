import { Link } from 'expo-router';
import { useState } from 'react';
import { auth, authMessage, MIN_PASSWORD } from '@/auth';
import { Button } from '@/components/controls';
import { Field, FormScreen, Notice, Problem, useAction } from '@/components/form';
import { Screen } from '@/components/shell';
import { Loading } from '@/components/states';
import { T } from '@/components/text';
import { useSession } from '@/session';
import { color } from '@/theme';

/** Opened by the link in the password email, which signs the person in, or from settings. */
export default function ResetPassword() {
  const { user } = useSession();
  const { busy, problem, setProblem, run } = useAction(authMessage);
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  if (user === undefined) return <Screen><Loading /></Screen>;
  if (user === null) {
    return (
      <FormScreen title="This link has expired" note="Links work once, for an hour.">
        <Link href="/forgot-password"><T style={{ color: color.accent }}>Send me a new one</T></Link>
      </FormScreen>
    );
  }
  function submit() {
    if (password.length < MIN_PASSWORD) return setProblem(`Use at least ${MIN_PASSWORD} characters.`);
    run(async () => {
      const { error } = await auth.updateUser({ password });
      if (error) throw error;
      setPassword('');
      setDone(true);
    });
  }
  return (
    <FormScreen title="Choose a new password">
      {done ? (
        <>
          <Notice><T>Your password is changed.</T></Notice>
          <Link href="/profile"><T style={{ color: color.accent }}>Go to your profile</T></Link>
        </>
      ) : (
        <>
          <Field label="New password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" hint={`At least ${MIN_PASSWORD} characters`} onSubmitEditing={submit} />
          <Problem>{problem}</Problem>
          <Button label={busy ? 'Saving…' : 'Save password'} tone="primary" onPress={submit} disabled={busy} style={{ alignSelf: 'stretch' }} />
        </>
      )}
    </FormScreen>
  );
}
