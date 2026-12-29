import { useState } from 'react';
import { auth, authMessage, emailLink } from '@/auth';
import { Button } from '@/components/controls';
import { Field, FormScreen, Notice, Problem, useAction } from '@/components/form';
import { T } from '@/components/text';

export default function ForgotPassword() {
  const { busy, problem, setProblem, run } = useAction(authMessage);
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  function submit() {
    if (!email.trim()) return setProblem('Fill in your email.');
    run(async () => {
      const { error } = await auth.resetPasswordForEmail(email.trim(), { redirectTo: emailLink('/reset-password') });
      if (error) throw error;
      setSent(true);
    });
  }
  return (
    <FormScreen title="Reset your password" note={sent ? undefined : 'We’ll email you a link to choose a new one.'}>
      {sent ? <Notice><T>If there’s an account for {email.trim()}, a link is on its way. It works for one hour.</T></Notice> : (
        <>
          <Field label="Email" value={email} onChangeText={setEmail} inputMode="email" autoComplete="email" autoCapitalize="none" autoCorrect={false} onSubmitEditing={submit} />
          <Problem>{problem}</Problem>
          <Button label={busy ? 'Sending…' : 'Send the link'} tone="primary" onPress={submit} disabled={busy} style={{ alignSelf: 'stretch' }} />
        </>
      )}
    </FormScreen>
  );
}
