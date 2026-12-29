import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { blockUser, reportUser, type ReportReason } from '@/api';
import { Button } from '@/components/controls';
import { Checkbox, Field, FormScreen, Notice, Problem, Radios, useAction } from '@/components/form';
import { refreshReviews } from '@/components/reviews';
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

/** Reports a person, or one of their reviews. */
export default function Report() {
  const { person, name, review } = useLocalSearchParams<{ person?: string; name?: string; review?: string }>();
  const { user, me } = useSession();
  const { busy, problem, setProblem, run } = useAction();
  const [reason, setReason] = useState<ReportReason>();
  const [details, setDetails] = useState('');
  const [block, setBlock] = useState(true);
  const [sent, setSent] = useState(false);

  if (!person || !name) return <Screen><Empty title="Nothing to report">Use the Report link next to a review or on a profile.</Empty></Screen>;
  const next = `/report?${new URLSearchParams({ person, name, ...(review && { review }) })}`;
  if (user === null) return <Redirect href={{ pathname: '/sign-in', params: { next } }} />;
  if (user && me === null) return <Redirect href={{ pathname: '/welcome', params: { next } }} />;

  const reviewId = review && /^\d{1,15}$/.test(review) ? Number(review) : null;
  function submit() {
    if (!reason) return setProblem('Pick a reason first.');
    run(async () => {
      await reportUser(person!, reviewId, reason, details);
      if (block) await blockUser(person!);
      setSent(true);
      if (block) refreshReviews();
    });
  }
  if (sent) {
    return (
      <FormScreen title="Report sent">
        <Notice><T>Thank you. A person will look at it.{block ? ` You and ${name} no longer see each other’s reviews.` : ''}</T></Notice>
        <Button label="Done" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={{ alignSelf: 'flex-start' }} />
      </FormScreen>
    );
  }
  return (
    <FormScreen title={reviewId ? `Report ${name}’s review` : `Report ${name}`} note="We don’t tell them who reported it.">
      <Radios label="Reason" options={REASONS} value={reason} onChange={(value) => { setReason(value); setProblem(null); }} />
      <Field label="Anything else we should know? (optional)" value={details} onChangeText={setDetails} tall maxLength={1000} />
      <Checkbox label={`Also block ${name}`} checked={block} onChange={setBlock} />
      <Problem>{problem}</Problem>
      <Button label={busy ? 'Sending…' : 'Send report'} tone="primary" onPress={submit} disabled={busy} style={{ alignSelf: 'stretch' }} />
    </FormScreen>
  );
}
