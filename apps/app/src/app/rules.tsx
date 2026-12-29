import { Points, Section, TextPage } from '@/components/text-page';
import { T } from '@/components/text';
import { APP_NAME, CONTACT_EMAIL } from '@/config';

export default function Rules() {
  return (
    <TextPage title="Community rules" updated="December 29, 2026">
      <T>{APP_NAME} is a place to talk about books and what gets made from them. You can love or hate an adaptation as loudly as you like. These rules are about how we treat each other.</T>
      <Section heading="Please do">
        <Points>
          {[
            'Argue with the opinion, not the person.',
            'Mark spoilers, for the book as well as the movie or show. Keep them out of thread titles.',
            'Stay close to the topic of the thread. Open a new one, or a subthread, for something else.',
            'Say where a rumor comes from when you share one.',
          ]}
        </Points>
      </Section>
      <Section heading="Not allowed">
        <Points>
          {[
            'Harassment, bullying, threats, or getting others to pile on someone.',
            'Hate speech, or attacks on people for who they are.',
            'Personal information, yours or anyone else’s: full names, addresses, phone numbers, schools, workplaces or private photos.',
            'Sexual content, sexual comments about other members, and asking anyone under 18 for photos, personal details or private contact.',
            'Spam, scams, advertising, or posting the same thing again and again.',
            'Pretending to be someone else, or using several accounts to rate or argue.',
            'Links to pirated books, movies or shows, and anything else that is illegal.',
          ]}
        </Points>
      </Section>
      <Section heading="Who can join">
        <T>You need to be 13 or older.</T>
      </Section>
      <Section heading="If someone breaks a rule">
        <T>Use the Report link on their post or profile. We don’t tell them who reported it. You can also block them, and then neither of you sees what the other posts.</T>
        <T>A moderator can take a post down or ban an account. If someone may be in danger, contact your local emergency services first.</T>
        <T>If you think we got it wrong, write to {CONTACT_EMAIL}.</T>
      </Section>
      <Section heading="Posting limits">
        <T>There is a limit to how much one person can post in an hour and in a day. It’s there to stop floods, and most people never reach it.</T>
      </Section>
    </TextPage>
  );
}
