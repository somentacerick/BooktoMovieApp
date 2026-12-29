-- The adaptation catalog: books, the movies and shows made from them, and the
-- link between the two. Ratings, reviews and threads will hang off adaptations.

create type media_type as enum ('movie', 'tv');
create type adaptation_status as enum ('rumored', 'confirmed', 'in_production', 'released', 'canceled');

create table books (
  id bigint generated always as identity primary key,
  wikidata_id text unique,
  openlibrary_id text,
  title text not null,
  authors text[] not null default '{}',
  first_published_year int,
  -- Open Library cover number: https://covers.openlibrary.org/b/id/<id>-L.jpg
  cover_id bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Two Wikidata books can point at one Open Library work (a novel and its
-- series), so this ID is only unique among books Wikidata doesn't know.
create unique index books_openlibrary_only on books (openlibrary_id) where wikidata_id is null;
create index books_openlibrary_id on books (openlibrary_id);

create table screen_titles (
  id bigint generated always as identity primary key,
  media_type media_type not null,
  tmdb_id int not null,
  title text not null,
  original_title text not null,
  overview text,
  -- Release date for movies, first air date for TV.
  release_date date,
  tmdb_status text not null,
  -- Image paths: https://image.tmdb.org/t/p/w500<path>
  poster_path text,
  backdrop_path text,
  original_language text,
  genres text[] not null default '{}',
  -- Directors for movies, creators for TV.
  directors text[] not null default '{}',
  "cast" jsonb not null default '[]',
  runtime_minutes int,
  season_count int,
  episode_count int,
  popularity real not null default 0,
  imdb_id text,
  wikidata_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (media_type, tmdb_id)
);
create index screen_titles_release_date on screen_titles (release_date);
create index screen_titles_popularity on screen_titles (popularity desc);

create table adaptations (
  id bigint generated always as identity primary key,
  book_id bigint not null references books,
  -- Empty for an early rumor that has no movie or show record yet.
  screen_title_id bigint references screen_titles,
  working_title text,
  status adaptation_status not null,
  status_source_url text,
  status_changed_at timestamptz not null default now(),
  -- Set when a person chose the status, so the import leaves it alone.
  status_is_manual boolean not null default false,
  link_source text not null check (link_source in ('wikidata', 'title_match', 'manual')),
  -- Set to hide a wrong link. The import never shows it again.
  is_hidden boolean not null default false,
  -- When the import last found this link. Old values are worth checking.
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  check (screen_title_id is not null or working_title is not null),
  unique (book_id, screen_title_id)
);
create index adaptations_screen_title_id on adaptations (screen_title_id);
create index adaptations_status on adaptations (status);

create table status_updates (
  id bigint generated always as identity primary key,
  adaptation_id bigint not null references adaptations on delete cascade,
  old_status adaptation_status,
  new_status adaptation_status not null,
  source_url text,
  created_at timestamptz not null default now()
);
create index status_updates_adaptation_id on status_updates (adaptation_id, created_at desc);

-- Titles TMDB says come from a book, where the book has to be picked by hand.
create table match_reviews (
  screen_title_id bigint primary key references screen_titles on delete cascade,
  reason text not null,
  source_authors text[] not null default '{}',
  suggestions jsonb not null default '[]',
  -- Set when a person decides there is no book to link.
  is_dismissed boolean not null default false,
  created_at timestamptz not null default now()
);

create function stamp_status_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.status_changed_at := now();
  return new;
end $$;

create function record_status_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into public.status_updates (adaptation_id, old_status, new_status, source_url)
  values (new.id, case when tg_op = 'UPDATE' then old.status end, new.status, new.status_source_url);
  return null;
end $$;

create trigger adaptations_stamp_status before update on adaptations
  for each row when (old.status is distinct from new.status) execute function stamp_status_change();
create trigger adaptations_record_new_status after insert on adaptations
  for each row execute function record_status_change();
create trigger adaptations_record_changed_status after update on adaptations
  for each row when (old.status is distinct from new.status) execute function record_status_change();

-- Anyone can read the catalog. Nobody can write to it through the app: with no
-- write policy, only the import and the database owner can.
alter table books enable row level security;
alter table screen_titles enable row level security;
alter table adaptations enable row level security;
alter table status_updates enable row level security;
alter table match_reviews enable row level security;

create policy "Anyone can read books" on books for select using (true);
create policy "Anyone can read screen titles" on screen_titles for select using (true);
create policy "Anyone can read visible adaptations" on adaptations for select using (not is_hidden);
create policy "Anyone can read status history of visible adaptations" on status_updates for select
  using (exists (select 1 from adaptations a where a.id = adaptation_id and not a.is_hidden));

do $$
begin
  if exists (select from pg_roles where rolname = 'anon') then
    grant select on books, screen_titles, adaptations, status_updates to anon, authenticated;
  end if;
end $$;
