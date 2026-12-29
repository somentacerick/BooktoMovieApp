import { Link, Redirect, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { auth, authMessage, emailLink, MIN_PASSWORD } from '@/auth';
import { GoTo, safeNext, useSession } from '@/session';
import { color } from '@/theme';
import { Button } from './controls';
import { Checkbox, Field, FormScreen, Notice, Problem, useAction } from './form';
import { LoadFailed } from './states';
import { T } from './text';

/** The sign-in and sign-up screens, which differ by little more than their wording. */
export function EntryScreen({ joining }: { joining: boolean }) {
  const { next } = useLocalSearchParams<{ next?: string }>();
  const { user, me, failed, retry } = useSession();
  const { busy, problem, setProblem, run } = useAction(authMessage);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [oldEnough, setOldEnough] = useState(false);
  const [emailed, setEmailed] = useState(false);

  if (user && me) return <GoTo href={safeNext(next)} />;
  if (user && me === null) return <Redirect href={{ pathname: '/welcome', params: next ? { next } : {} }} />;

  function submit() {
    if (!email.trim() || !password) return setProblem('Fill in your email and password.');
    if (joining && password.length < MIN_PASSWORD) return setProblem(`Use at least ${MIN_PASSWORD} characters for your password.`);
    if (joining && !oldEnough) return setProblem('You need to be 13 or older to have an account.');
    run(async () => {
      const details = { email: email.trim(), password };
      const { data, error } = joining
        ? await auth.signUp({ ...details, options: { emailRedirectTo: emailLink('/welcome') } })
        : await auth.signInWithPassword(details);
      if (error) throw error;
      if (!data.session) setEmailed(true);
    });
  }

  if (emailed) {
    return (
      <FormScreen title="Check your email">
        <Notice><T>We sent a link to {email.trim()}. Open it to finish creating your account.</T></Notice>
      </FormScreen>
    );
  }
  return (
    <FormScreen title={joining ? 'Create your account' : 'Sign in'} note={joining ? 'Rate movies and shows, write reviews and join discussions.' : undefined}>
      {failed && <LoadFailed retry={retry} />}
      <Field label="Email" value={email} onChangeText={setEmail} inputMode="email" autoComplete="email" autoCapitalize="none" autoCorrect={false} onSubmitEditing={submit} />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete={joining ? 'new-password' : 'current-password'} hint={joining ? `At least ${MIN_PASSWORD} characters` : undefined} onSubmitEditing={submit} />
      {joining && <Checkbox label="I’m 13 or older" checked={oldEnough} onChange={(checked) => { setOldEnough(checked); setProblem(null); }} />}
      {joining && (
        <T variant="small">
          By creating an account you agree to the <Link href="/rules" style={{ color: color.accent }}>community rules</Link> and the <Link href="/privacy" style={{ color: color.accent }}>privacy policy</Link>.
        </T>
      )}
      <Problem>{problem}</Problem>
      <Button label={busy ? 'One moment…' : joining ? 'Create account' : 'Sign in'} tone="primary" onPress={submit} disabled={busy} style={{ alignSelf: 'stretch' }} />
      <View style={{ gap: 12 }}>
        <T>
          {joining ? 'Already have an account? ' : 'New here? '}
          <Link replace href={{ pathname: joining ? '/sign-in' : '/sign-up', params: next ? { next } : {} }} style={{ color: color.accent }}>{joining ? 'Sign in' : 'Create an account'}</Link>
        </T>
        {!joining && <Link href="/forgot-password"><T style={{ color: color.accent }}>Forgot your password?</T></Link>}
      </View>
    </FormScreen>
  );
}
