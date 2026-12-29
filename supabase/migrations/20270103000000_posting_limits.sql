-- How much one person may post in an hour and in a day, so nobody can flood the
-- site. High enough that people using it normally never notice.

-- When someone posted what, for the last day. Kept apart from the posts, or
-- deleting them would make room for more.
create table private.recent_posts (
  user_id uuid not null references public.profiles on delete cascade,
  kind text not null,
  created_at timestamptz not null default now()
);
create index recent_posts_user_id on private.recent_posts (user_id, kind, created_at);
revoke all on private.recent_posts from public, anon, authenticated;

-- Takes the hourly and the daily limit. Runs after the insert, so editing
-- something or changing a rating doesn't count.
create function private.limit_posts() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  posted record;
begin
  -- Not posted through the app.
  if me is null then
    return null;
  end if;
  -- One at a time per person, so posting in parallel doesn't get around it.
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  delete from private.recent_posts where user_id = me and created_at < now() - interval '1 day';
  insert into private.recent_posts (user_id, kind) values (me, tg_table_name);
  select count(*) filter (where created_at > now() - interval '1 hour') as hour, count(*) as day into posted
  from private.recent_posts where user_id = me and kind = tg_table_name;
  if posted.hour > tg_argv[0]::int or posted.day > tg_argv[1]::int then
    -- The API answers 429, "too many requests".
    raise exception 'too many %', tg_table_name using errcode = 'PT429';
  end if;
  return null;
end $$;
revoke execute on function private.limit_posts from public;

create trigger threads_limit after insert on threads for each row execute function private.limit_posts(5, 20);
create trigger replies_limit after insert on replies for each row execute function private.limit_posts(40, 200);
-- Ratings too, and people joining may rate a lot of what they've seen.
create trigger reviews_limit after insert on reviews for each row execute function private.limit_posts(100, 500);
create trigger reports_limit after insert on reports for each row execute function private.limit_posts(30, 100);
