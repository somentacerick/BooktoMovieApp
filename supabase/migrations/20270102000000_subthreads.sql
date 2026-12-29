-- Subthreads: smaller threads about something more specific, opened from inside
-- a thread. They are threads in every way, with the main one's title attached.

alter table threads
  -- The main thread. Only one level deep. A subthread outlives it, and is then
  -- a thread of its own.
  add column parent_id bigint references threads on delete set null;
create index threads_parent_id on threads (parent_id, active_at desc);

-- Whether the visitor may open a subthread here: they can see the main thread,
-- it isn't a subthread itself, and it is about the same movie or show.
create function private.can_open_subthread(main bigint, title_id bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from public.threads t where t.id = main and t.parent_id is null and t.screen_title_id = title_id
    and not (t.is_removed or private.is_blocked(t.user_id) or private.is_banned(t.user_id)))
$$;
revoke execute on function private.can_open_subthread from public;
grant execute on function private.can_open_subthread to authenticated;

alter policy "People start threads" on threads
  with check (user_id = (select auth.uid()) and not is_removed and not private.is_banned(user_id)
    and (parent_id is null or private.can_open_subthread(parent_id, screen_title_id)));
grant insert (parent_id) on threads to authenticated;

-- What happens in a subthread also moves its main thread up.
create or replace function private.stamp_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.threads set active_at = new.created_at
  where id = new.thread_id or id = (select t.parent_id from public.threads t where t.id = new.thread_id);
  return null;
end $$;
create function private.stamp_subthread() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.threads set active_at = new.created_at where id = new.parent_id;
  return null;
end $$;
revoke execute on function private.stamp_subthread from public;
create trigger threads_stamp_subthread after insert on threads
  for each row when (new.parent_id is not null) execute function private.stamp_subthread();

-- Threads with the latest activity first: all of them, those about one title,
-- those one person started, or the subthreads of one thread. Subthreads are
-- left out of the first two, unless the visitor can't see their main thread.
drop function get_threads(bigint, uuid, int, int);
create function get_threads(title_id bigint default null, person uuid default null, main bigint default null, page_size int default 20, page_offset int default 0) returns jsonb
language sql stable set search_path = '' set jit = off as $$
  with found as materialized (
    select * from public.threads t
    where (title_id is null or t.screen_title_id = title_id) and (person is null or t.user_id = person)
      and case when main is not null then t.parent_id = main
        else person is not null or t.parent_id is null or not exists (select from public.threads m where m.id = t.parent_id) end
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
        'subthreads', (select count(*) from public.threads s where s.parent_id = t.id),
        'title', to_jsonb(c) - 'popularity') order by t.active_at desc, t.id desc)
      from page t join public.profiles p on p.id = t.user_id join public.title_cards c on c.id = t.screen_title_id), '[]'))
$$;

-- As before, with the main thread. That is null for a main thread itself, and
-- when the visitor can't see it.
create or replace function get_thread(wanted_id bigint, page_size int default 40, page_offset int default 0) returns jsonb
language sql stable set search_path = '' set jit = off as $$
  select jsonb_build_object(
    'id', t.id, 'subject', t.subject, 'body', t.body, 'has_spoilers', t.has_spoilers, 'is_removed', t.is_removed,
    'created_at', t.created_at, 'is_edited', t.updated_at > t.created_at,
    'user_id', t.user_id, 'username', p.username, 'is_mine', t.user_id is not distinct from (select auth.uid()),
    'is_subthread', t.parent_id is not null,
    'main', (select jsonb_build_object('id', m.id, 'subject', m.subject) from public.threads m where m.id = t.parent_id),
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

drop function start_thread(bigint, text, text, boolean);
create function start_thread(title_id bigint, new_subject text, new_body text default '', new_has_spoilers boolean default false, main bigint default null) returns bigint
language sql set search_path = '' as $$
  insert into public.threads (screen_title_id, parent_id, subject, body, has_spoilers)
  values (title_id, main, btrim(new_subject, E' \t\r\n'), btrim(new_body, E' \t\r\n'), new_has_spoilers)
  returning id
$$;

revoke execute on function get_threads, start_thread from public, anon;
grant execute on function get_threads to anon, authenticated;
grant execute on function start_thread to authenticated;
