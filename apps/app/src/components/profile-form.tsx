import { useState } from 'react';
import { refresh, RequestError, saveProfile, type Me } from '@/api';
import { Button } from './controls';
import { Field, Notice, Problem, useAction } from './form';
import { T } from './text';

const explain = (error: unknown) => {
  const code = error instanceof RequestError ? error.code : undefined;
  if (code === '23505') return 'Someone already has that username. Try another.';
  if (code === '23514') return 'That username can’t be used. Try another.';
  return 'That didn’t save. Check your connection and try again.';
};

/** Username and bio. Used to finish signing up, and in settings. */
export function ProfileForm({ me, action }: { me: Me | null; action: string }) {
  const { busy, problem, setProblem, run } = useAction(explain);
  const [username, setUsername] = useState(me?.username ?? '');
  const [bio, setBio] = useState(me?.bio ?? '');
  const [saved, setSaved] = useState(false);
  const edit = (set: (value: string) => void) => (value: string) => { set(value); setSaved(false); };

  function submit() {
    if (!/^[A-Za-z0-9_]{3,20}$/.test(username.trim())) return setProblem('Usernames are 3 to 20 letters, numbers or underscores.');
    run(async () => {
      await saveProfile({ username: username.trim(), bio });
      setSaved(true);
      refresh('me:', 'profile:', 'reviews:');
    });
  }
  return (
    <>
      <Field label="Username" value={username} onChangeText={edit(setUsername)} autoComplete="username" autoCapitalize="none" autoCorrect={false} maxLength={20} hint="Everyone can see this. 3 to 20 letters, numbers or underscores." onSubmitEditing={submit} />
      <Field label="About you (optional)" value={bio} onChangeText={edit(setBio)} maxLength={300} tall hint="Everyone can see this too, so leave out your full name, address, school and phone number." />
      <Problem>{problem}</Problem>
      {saved && me && <Notice><T>Saved.</T></Notice>}
      <Button label={busy ? 'Saving…' : action} tone="primary" onPress={submit} disabled={busy} style={{ alignSelf: 'stretch' }} />
    </>
  );
}
