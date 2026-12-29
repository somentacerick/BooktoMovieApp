-- What the website and app read. Each function answers one screen in one
-- request. They run with the visitor's own rights, so hidden links stay hidden.

create schema if not exists extensions;
create extension if not exists unaccent with schema extensions;
grant usage on schema extensions to public;

-- "The Handmaid's Tale" and "handmaids tale", "Les Misérables" and "les
-- miserables" should match, so both sides of a search go through this.
-- Marked immutable so that generated columns can use it.
create function search_key(value text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select trim(regexp_replace(regexp_replace(lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(value, ''))),
    '[''’`]', '', 'g'), '[^[:alnum:]]+', ' ', 'g'))
$$;
create function search_key(names text[]) returns text
language sql immutable parallel safe set search_path = '' as $$
  select public.search_key(array_to_string(names, ' '))
$$;

alter table books
  add column title_key text generated always as (search_key(title)) stored,
  add column authors_key text generated always as (search_key(authors)) stored;
alter table screen_titles
  add column title_key text generated always as (search_key(title)) stored,
  add column original_title_key text generated always as (search_key(original_title)) stored;

-- One row per movie or show, with the book it is best known to come from.
create view title_cards with (security_invoker = true) as
select t.id, t.media_type, t.title, t.release_date, t.poster_path, t.genres, t.directors, t.season_count, t.popularity,
  a.status, a.book_count, b.id as book_id, b.title as book_title, b.authors as book_authors, b.cover_id as book_cover_id
from screen_titles t
join lateral (
  select l.book_id, l.status, count(*) over () as book_count
  from adaptations l join books lb on lb.id = l.book_id
  where l.screen_title_id = t.id
  order by l.link_source = 'manual' desc, l.link_source = 'wikidata' desc, lb.cover_id is null, l.id
  limit 1
) a on true
join books b on b.id = a.book_id;

-- Browse lists and search results. Canceled titles only show up when searched
-- for or asked for. Sort: popular, newest or title. "soon" lists what isn't out
-- yet by date, "upcoming" the same by popularity, and "recent" what came out in
-- the last four months by popularity.
create function browse_titles(
  search text default null,
  media media_type default null,
  with_status adaptation_status default null,
  with_genres text[] default null,
  sort text default 'popular',
  page_size int default 24,
  page_offset int default 0
) returns jsonb
-- Compiling the query (JIT) takes longer than running it.
language sql stable set search_path = '' set jit = off as $$
  with query as materialized (
    select public.search_key(search) as key,
      array(select '% ' || word || '%' from regexp_split_to_table(public.search_key(search), ' ') word where word <> '') as words
  ),
  found as (
    select c.*, case
        when q.key = '' then 0
        when q.key in (t.title_key, t.original_title_key, b.title_key, b.authors_key) then 0
        when starts_with(t.title_key, q.key) or starts_with(b.title_key, q.key) then 1
        when position(q.key in t.title_key || ' | ' || b.title_key || ' | ' || b.authors_key) > 0 then 2
        else 3
      end as rank
    from query q, public.title_cards c
    join public.screen_titles t on t.id = c.id
    join public.books b on b.id = c.book_id
    where (q.key = '' or ' ' || t.title_key || ' ' || t.original_title_key || ' ' || b.title_key || ' ' || b.authors_key like all (q.words))
      and (nullif(trim(search), '') is null or q.key <> '')
      and (media is null or c.media_type = media)
      and (case when with_status is not null then c.status = with_status else q.key <> '' or c.status <> 'canceled' end)
      and (with_genres is null or c.genres && with_genres)
      and (sort not in ('soon', 'upcoming') or c.release_date > current_date)
      and (sort <> 'recent' or c.release_date between current_date - 120 and current_date)
  ),
  page as (
    select row_number() over (order by rank,
        case when sort = 'soon' then release_date end,
        case when sort = 'title' then public.search_key(title) end,
        case when sort = 'newest' then release_date > current_date end,
        case when sort = 'newest' then release_date end desc nulls last,
        popularity desc, id) as position, found.*
    from found order by position
    limit least(greatest(page_size, 1), 60) offset greatest(page_offset, 0)
  )
  select jsonb_build_object(
    'total', (select count(*) from found),
    'items', coalesce((select jsonb_agg(to_jsonb(page) - 'position' - 'rank' - 'popularity' order by position) from page), '[]'))
$$;

-- Books matching a search, those with the most adaptations first.
create function search_books(search text, max_results int default 6) returns jsonb
language sql stable set search_path = '' as $$
  with query as materialized (
    select public.search_key(search) as key,
      array(select '% ' || word || '%' from regexp_split_to_table(public.search_key(search), ' ') word where word <> '') as words
  ),
  found as (
    select b.id, b.title, b.authors, b.first_published_year, b.cover_id, count(*) as adaptation_count,
      b.title_key = q.key as exact, max(t.popularity) as popularity
    from query q, public.books b
    join public.adaptations a on a.book_id = b.id
    join public.screen_titles t on t.id = a.screen_title_id
    where q.key <> '' and ' ' || b.title_key || ' ' || b.authors_key like all (q.words)
    group by b.id, q.key
    order by exact desc, adaptation_count desc, popularity desc, b.id
    limit least(greatest(max_results, 1), 24)
  )
  select coalesce(jsonb_agg(to_jsonb(found) - 'exact' - 'popularity' order by exact desc, adaptation_count desc, popularity desc, id), '[]')
  from found
$$;

-- Everything the movie and show pages need. Null when there is no such title.
create function get_title(title_id bigint) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', t.id, 'media_type', t.media_type, 'tmdb_id', t.tmdb_id, 'imdb_id', t.imdb_id,
    'title', t.title, 'original_title', t.original_title, 'original_language', t.original_language, 'overview', t.overview,
    'release_date', t.release_date, 'tmdb_status', t.tmdb_status, 'poster_path', t.poster_path, 'backdrop_path', t.backdrop_path,
    'genres', t.genres, 'directors', t.directors, 'cast', t."cast", 'runtime_minutes', t.runtime_minutes,
    'season_count', t.season_count, 'episode_count', t.episode_count, 'status', c.status,
    'status_source_url', (select a.status_source_url from public.adaptations a where a.screen_title_id = t.id and a.book_id = c.book_id),
    'books', (
      select jsonb_agg(jsonb_build_object('id', b.id, 'title', b.title, 'authors', b.authors,
        'first_published_year', b.first_published_year, 'cover_id', b.cover_id) order by b.id = c.book_id desc, b.first_published_year, b.id)
      from public.books b
      where b.id in (select a.book_id from public.adaptations a where a.screen_title_id = t.id)),
    'related', coalesce((
      select jsonb_agg(to_jsonb(r) - 'popularity' order by r.release_date desc nulls first, r.id)
      from (
        select o.* from public.title_cards o
        where o.id <> t.id and o.id in (
          select a2.screen_title_id from public.adaptations a1 join public.adaptations a2 on a2.book_id = a1.book_id
          where a1.screen_title_id = t.id)
        order by o.popularity desc limit 12) r), '[]'))
  from public.screen_titles t join public.title_cards c on c.id = t.id
  where t.id = title_id
$$;

-- A book and everything made from it. Null when there is no such book.
create function get_book(wanted_id bigint) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', b.id, 'title', b.title, 'authors', b.authors, 'first_published_year', b.first_published_year,
    'cover_id', b.cover_id, 'openlibrary_id', b.openlibrary_id,
    'titles', coalesce((
      select jsonb_agg(to_jsonb(c) - 'popularity' order by c.release_date desc nulls first, c.id)
      from public.title_cards c
      where c.id in (select a.screen_title_id from public.adaptations a where a.book_id = b.id)), '[]'))
  from public.books b where b.id = wanted_id
$$;

do $$
begin
  if exists (select from pg_roles where rolname = 'anon') then
    grant select on title_cards to anon, authenticated;
    grant execute on function browse_titles, search_books, get_title, get_book to anon, authenticated;
  end if;
end $$;
