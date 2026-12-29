-- Discussion threads about a movie or show, with replies. They can be reported,
-- hidden by blocks and bans, and taken down, the same way as reviews.

create table threads (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references profiles on delete cascade,
  screen_title_id bigint not null references screen_titles,
  subject text not null check (length(subject) <= 150 and length(btrim(subject, E' \t\r\n')) >= 3),
  body text not null default '' check (length(body) <= 5000),
  has_spoilers boolean not null default false,
  -- As for reviews: its writer still sees it, but can't change or delete it.
  is_removed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- When it was started or last replied to.
  active_at timestamptz not null default now()
);
create index threads_active on threads (active_at desc, id desc);
create index threads_screen_title_id on threads (screen_title_id, active_at desc);
create index threads_user_id on threads (user_id, active_at desc);

create table replies (
  id bigint generated always as identity primary key,
  thread_id bigint not null references threads on delete cascade,
  user_id uuid not null default auth.uid() references profiles on delete cascade,
  -- The reply this one sits under. Only one level deep. Not a foreign key,
  -- because answers stay where they are after what they answered is deleted.
  parent_id bigint,
  body text not null check (length(body) <= 5000 and btrim(body, E' \t\r\n') <> ''),
  has_spoilers boolean not null default false,
  is_removed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index replies_in_order on replies (thread_id, coalesce(parent_id, id), id);
create index replies_user_id on replies (user_id);

create trigger threads_stamp_update before update on threads
  for each row when ((old.subject, old.body, old.has_spoilers) is distinct from (new.subject, new.body, new.has_spoilers))
  execute function private.stamp_update();
create trigger replies_stamp_update before update on replies
  for each row when ((old.body, old.has_spoilers) is distinct from (new.body, new.has_spoilers))
  execute function private.stamp_update();

create function private.stamp_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.threads set active_at = new.created_at where id = new.thread_id;
  return null;
end $$;
create trigger replies_stamp_activity after insert on replies
  for each row execute function private.stamp_activity();

-- Whether the visitor may answer here: they can see both the thread and the
-- reply they are answering, and neither was taken down.
create function private.can_reply(thread bigint, parent bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from public.threads t where t.id = thread
      and not (t.is_removed or private.is_blocked(t.user_id) or private.is_banned(t.user_id)))
    and (parent is null or exists (select from public.replies r where r.id = parent and r.thread_id = thread and r.parent_id is null
      and not (r.is_removed or private.is_blocked(r.user_id) or private.is_banned(r.user_id))))
$$;

alter table threads enable row level security;
alter table replies enable row level security;

create policy "Anyone can read threads, except of people blocked either way" on threads for select
  using (user_id = (select auth.uid()) or not (is_removed or private.is_blocked(user_id) or private.is_banned(user_id)));
create policy "People start threads" on threads for insert
  with check (user_id = (select auth.uid()) and not is_removed and not private.is_banned(user_id));
create policy "People edit their own threads" on threads for update
  using (user_id = (select auth.uid()) and not is_removed and not private.is_banned(user_id));
create policy "People delete their own threads" on threads for delete
  using (user_id = (select auth.uid()) and not is_removed and not private.is_banned(user_id));

create policy "Anyone can read replies, except of people blocked either way" on replies for select
  using (exists (select from threads t where t.id = thread_id)
    and (user_id = (select auth.uid()) or not (is_removed or private.is_blocked(user_id) or private.is_banned(user_id))));
create policy "People reply" on replies for insert
  with check (user_id = (select auth.uid()) and not is_removed and not private.is_banned(user_id) and private.can_reply(thread_id, parent_id));
create policy "People edit their own replies" on replies for update
  using (user_id = (select auth.uid()) and not is_removed and not private.is_banned(user_id));
create policy "People delete their own replies" on replies for delete
  using (user_id = (select auth.uid()) and not is_removed and not private.is_banned(user_id));

revoke all on threads, replies from anon, authenticated;
grant select on threads, replies to anon, authenticated;
grant insert (screen_title_id, subject, body, has_spoilers), update (subject, body, has_spoilers), delete on threads to authenticated;
grant insert (thread_id, parent_id, body, has_spoilers), update (body, has_spoilers), delete on replies to authenticated;

-- Threads with the latest activity first: all of them, those about one title,
-- or those one person started.
create function get_threads(title_id bigint default null, person uuid default null, page_size int default 20, page_offset int default 0) returns jsonb
language sql stable set search_path = '' set jit = off as $$
  with found as materialized (
    select * from public.threads t
    where (title_id is null or t.screen_title_id = title_id) and (person is null or t.user_id = person)
  ),
  page as (
    select * from found order by active_at desc, id desc
    limit least(greatest(page_size, 1), 60) offset greatest(page_offset, 0)
  )
  select jsonb_build_object(
    'total', (select count(*) from found),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'subject', t.subject, 'username', p.username, 'has_spoilers', t.has_spoilers,
        'is_removed', t.is_removed, 'active_at', t.active_at,
        'replies', (select count(*) from public.replies r where r.thread_id = t.id),
        'title', to_jsonb(c) - 'popularity') order by t.active_at desc, t.id desc)
      from page t join public.profiles p on p.id = t.user_id join public.title_cards c on c.id = t.screen_title_id), '[]'))
$$;

-- A thread and its replies, oldest first, each followed by the answers to it.
-- Null when there is no such thread, or the visitor may not see it. An answer
-- can come without the reply it sits under, when that one is gone or hidden.
create function get_thread(wanted_id bigint, page_size int default 40, page_offset int default 0) returns jsonb
language sql stable set search_path = '' set jit = off as $$
  select jsonb_build_object(
    'id', t.id, 'subject', t.subject, 'body', t.body, 'has_spoilers', t.has_spoilers, 'is_removed', t.is_removed,
    'created_at', t.created_at, 'is_edited', t.updated_at > t.created_at,
    'user_id', t.user_id, 'username', p.username, 'is_mine', t.user_id is not distinct from (select auth.uid()),
    'title', to_jsonb(c) - 'popularity',
    'total', (select count(*) from public.replies r where r.thread_id = t.id),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'parent_id', r.parent_id, 'body', r.body, 'has_spoilers', r.has_spoilers,
        'is_removed', r.is_removed, 'created_at', r.created_at, 'is_edited', r.updated_at > r.created_at,
        'user_id', r.user_id, 'username', rp.username, 'is_mine', r.user_id is not distinct from (select auth.uid()))
        order by coalesce(r.parent_id, r.id), r.id)
      from (
        select * from public.replies where thread_id = t.id order by coalesce(parent_id, id), id
        limit least(greatest(page_size, 1), 100) offset greatest(page_offset, 0)
      ) r join public.profiles rp on rp.id = r.user_id), '[]'))
  from public.threads t join public.profiles p on p.id = t.user_id join public.title_cards c on c.id = t.screen_title_id
  where t.id = wanted_id
$$;

create function start_thread(title_id bigint, new_subject text, new_body text default '', new_has_spoilers boolean default false) returns bigint
language sql set search_path = '' as $$
  insert into public.threads (screen_title_id, subject, body, has_spoilers)
  values (title_id, btrim(new_subject, E' \t\r\n'), btrim(new_body, E' \t\r\n'), new_has_spoilers)
  returning id
$$;

create function edit_thread(thread bigint, new_subject text, new_body text, new_has_spoilers boolean) returns void
language sql set search_path = '' as $$
  update public.threads set subject = btrim(new_subject, E' \t\r\n'), body = btrim(new_body, E' \t\r\n'), has_spoilers = new_has_spoilers
  where id = thread and user_id = auth.uid()
$$;

-- Takes the replies in it along.
create function delete_thread(thread bigint) returns void
language sql set search_path = '' as $$
  delete from public.threads where id = thread and user_id = auth.uid()
$$;

create function add_reply(thread bigint, new_body text, new_has_spoilers boolean default false, parent bigint default null) returns bigint
language sql set search_path = '' as $$
  insert into public.replies (thread_id, parent_id, body, has_spoilers)
  values (thread, parent, btrim(new_body, E' \t\r\n'), new_has_spoilers)
  returning id
$$;

create function edit_reply(reply bigint, new_body text, new_has_spoilers boolean) returns void
language sql set search_path = '' as $$
  update public.replies set body = btrim(new_body, E' \t\r\n'), has_spoilers = new_has_spoilers
  where id = reply and user_id = auth.uid()
$$;

create function delete_reply(reply bigint) returns void
language sql set search_path = '' as $$
  delete from public.replies where id = reply and user_id = auth.uid()
$$;

-- Reports can now be about a thread or a reply too.
alter table reports rename column review_body to body;
alter table reports
  add column kind text not null default 'profile' check (kind in ('profile', 'review', 'thread', 'reply')),
  add column thread_id bigint references threads on delete set null,
  add column reply_id bigint references replies on delete set null;
update reports set kind = 'review' where body is not null;
alter table reports alter column kind drop default;
create index reports_thread_id on reports (thread_id);
create index reports_reply_id on reports (reply_id);

-- Reports a person, or one thing they posted. Reporting the same thing again
-- while the first report is open does nothing.
drop function report_user(uuid, bigint, text, text);
create function report_user(person uuid, why text, more text default '',
  reported_review bigint default null, reported_thread bigint default null, reported_reply bigint default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if not exists (select from public.profiles where id = me) or me = person or private.is_banned(me) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into public.reports (reporter_id, reported_id, reported_username, reported_bio, kind, review_id, thread_id, reply_id, body, reason, details)
  select me, p.id, p.username, p.bio, post.kind, reported_review, reported_thread, reported_reply, post.body, why, btrim(more, E' \t\r\n')
  from public.profiles p join (
    select 'profile' as kind, person as user_id, null as body where num_nonnulls(reported_review, reported_thread, reported_reply) = 0
    union all select 'review', user_id, body from public.reviews where id = reported_review
    union all select 'thread', user_id, concat_ws(E'\n\n', subject, nullif(body, '')) from public.threads where id = reported_thread
    union all select 'reply', user_id, body from public.replies where id = reported_reply
  ) post on post.user_id = p.id
  where p.id = person and num_nonnulls(reported_review, reported_thread, reported_reply) <= 1
    and not exists (select from public.reports o where o.reporter_id = me and o.reported_id = person and o.kind = post.kind
      and (o.review_id, o.thread_id, o.reply_id) is not distinct from (reported_review, reported_thread, reported_reply) and o.resolved_at is null);
end $$;

-- As before, with threads and replies.
create or replace function get_reports(handled boolean default false, page_size int default 20, page_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_moderator();
  return (
    with all_reports as (
      select *, coalesce(review_id, thread_id, reply_id) as post_id from public.reports where (resolved_at is not null) = handled
    ),
    cases as materialized (
      select min(r.id) as id, r.reported_id, r.kind, r.post_id,
        max(r.reported_username) as reported_username, min(r.created_at) as since, max(r.resolved_at) as handled_at,
        jsonb_agg(jsonb_build_object('id', r.id, 'reason', r.reason, 'details', r.details, 'created_at', r.created_at,
          'reporter', reporter.username, 'username', r.reported_username, 'bio', r.reported_bio, 'body', r.body)
          order by r.created_at, r.id) as reports
      from all_reports r left join public.profiles reporter on reporter.id = r.reporter_id
      group by r.reported_id, r.kind, r.post_id,
        case when r.post_id is null then r.body end,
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
        'id', page.id, 'kind', page.kind, 'reports', page.reports, 'handled_at', page.handled_at,
        'username', coalesce(p.username, page.reported_username),
        -- Null once they deleted their account.
        'person', case when p.id is not null then jsonb_build_object('id', p.id, 'bio', p.bio, 'created_at', p.created_at,
          'is_banned', private.is_banned(p.id),
          'is_moderator', exists (select from private.moderators m where m.user_id = p.id),
          'removed', (select count(*) from public.reviews o where o.user_id = p.id and o.is_removed)
            + (select count(*) from public.threads o where o.user_id = p.id and o.is_removed)
            + (select count(*) from public.replies o where o.user_id = p.id and o.is_removed)) end,
        'post', case when post.id is not null then to_jsonb(post) - 'screen_title_id' ||
          jsonb_build_object('title', jsonb_build_object('id', t.id, 'media_type', t.media_type, 'title', t.title)) end
      ) order by page.position), '[]'))
    from page
    left join public.profiles p on p.id = page.reported_id
    left join lateral (
      select v.id, v.stars, null as subject, null::bigint as thread_id, v.body, v.has_spoilers, v.is_removed, v.created_at, v.screen_title_id
        from public.reviews v where page.kind = 'review' and v.id = page.post_id
      union all select h.id, null, h.subject, h.id, h.body, h.has_spoilers, h.is_removed, h.created_at, h.screen_title_id
        from public.threads h where page.kind = 'thread' and h.id = page.post_id
      union all select r.id, null, h.subject, h.id, r.body, r.has_spoilers, r.is_removed, r.created_at, h.screen_title_id
        from public.replies r join public.threads h on h.id = r.thread_id where page.kind = 'reply' and r.id = page.post_id
    ) post on true
    left join public.screen_titles t on t.id = post.screen_title_id);
end $$;

-- Takes a review, thread or reply down and closes the reports about it, or puts
-- it back. While a thread is down, nobody else sees the replies in it either.
drop function set_review_removed(bigint, boolean);
create function set_removed(post_kind text, post bigint, removed boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_moderator();
  case post_kind
    when 'review' then update public.reviews set is_removed = removed where id = post;
    when 'thread' then update public.threads set is_removed = removed where id = post;
    when 'reply' then update public.replies set is_removed = removed where id = post;
  end case;
  if removed then
    update public.reports set resolved_at = now()
    where kind = post_kind and coalesce(review_id, thread_id, reply_id) = post and resolved_at is null;
  end if;
end $$;

revoke execute on function private.can_reply, private.stamp_activity from public;
grant execute on function private.can_reply to authenticated;
revoke execute on function get_threads, get_thread, start_thread, edit_thread, delete_thread, add_reply, edit_reply, delete_reply,
  report_user, set_removed from public, anon;
grant execute on function get_threads, get_thread to anon, authenticated;
grant execute on function start_thread, edit_thread, delete_thread, add_reply, edit_reply, delete_reply, report_user, set_removed to authenticated;
