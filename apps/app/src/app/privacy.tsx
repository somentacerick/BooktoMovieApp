import { Points, Section, TextPage } from '@/components/text-page';
import { T } from '@/components/text';
import { APP_NAME, CONTACT_EMAIL } from '@/config';

/** Has to match what the site really does. Update it along with any change to what is stored or who gets it. */
export default function Privacy() {
  return (
    <TextPage title="Privacy policy" updated="December 29, 2026">
      <T>{APP_NAME} is run by one independent developer. This page says what we know about you, why, and how to remove it. You can look around without an account.</T>
      <Section heading="What we keep if you have an account">
        <Points>
          {[
            'Your email address and password. The password is stored scrambled, so nobody can read it.',
            'Your username, and what you write about yourself on your profile.',
            'Your ratings, reviews, threads and replies.',
            'Who you blocked, and the reports you send.',
            'When you signed up and signed in, with the internet address (IP address) and browser you used. This keeps accounts safe.',
            'When you last posted, for one day or until you next post, to stop people from flooding the site.',
          ]}
        </Points>
      </Section>
      <Section heading="Who can see it">
        <T>Your username, what you wrote about yourself, and everything you post are public, also to people without an account. Your email address is never shown on the site.</T>
        <T>Moderators see reports, including who sent them. We don’t tell the person who was reported.</T>
        <T>We don’t sell your information, and we only use your email address for your account, such as confirming it or resetting your password.</T>
      </Section>
      <Section heading="Companies that help run the site">
        <Points>
          {[
            'Supabase stores accounts and everything people post.',
            'GitHub sends the website’s pages to your browser.',
            'Google sends our account emails.',
            'TMDB and Open Library (part of the Internet Archive) send the posters and book covers straight to your browser.',
          ]}
        </Points>
        <T>Like any website you visit, these companies see your IP address and browser when your device connects to them. Google gets your email address when we write to you. They may store information in other countries.</T>
      </Section>
      <Section heading="Cookies and ads">
        <T>We keep you signed in with a small piece of data stored in your browser. Signing out removes it. We don’t use tracking cookies or analytics, and there are no ads yet. We’ll update this page before any ads appear.</T>
      </Section>
      <Section heading="Changing or deleting your information">
        <T>You can edit or delete your posts, and change your profile, at any time. “Delete account” in Settings deletes your account, profile, ratings, reviews, threads and replies for good. Deleting a thread also deletes the replies in it.</T>
        <T>Two things can stay. If you or something you posted was reported, we keep the report with a copy of what was reported, so we can deal with it. And a banned account can’t delete itself, which stops the same person from signing up again. The companies above may also keep their own logs for a while.</T>
        <T>For a copy of your information, or help deleting it, write to {CONTACT_EMAIL}. Depending on where you live, you may have other rights, and you can complain to your local privacy regulator.</T>
      </Section>
      <Section heading="Children">
        <T>The site is for people aged 13 and over. If you think a younger child has an account, write to us and we’ll delete it.</T>
      </Section>
      <Section heading="Changes">
        <T>If this policy changes, we’ll update this page and the date at the top.</T>
      </Section>
    </TextPage>
  );
}
