-- People's profiles, their ratings and reviews, and the tools to report and
-- block. Supabase Auth keeps emails and passwords; nothing here exposes them.
--
-- Everyone works on their own rows through the policies below. Functions in the
-- "private" schema see everything, and can't be called from outside.

create schema private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  username text not null
    check (username ~ '^[A-Za-z0-9_]{3,20}$')
    check (lower(username) not in ('admin', 'administrator', 'mod', 'moderator', 'support', 'help', 'staff', 'team', 'official', 'system')),
  bio text not null default '' check (length(bio) <= 300),
  created_at timestamptz not null default now()
);
create unique index profiles_username on profiles (lower(username));

-- One per person for each movie or show. A rating is a review with no text.
create table reviews (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references profiles on delete cascade,
  screen_title_id bigint not null references screen_titles,
  stars smallint not null check (stars between 1 and 5),
  body text not null default '' check (length(body) <= 5000),
  has_spoilers boolean not null default false,
  -- Set by hand to take a review down. Its writer still sees it, marked as
  -- removed, and can't edit, delete or replace it.
  is_removed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (screen_title_id, user_id)
);
create index reviews_user_id on reviews (user_id, created_at desc);

create table blocks (
  blocker_id uuid not null default auth.uid() references profiles on delete cascade,
  blocked_id uuid not null references profiles on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index blocks_blocked_id on blocks (blocked_id);

-- Keeps a copy of what was reported, so editing or deleting it hides nothing.
create table reports (
  id bigint generated always as identity primary key,
  reporter_id uuid references profiles on delete set null,
  reported_id uuid references profiles on delete set null,
  reported_username text not null,
  reported_bio text not null,
  review_id bigint references reviews on delete set null,
  review_body text,
  reason text not null check (reason in ('personal_info', 'harassment', 'creepy', 'spam', 'hate', 'spoiler', 'other')),
  details text not null default '' check (length(details) <= 1000),
  created_at timestamptz not null default now(),
  -- Set once a person has dealt with it.
  resolved_at timestamptz
);
create index reports_open on reports (created_at) where resolved_at is null;
create index reports_reporter_id on reports (reporter_id);
create index reports_reported_id on reports (reported_id);
create index reports_review_id on reports (review_id);

create function private.stamp_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger reviews_stamp_update before update on reviews
  for each row when ((old.stars, old.body, old.has_spoilers) is distinct from (new.stars, new.body, new.has_spoilers))
  execute function private.stamp_update();

create function private.has_blocked_me(person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from public.blocks where blocker_id = person and blocked_id = (select auth.uid()))
$$;
create function private.is_blocked(person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from public.blocks
    where (blocker_id, blocked_id) in ((person, (select auth.uid())), ((select auth.uid()), person)))
$$;

-- The same for everyone, whoever they have blocked.
create function private.title_rating(title_id bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('average', round(avg(stars), 1), 'count', count(*))
  from public.reviews where screen_title_id = title_id and not is_removed
$$;

create function private.is_released(title_id bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from public.title_cards where id = title_id and status = 'released')
$$;

alter table profiles enable row level security;
alter table reviews enable row level security;
alter table blocks enable row level security;
alter table reports enable row level security;

create policy "Anyone can read profiles, except of people who blocked them" on profiles for select
  using (not private.has_blocked_me(id));
create policy "People create their own profile" on profiles for insert with check (id = (select auth.uid()));
create policy "People edit their own profile" on profiles for update using (id = (select auth.uid()));

create policy "Anyone can read reviews, except of people blocked either way" on reviews for select
  using (user_id = (select auth.uid()) or (not is_removed and not private.is_blocked(user_id)));
create policy "People review titles that are out" on reviews for insert
  with check (user_id = (select auth.uid()) and not is_removed and private.is_released(screen_title_id));
create policy "People edit their own reviews" on reviews for update
  using (user_id = (select auth.uid()) and not is_removed);
create policy "People delete their own reviews" on reviews for delete
  using (user_id = (select auth.uid()) and not is_removed);

create policy "People see who they blocked" on blocks for select using (blocker_id = (select auth.uid()));
create policy "People block others" on blocks for insert with check (blocker_id = (select auth.uid()));
create policy "People unblock others" on blocks for delete using (blocker_id = (select auth.uid()));

-- Reports have no policy: only report_user() writes them and only the database
-- owner reads them.
revoke all on profiles, reviews, blocks, reports from anon, authenticated;
grant select on profiles, reviews to anon, authenticated;
grant select on blocks to anon;
grant insert (id, username, bio), update (username, bio) on profiles to authenticated;
grant insert (screen_title_id, stars, body, has_spoilers), update (stars, body, has_spoilers), delete on reviews to authenticated;
grant select, insert (blocked_id), delete on blocks to authenticated;

-- The signed-in person's own profile. Null until they pick a username.
create function get_me() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('username', username, 'bio', bio) from public.profiles where id = (select auth.uid())
$$;

create function save_profile(new_username text, new_bio text default '') returns void
language sql set search_path = '' as $$
  insert into public.profiles (id, username, bio) values (auth.uid(), btrim(new_username, E' \t\r\n'), btrim(new_bio, E' \t\r\n'))
  on conflict (id) do update set username = excluded.username, bio = excluded.bio
$$;

-- A title's rating, the visitor's own review, and everyone else's written ones.
create function get_reviews(title_id bigint, page_size int default 20, page_offset int default 0) returns jsonb
language sql stable set search_path = '' as $$
  with others as materialized (
    select r.id, r.user_id, p.username, r.stars, r.body, r.has_spoilers, r.created_at
    from public.reviews r join public.profiles p on p.id = r.user_id
    where r.screen_title_id = title_id and r.body <> '' and r.user_id is distinct from (select auth.uid())
  ),
  page as (
    select * from others order by created_at desc, id desc
    limit least(greatest(page_size, 1), 60) offset greatest(page_offset, 0)
  )
  select jsonb_build_object(
    'rating', private.title_rating(title_id),
    'is_open', private.is_released(title_id),
    'mine', (select jsonb_build_object('id', r.id, 'stars', r.stars, 'body', r.body, 'has_spoilers', r.has_spoilers,
        'is_removed', r.is_removed, 'created_at', r.created_at)
      from public.reviews r where r.screen_title_id = title_id and r.user_id = (select auth.uid())),
    'total', (select count(*) from others),
    'items', coalesce((select jsonb_agg(to_jsonb(page) order by created_at desc, id desc) from page), '[]'))
$$;

-- Leaves out what isn't given, so tapping a star doesn't touch the text.
create function save_review(title_id bigint, new_stars int, new_body text default null, new_has_spoilers boolean default null) returns void
language sql set search_path = '' as $$
  insert into public.reviews as r (screen_title_id, stars, body, has_spoilers)
  values (title_id, new_stars, coalesce(btrim(new_body, E' \t\r\n'), ''), coalesce(new_has_spoilers, false))
  on conflict (screen_title_id, user_id) do update set stars = excluded.stars,
    body = coalesce(btrim(new_body, E' \t\r\n'), r.body), has_spoilers = coalesce(new_has_spoilers, r.has_spoilers)
$$;

create function delete_review(title_id bigint) returns void
language sql set search_path = '' as $$
  delete from public.reviews where screen_title_id = title_id and user_id = auth.uid()
$$;

-- Someone's page. Null when there is no such person, or they blocked the visitor.
create function get_profile(wanted text, page_size int default 20, page_offset int default 0) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'username', p.username, 'bio', p.bio, 'created_at', p.created_at,
    'is_me', p.id is not distinct from (select auth.uid()),
    'is_blocked', exists (select from public.blocks b where b.blocker_id = (select auth.uid()) and b.blocked_id = p.id),
    'total', (select count(*) from public.reviews r where r.user_id = p.id),
    'written', (select count(*) from public.reviews r where r.user_id = p.id and r.body <> ''),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'stars', r.stars, 'body', r.body, 'has_spoilers', r.has_spoilers,
        'is_removed', r.is_removed, 'created_at', r.created_at, 'title', to_jsonb(c) - 'popularity') order by r.created_at desc, r.id desc)
      from (
        select * from public.reviews where user_id = p.id order by created_at desc, id desc
        limit least(greatest(page_size, 1), 60) offset greatest(page_offset, 0)
      ) r join public.title_cards c on c.id = r.screen_title_id), '[]'))
  from public.profiles p where lower(p.username) = lower(wanted)
$$;

create function get_blocked() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', b.blocked_id, 'username', p.username) order by b.created_at desc), '[]')
  from public.blocks b left join public.profiles p on p.id = b.blocked_id where b.blocker_id = (select auth.uid())
$$;

create function block_user(person uuid) returns void
language sql set search_path = '' as $$
  insert into public.blocks (blocked_id) values (person) on conflict do nothing
$$;

create function unblock_user(person uuid) returns void
language sql set search_path = '' as $$
  delete from public.blocks where blocker_id = auth.uid() and blocked_id = person
$$;

-- Reports a person, or one of their reviews. Reporting the same thing again
-- while the first report is open does nothing.
create function report_user(person uuid, reported_review bigint, why text, more text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if not exists (select from public.profiles where id = me) or me = person then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into public.reports (reporter_id, reported_id, reported_username, reported_bio, review_id, review_body, reason, details)
  select me, p.id, p.username, p.bio, r.id, r.body, why, btrim(more, E' \t\r\n')
  from public.profiles p left join public.reviews r on r.id = reported_review and r.user_id = p.id
  where p.id = person and (reported_review is null or r.id is not null)
    and not exists (select from public.reports o where o.reporter_id = me and o.reported_id = person
      and o.review_id is not distinct from reported_review and o.resolved_at is null);
end $$;

-- Deletes the signed-in person's account with their profile, ratings and reviews.
create function delete_account() returns void
language sql security definer set search_path = '' as $$
  delete from auth.users where id = auth.uid()
$$;

revoke execute on all functions in schema private from public;
grant execute on function private.has_blocked_me, private.is_blocked, private.title_rating, private.is_released to anon, authenticated;
revoke execute on function get_me, save_profile, get_reviews, save_review, delete_review, get_profile, get_blocked,
  block_user, unblock_user, report_user, delete_account from public, anon;
grant execute on function get_reviews, get_profile to anon, authenticated;
grant execute on function get_me, save_profile, save_review, delete_review, get_blocked,
  block_user, unblock_user, report_user, delete_account to authenticated;
