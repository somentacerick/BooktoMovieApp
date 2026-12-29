-- Handling reports: who may do it, taking reviews down, and banning accounts.
--
-- Moderators are added by hand, once they have an account:
--   insert into private.moderators select id from auth.users where email = '...';

create table private.moderators (
  user_id uuid primary key references auth.users on delete cascade
);

-- While someone is banned, nobody else sees their profile, ratings or reviews,
-- and they can't sign in or change anything. Lifting the ban brings it all back.
create table private.bans (
  user_id uuid primary key references public.profiles on delete cascade,
  created_at timestamptz not null default now()
);

create function private.is_moderator() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from private.moderators where user_id = (select auth.uid()))
$$;

create function private.is_banned(person uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from private.bans where user_id = person)
$$;

create function private.require_moderator() returns void
language plpgsql stable set search_path = '' as $$
begin
  if not private.is_moderator() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
end $$;

-- Someone banned stays signed in for up to an hour, until their session next
-- has to be renewed, so the rules check for bans as well.
alter policy "Anyone can read profiles, except of people who blocked them" on profiles
  using (id = (select auth.uid()) or not (private.has_blocked_me(id) or private.is_banned(id)));
alter policy "People edit their own profile" on profiles
  using (id = (select auth.uid()) and not private.is_banned(id));
alter policy "Anyone can read reviews, except of people blocked either way" on reviews
  using (user_id = (select auth.uid()) or not (is_removed or private.is_blocked(user_id) or private.is_banned(user_id)));
alter policy "People review titles that are out" on reviews
  with check (user_id = (select auth.uid()) and not is_removed and not private.is_banned(user_id) and private.is_released(screen_title_id));
alter policy "People edit their own reviews" on reviews
  using (user_id = (select auth.uid()) and not is_removed and not private.is_banned(user_id));
alter policy "People delete their own reviews" on reviews
  using (user_id = (select auth.uid()) and not is_removed and not private.is_banned(user_id));

create or replace function private.title_rating(title_id bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('average', round(avg(stars), 1), 'count', count(*))
  from public.reviews where screen_title_id = title_id and not is_removed and not private.is_banned(user_id)
$$;

create or replace function get_me() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('username', username, 'bio', bio, 'is_moderator', private.is_moderator())
  from public.profiles where id = (select auth.uid())
$$;

create or replace function report_user(person uuid, reported_review bigint, why text, more text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if not exists (select from public.profiles where id = me) or me = person or private.is_banned(me) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into public.reports (reporter_id, reported_id, reported_username, reported_bio, review_id, review_body, reason, details)
  select me, p.id, p.username, p.bio, r.id, r.body, why, btrim(more, E' \t\r\n')
  from public.profiles p left join public.reviews r on r.id = reported_review and r.user_id = p.id
  where p.id = person and (reported_review is null or r.id is not null)
    and not exists (select from public.reports o where o.reporter_id = me and o.reported_id = person
      and o.review_id is not distinct from reported_review and o.resolved_at is null);
end $$;

-- Not while banned, or the same email could sign up again.
create or replace function delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.is_banned(auth.uid()) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  delete from auth.users where id = auth.uid();
end $$;

-- What was reported, with everyone's reports about the same review or profile
-- together. Open ones start with the longest waiting, handled ones with the
-- latest. A review that was deleted since only exists as the reports' copy.
create function get_reports(handled boolean default false, page_size int default 20, page_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_moderator();
  return (
    with cases as materialized (
      select min(r.id) as id, r.reported_id, r.review_id, r.review_body is not null as is_review,
        max(r.reported_username) as reported_username, min(r.created_at) as since, max(r.resolved_at) as handled_at,
        jsonb_agg(jsonb_build_object('id', r.id, 'reason', r.reason, 'details', r.details, 'created_at', r.created_at,
          'reporter', reporter.username, 'username', r.reported_username, 'bio', r.reported_bio, 'body', r.review_body)
          order by r.created_at, r.id) as reports
      from public.reports r left join public.profiles reporter on reporter.id = r.reporter_id
      where (r.resolved_at is not null) = handled
      group by r.reported_id, r.review_id, r.review_body is not null,
        case when r.review_id is null then r.review_body end,
        case when r.reported_id is null then r.reported_username end
    ),
    page as (
      select row_number() over (order by case when handled then handled_at end desc, since, id) as position, *
      from cases order by position
      limit least(greatest(page_size, 1), 60) offset greatest(page_offset, 0)
    )
    select jsonb_build_object(
      'total', (select count(*) from cases),
      'items', coalesce(jsonb_agg(jsonb_build_object(
        'id', page.id, 'is_review', page.is_review, 'reports', page.reports, 'handled_at', page.handled_at,
        'username', coalesce(p.username, page.reported_username),
        -- Null once they deleted their account.
        'person', case when p.id is not null then jsonb_build_object('id', p.id, 'bio', p.bio, 'created_at', p.created_at,
          'is_banned', private.is_banned(p.id),
          'is_moderator', exists (select from private.moderators m where m.user_id = p.id),
          'removed', (select count(*) from public.reviews o where o.user_id = p.id and o.is_removed)) end,
        'review', case when v.id is not null then jsonb_build_object('id', v.id, 'stars', v.stars, 'body', v.body,
          'has_spoilers', v.has_spoilers, 'is_removed', v.is_removed, 'created_at', v.created_at,
          'title', jsonb_build_object('id', t.id, 'media_type', t.media_type, 'title', t.title)) end
      ) order by page.position), '[]'))
    from page
    left join public.profiles p on p.id = page.reported_id
    left join public.reviews v on v.id = page.review_id
    left join public.screen_titles t on t.id = v.screen_title_id);
end $$;

-- Closes only the reports the moderator was looking at, not ones sent since.
create function dismiss_reports(report_ids bigint[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_moderator();
  update public.reports set resolved_at = now() where id = any (report_ids) and resolved_at is null;
end $$;

-- Takes a review down and closes the reports about it, or puts it back.
create function set_review_removed(review bigint, removed boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_moderator();
  update public.reviews set is_removed = removed where id = review;
  if removed then
    update public.reports set resolved_at = now() where review_id = review and resolved_at is null;
  end if;
end $$;

-- Bans someone and closes every report about them, or lifts the ban.
create function set_banned(person uuid, banned boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_moderator();
  if exists (select from private.moderators where user_id = person) then
    raise exception 'moderators can''t be banned' using errcode = '42501';
  end if;
  if banned then
    insert into private.bans (user_id) values (person) on conflict do nothing;
    update public.reports set resolved_at = now() where reported_id = person and resolved_at is null;
  else
    delete from private.bans where user_id = person;
  end if;
  -- Supabase Auth refuses to sign them in until then. It can't read "infinity".
  update auth.users set banned_until = case when banned then now() + interval '100 years' end where id = person;
end $$;

create function get_banned() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_moderator();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'username', p.username, 'banned_at', b.created_at)
    order by b.created_at desc), '[]') from private.bans b join public.profiles p on p.id = b.user_id);
end $$;

revoke all on private.moderators, private.bans from public, anon, authenticated;
revoke execute on function private.is_moderator, private.is_banned, private.require_moderator from public;
grant execute on function private.is_banned to anon, authenticated;
grant execute on function private.is_moderator to authenticated;
revoke execute on function get_reports, dismiss_reports, set_review_removed, set_banned, get_banned from public, anon;
grant execute on function get_reports, dismiss_reports, set_review_removed, set_banned, get_banned to authenticated;
