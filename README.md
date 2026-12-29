# Book to Movie App

An app for finding, rating and discussing movies and TV series based on books.

| Folder | What's in it |
| --- | --- |
| `packages/catalog-import` | Builds the catalog of books, movies, shows and the links between them |
| `apps/app` | The website, and later the iPhone and Android apps, from the same code (Expo) |
| `supabase/migrations` | The database tables, and the functions the app reads from |

## Running the website

You need Node 22.18 or newer. Run `npm install`, then `npm run web`. It reads the live catalog. To use another database, set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_KEY` (the publishable key, never the secret one).

Every change to `main` goes online through `.github/workflows/website.yml`. New files in `supabase/migrations` have to be run on the database before the change that needs them is merged.

The app's name is a placeholder, set in `apps/app/src/config.ts` and `apps/app/app.config.ts`. "Ad space" boxes mark where ads will go.

## Accounts, reviews and discussions

Supabase Auth handles sign-up, sign-in and passwords. Profiles, reviews, blocks and reports are in `supabase/migrations/20261230000000_accounts_reviews.sql`, along with the rules for who may see and change what. Threads and replies are in `20270101000000_threads.sql`, with the same rules, and subthreads in `20270102000000_subthreads.sql`.

In the Supabase dashboard, under Authentication:

- **URL Configuration:** the Site URL is the website's address, and Redirect URLs has the same address followed by `**`. Links in emails only work with both.
- **Emails:** Supabase's own email service only writes to members of the Supabase team, twice an hour. Before launch, connect an email service under SMTP Settings and turn on "Confirm email" under Sign In / Providers. Sign-up works with that setting on or off.

Moderators get a Reports button on their own profile, where they can dismiss reports, take posts down and ban people, and undo the last two. To make someone a moderator, have them sign up, then run this in the Supabase SQL editor with their email:

```sql
insert into private.moderators select id from auth.users where email = 'them@example.com';
```

How much one person may post in an hour and a day is set in `20270103000000_posting_limits.sql`.

The privacy policy (`apps/app/src/app/privacy.tsx`) says what is stored and who gets it, so update it with any change to either. The contact address on it is in `apps/app/src/config.ts`.

Ban people from that page, not under Authentication > Users. Only the page also hides what they posted.

## Building the catalog

You need Node 22.18 or newer.

1. Run `npm install`.
2. Copy `.env.example` to `.env` and fill in `TMDB_TOKEN`.
3. Run `npm run import -- build`. The first run takes about an hour, most of it waiting on Open Library's limit of one request a second. If it stops, run it again and it carries on. Later runs only fetch what's new or old.

The result is `packages/catalog-import/data/catalog.json`.

To put it in a database, run the files in `supabase/migrations` on it, set `DATABASE_URL` (or `SUPABASE_PROJECT_REF` and `SUPABASE_ACCESS_TOKEN`) in `.env`, and run `npm run import -- load`. Loading again updates the same rows. It never deletes anything, and it keeps links you hid and statuses you set by hand.

## How books and titles are matched

1. **Wikidata** says which movies and shows are based on which books. Plays, manga, comics, older films and games are left out (`src/classify.ts`).
2. **TMDB** tags titles as "based on novel or book" without saying which book. The import looks for a book with the same title by the author TMDB credits, first among the Wikidata books, then in **Open Library**.
3. Everything else goes to `match_reviews`, for a person to pick the book.

A title counts as released only once its release date has passed, whatever TMDB's status says.

## Tests

`npm test` and `npm run typecheck`. The database test only runs when `TEST_DATABASE_URL` points to an **empty throwaway** Postgres database, because it wipes it.

## Data terms

- **TMDB:** the free key is for non-commercial use. Ads or Premium need a commercial license first. The app must show the TMDB logo and "This product uses the TMDB API but is not endorsed or certified by TMDB."
- **Downloaded data** stays in `packages/catalog-import/data`, which git ignores. Don't commit it: this repository may be public.
