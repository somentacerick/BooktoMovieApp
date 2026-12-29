import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { blockUser, reportUser, type PostKind, type ReportReason } from '@/api';
import { Button } from '@/components/controls';
import { Checkbox, Field, FormScreen, Notice, Problem, Radios, useAction } from '@/components/form';
import { refreshPosts } from '@/components/reviews';
import { Screen } from '@/components/shell';
import { Empty } from '@/components/states';
import { T } from '@/components/text';
import { useSession } from '@/session';

const REASONS = [
  ['personal_info', 'Sharing personal info (address, phone, school…)'],
  ['harassment', 'Harassment or bullying'],
  ['creepy', 'Creepy or inappropriate'],
  ['spam', 'Scam, spam or suspicious link'],
  ['hate', 'Hate speech'],
  ['spoiler', 'Unmarked spoiler'],
  ['other', 'Something else'],
] as const satisfies readonly (readonly [ReportReason, string])[];

const KINDS: readonly string[] = ['review', 'thread', 'reply'] satisfies PostKind[];

/** Reports a person, or one thing they posted. */
export default function Report() {
  const { person, name, kind, id } = useLocalSearchParams<{ person?: string; name?: string; kind?: string; id?: string }>();
  const { user, me } = useSession();
  const { busy, problem, setProblem, run } = useAction();
  const [reason, setReason] = useState<ReportReason>();
  const [details, setDetails] = useState('');
  const [block, setBlock] = useState(true);
  const [sent, setSent] = useState(false);

  if (!person || !name) return <Screen><Empty title="Nothing to report">Use the Report link next to a post or on a profile.</Empty></Screen>;
  const next = `/report?${new URLSearchParams({ person, name, ...(kind && { kind }), ...(id && { id }) })}`;
  if (user === null) return <Redirect href={{ pathname: '/sign-in', params: { next } }} />;
  if (user && me === null) return <Redirect href={{ pathname: '/welcome', params: { next } }} />;

  const post = kind && KINDS.includes(kind) && id && /^\d{1,15}$/.test(id) ? { kind: kind as PostKind, id: Number(id) } : null;
  function submit() {
    if (!reason) return setProblem('Pick a reason first.');
    run(async () => {
      await reportUser(person!, post, reason, details);
      if (block) await blockUser(person!);
      setSent(true);
      if (block) refreshPosts();
    });
  }
  if (sent) {
    return (
      <FormScreen title="Report sent">
        <Notice><T>Thank you. A person will look at it.{block ? ` You and ${name} no longer see each other’s posts.` : ''}</T></Notice>
        <Button label="Done" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={{ alignSelf: 'flex-start' }} />
      </FormScreen>
    );
  }
  return (
    <FormScreen title={post ? `Report ${name}’s ${post.kind}` : `Report ${name}`} note="We don’t tell them who reported it.">
      <Radios label="Reason" options={REASONS} value={reason} onChange={(value) => { setReason(value); setProblem(null); }} />
      <Field label="Anything else we should know? (optional)" value={details} onChangeText={setDetails} tall maxLength={1000} />
      <Checkbox label={`Also block ${name}`} checked={block} onChange={setBlock} />
      <Problem>{problem}</Problem>
      <Button label={busy ? 'Sending…' : 'Send report'} tone="primary" onPress={submit} disabled={busy} style={{ alignSelf: 'stretch' }} />
    </FormScreen>
  );
}
