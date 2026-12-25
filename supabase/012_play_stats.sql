-- Bipolar play counts, for the site's admin page: how much is played, and how.
-- play_days counts everyone together and holds nothing about anyone. play_habits is only for players who picked a name,
-- and goes when they delete it. Only admins can read either.
-- Needs 010. Safe to run again.

create table if not exists public.play_days (
  day      date   not null default current_date,
  level    text   not null,
  tries    bigint not null default 0,
  finishes bigint not null default 0,
  falls    bigint not null default 0,
  seconds  bigint not null default 0,
  primary key (day, level)
);
create table if not exists public.play_habits (
  player   uuid   not null references public.game_players on delete cascade,
  day      date   not null default current_date,
  level    text   not null,
  tries    int    not null default 0,
  finishes int    not null default 0,
  falls    int    not null default 0,
  seconds  int    not null default 0,
  primary key (player, day, level)
);
alter table public.play_days enable row level security;
alter table public.play_habits enable row level security;
revoke all on public.play_days, public.play_habits from public, anon, authenticated;

-- Adds up what a game played since it last asked: [{"level","tries","finishes","falls","seconds"}].
-- A level that is not one of the game's or shared online counts as "own".
create or replace function public.play_count(p_key text, p_plays jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid; one jsonb; place text; t int; f int; d int; s int;
begin
  if p_plays is null or jsonb_typeof(p_plays) <> 'array' or jsonb_array_length(p_plays) > 40 then return jsonb_build_object('error', 'bad'); end if;
  if p_key is not null then me := (public.game_player(p_key, 1)).id; end if;
  for one in select value from jsonb_array_elements(p_plays) loop
    if jsonb_typeof(one) <> 'object' or exists (select 1 from unnest(array['tries','finishes','falls','seconds']) k
        where coalesce(one->>k, '') !~ '^[0-9]{1,6}$') then return jsonb_build_object('error', 'bad'); end if;
    place := one->>'level';
    if place is null or not (exists (select 1 from public.game_boards b where b.level = place)
        or exists (select 1 from public.game_levels l where l.code = place)) then place := 'own'; end if;
    t := least((one->>'tries')::int, 300); f := least((one->>'finishes')::int, 100);
    d := least((one->>'falls')::int, 500); s := least((one->>'seconds')::int, 3600);
    insert into public.play_days as p (level, tries, finishes, falls, seconds) values (place, t, f, d, s)
      on conflict (day, level) do update set tries = p.tries + t, finishes = p.finishes + f, falls = p.falls + d, seconds = p.seconds + s;
    if me is not null then
      insert into public.play_habits as p (player, level, tries, finishes, falls, seconds) values (me, place, t, f, d, s)
        on conflict (player, day, level) do update set tries = least(p.tries + t, 1000000), finishes = least(p.finishes + f, 1000000),
          falls = least(p.falls + d, 1000000), seconds = least(p.seconds + s, 86400);
    end if;
  end loop;
  return jsonb_build_object('ok', true);
end $$;

-- The totals.
create or replace function public.admin_play_totals(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare since date := current_date - least(greatest(p_days, 1), 3650) + 1;
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  return jsonb_build_object(
    'players', (select count(*) from public.game_players),
    'players_new', (select count(*) from public.game_players where created_at >= since),
    'players_active', (select count(distinct player) from public.play_habits where day >= since),
    'accounts', (select count(*) from public.player_saves),
    'levels_shared', (select count(*) from public.game_levels),
    'times', (select count(*) from public.game_runs),
    'all', (select jsonb_build_object('tries', coalesce(sum(tries), 0), 'finishes', coalesce(sum(finishes), 0), 'falls', coalesce(sum(falls), 0), 'seconds', coalesce(sum(seconds), 0)) from public.play_days),
    'recent', (select jsonb_build_object('tries', coalesce(sum(tries), 0), 'finishes', coalesce(sum(finishes), 0), 'falls', coalesce(sum(falls), 0), 'seconds', coalesce(sum(seconds), 0)) from public.play_days where day >= since),
    'levels', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (select level, sum(tries) tries, sum(finishes) finishes, sum(falls) falls, sum(seconds) seconds
       from public.play_days where day >= since group by level order by sum(tries) desc limit 100) x));
end $$;

-- How each named player plays. The styles, first match wins:
--   New: under 20 tries.  Builder: shared 3 levels, or spends 4 tenths of the time in their own.
--   Grinder: 15 tries or more for each different level, or 100 on one.  Explorer: 15 different levels, under 6 tries each.
--   Regular: played on 5 different days.  Casual: everyone else.
create or replace function public.admin_play_styles(p_days int default 90)
returns table (name text, style text, tries bigint, finishes bigint, falls bigint, minutes bigint, levels bigint, days bigint, most_tried text, most_tries bigint, shared bigint, last_day date)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  return query
  with per as (select h.player, h.level, sum(h.tries) t, sum(h.finishes) f, sum(h.falls) d, sum(h.seconds) s
      from public.play_habits h where h.day > current_date - least(greatest(p_days, 1), 3650) group by 1, 2),
    top as (select distinct on (p.player) p.player, p.level, p.t from per p order by p.player, p.t desc, p.level),
    who as (select p.player, sum(p.t)::bigint t, sum(p.f)::bigint f, sum(p.d)::bigint d, sum(p.s)::bigint s, count(*) filter (where p.t > 0) places,
        coalesce(sum(p.s) filter (where p.level = 'own'), 0) own from per p group by 1),
    seen as (select h.player, count(distinct h.day) n, max(h.day) latest from public.play_habits h where h.day > current_date - least(greatest(p_days, 1), 3650) group by 1),
    made as (select l.owner, count(*) n from public.game_levels l group by 1)
  select g.name, case
      when coalesce(m.n, 0) >= 3 then 'Builder'
      when w.t < 20 then 'New'
      when w.own >= w.s * 0.4 and w.own > 0 then 'Builder'
      when w.t >= w.places * 15 or x.t >= 100 then 'Grinder'
      when w.places >= 15 and w.t < w.places * 6 then 'Explorer'
      when s.n >= 5 then 'Regular'
      else 'Casual' end,
    w.t, w.f, w.d, w.s / 60, w.places, s.n, x.level, x.t::bigint, coalesce(m.n, 0), s.latest
  from who w join public.game_players g on g.id = w.player join top x on x.player = w.player join seen s on s.player = w.player
    left join made m on m.owner = w.player
  order by w.t desc limit 500;
end $$;

revoke all on function public.play_count(text, jsonb), public.admin_play_totals(int), public.admin_play_styles(int) from public, anon, authenticated;
grant execute on function public.play_count(text, jsonb) to anon, authenticated;
grant execute on function public.admin_play_totals(int), public.admin_play_styles(int) to authenticated;
