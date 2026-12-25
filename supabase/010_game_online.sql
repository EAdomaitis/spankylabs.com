-- Bipolar online: names, leaderboards with ghost runs, and levels shared by a short code.
-- Players never sign in. Each game keeps a random key, and only a hash of it is stored here.
-- The tables are closed to everyone. The game can only call the functions below, which check everything.
-- Safe to run again.

create table if not exists public.game_players (
  id         uuid primary key default gen_random_uuid(),
  key_hash   text not null unique,
  name       text not null unique,
  hidden     boolean not null default false,
  day        date not null default current_date,
  hits       int  not null default 0,
  created_at timestamptz not null default now()
);
-- One row for every board of the game itself. Times under "least" are not possible.
create table if not exists public.game_boards (
  level text primary key,
  least int not null
);
create table if not exists public.game_levels (
  code       text primary key check (code ~ '^[2-9A-HJ-NP-Z]{9}$'),
  owner      uuid not null references public.game_players on delete cascade,
  stamp      text not null,
  name       text not null,
  body       text not null,
  hidden     boolean not null default false,
  reviewed   boolean not null default false,
  created_at timestamptz not null default now(),
  unique (owner, stamp)
);
create table if not exists public.game_runs (
  level      text not null,
  stamp      text not null,
  player     uuid not null references public.game_players on delete cascade,
  ticks      int  not null check (ticks > 0),
  run        text,
  created_at timestamptz not null default now(),
  primary key (level, stamp, player)
);
create index if not exists game_runs_order on public.game_runs (level, stamp, ticks, created_at);
create table if not exists public.game_reports (
  kind       text not null check (kind in ('level','name')),
  target     text not null,
  reporter   uuid not null references public.game_players on delete cascade,
  created_at timestamptz not null default now(),
  primary key (kind, target, reporter)
);
do $$ declare t text; begin
  foreach t in array array['game_players','game_boards','game_levels','game_runs','game_reports'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end $$;

insert into public.game_boards (level, least) values
  ('first_steps', 92),
  ('rebound', 159),
  ('temperature', 281),
  ('drones', 372),
  ('magma', 215),
  ('whiteout', 250),
  ('charged', 271),
  ('angles', 186),
  ('world:tutorial', 1829),
  ('wilds_bridges', 270),
  ('wilds_snails', 231),
  ('wilds_falls', 261),
  ('wilds_fuses', 187),
  ('wilds_lockjaw', 271),
  ('wilds_puppets', 230),
  ('wilds_light', 269),
  ('wilds_garden', 325),
  ('wilds_canopy', 301),
  ('wilds_rootmother', 691),
  ('world:wilds', 3040),
  ('ember_steps', 183),
  ('ember_steam', 196),
  ('ember_bats', 322),
  ('ember_crabs', 290),
  ('ember_bellows', 428),
  ('ember_rising', 314),
  ('ember_blast', 195),
  ('ember_kiln', 367),
  ('ember_throat', 315),
  ('ember_wyrm', 264),
  ('world:ember', 2878),
  ('frost_gate', 328),
  ('frost_gap', 226),
  ('frost_barracks', 471),
  ('frost_bridge', 301),
  ('frost_gatekeeper', 554),
  ('frost_mirror', 259),
  ('frost_avalanche', 324),
  ('frost_forge', 395),
  ('frost_dark', 333),
  ('frost_minotaur', 512),
  ('world:frost', 3706),
  ('astral_doors', 160),
  ('astral_rings', 235),
  ('astral_twins', 256),
  ('astral_corner', 227),
  ('astral_knight', 347),
  ('astral_falling', 168),
  ('astral_crossfire', 248),
  ('astral_relay', 225),
  ('astral_orbit', 282),
  ('astral_astronomer', 832),
  ('world:astral', 2984),
  ('fortress_thaw', 258),
  ('fortress_grown', 308),
  ('fortress_storm', 324),
  ('fortress_everything', 523),
  ('fortress_imbalance', 1037),
  ('world:fortress', 2451),
  ('targets_line', 106),
  ('targets_ice', 94),
  ('targets_fire', 99),
  ('targets_moving', 136),
  ('targets_mirror', 95),
  ('targets_all', 144),
  ('world:targets', 677),
  ('puzzle_both_ways', 35),
  ('puzzle_in_a_line', 50),
  ('puzzle_friendly_fire', 63),
  ('puzzle_outrun_it', 19),
  ('puzzle_hold_still', 122),
  ('puzzle_burning_bridges', 59),
  ('puzzle_hot_and_cold', 42),
  ('puzzle_one_shot', 61),
  ('world:puzzles', 453),
  ('game', 16891)
on conflict (level) do update set least = excluded.least;

-- Helpers. Nobody can call these from outside.

create or replace function public.game_hash(p_key text) returns text
language sql immutable set search_path = '' as $$
  select case when p_key ~ '^[0-9a-f]{32}$' then encode(sha256(convert_to(p_key, 'UTF8')), 'hex') end
$$;

-- Whether a name can be used by anyone. The makers' names and a few others cannot, even spelled with digits.
create or replace function public.game_name_problem(p_name text) returns text
language plpgsql immutable set search_path = '' as $$
declare plain text := regexp_replace(translate(coalesce(p_name, ''), '01345789', 'OIEASTBG'), '[^A-Z]', '', 'g');
  once text := regexp_replace(plain, '(.)\1+', '\1', 'g');
begin
  if p_name is null or p_name !~ '^[A-Z0-9]([A-Z0-9 .-]{0,14}[A-Z0-9])$' or plain = '' then return 'bad'; end if;
  -- Doubled letters count once, so SPANKYMCRACKEN and MINKYBODLE are as taken as the real spellings.
  if once ~ '(SPANK(Y|IE|EY|I|E)*(MC|MAC|MIC|LAB|BANK)|SPANK(Y|IE|EY)|M[AI]?C+K?RACK|M[IEYL]NK(Y|IE|EY)|PS(EU|UE|U)DO?GOD|PAWPAW|C[IL]A?UDE|C[IL]AWD|ANTHROPIC)'
     or once in ('ADMIN','MODERATOR','BIPOLAR','MINKI') then return 'reserved'; end if;
  if plain ~ '(NIGG|FAGGOT|KIKE|CUNT|HITLER|RAPIST|NAZI|TRANNY|FUCK|PORN)' then return 'bad'; end if;
  return null;
end $$;

-- The player a key belongs to, counting how much it does each day. No row for an unknown key.
create or replace function public.game_player(p_key text, p_cost int) returns public.game_players
language plpgsql security definer set search_path = '' as $$
declare me public.game_players;
begin
  update public.game_players p
     set hits = case when p.day = current_date then p.hits else 0 end + p_cost, day = current_date
   where p.key_hash = public.game_hash(p_key) returning * into me;
  if me.hits > 2000 then raise exception 'too much today'; end if;
  return me;
end $$;

-- What the game calls.

-- Takes a name, or changes it.
create or replace function public.game_name(p_key text, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.game_players; problem text; wanted text := upper(btrim(p_name));
begin
  if public.game_hash(p_key) is null then return jsonb_build_object('error', 'bad'); end if;
  me := public.game_player(p_key, 20);
  if me.id is not null and me.name = wanted then return jsonb_build_object('name', me.name); end if;
  problem := public.game_name_problem(wanted);
  if problem is not null then return jsonb_build_object('error', problem); end if;
  if exists (select 1 from public.game_players where name = wanted) then return jsonb_build_object('error', 'taken'); end if;
  if me.id is not null then
    update public.game_players set name = wanted where id = me.id;
  else
    if (select count(*) from public.game_players where created_at > now() - interval '1 hour') >= 1000 then
      return jsonb_build_object('error', 'busy');
    end if;
    insert into public.game_players (key_hash, name) values (public.game_hash(p_key), wanted);
  end if;
  return jsonb_build_object('name', wanted);
exception when unique_violation then return jsonb_build_object('error', 'taken');
end $$;

-- The name that goes with a key, for using one name on two devices.
create or replace function public.game_me(p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.game_players := public.game_player(p_key, 1);
begin
  return case when me.id is null then jsonb_build_object('error', 'nobody') else jsonb_build_object('name', me.name) end;
end $$;

-- Sends in a time. Only a player's fastest is kept, and only the best hundred keep their run to race.
create or replace function public.game_submit(p_key text, p_level text, p_stamp text, p_ticks int, p_run text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.game_players; least_ticks int;
begin
  if p_stamp is null or p_stamp !~ '^[0-9a-f]{12}$' or p_ticks is null or p_ticks > 5000000
     or length(p_run) > 200000 or p_run !~ '^[A-Za-z0-9+/]+={0,2}$' then
    return jsonb_build_object('error', 'bad');
  end if;
  select b.least into least_ticks from public.game_boards b where b.level = p_level;
  if least_ticks is null then
    select 30 into least_ticks from public.game_levels l where l.code = p_level and l.stamp = p_stamp and not l.hidden;
  end if;
  if least_ticks is null or p_ticks < least_ticks then return jsonb_build_object('error', 'bad'); end if;
  me := public.game_player(p_key, 1);
  if me.id is null then return jsonb_build_object('error', 'nobody'); end if;
  insert into public.game_runs as r (level, stamp, player, ticks, run) values (p_level, p_stamp, me.id, p_ticks, p_run)
  on conflict (level, stamp, player) do update set ticks = excluded.ticks, run = excluded.run, created_at = now()
    where excluded.ticks < r.ticks;
  update public.game_runs r set run = null
   where r.level = p_level and r.stamp = p_stamp and r.run is not null and r.player in (
     select x.player from public.game_runs x where x.level = p_level and x.stamp = p_stamp order by x.ticks, x.created_at offset 100);
  return public.game_board(p_level, p_stamp, p_key);
end $$;

-- The fastest fifty, how many there are, and where the asker stands.
create or replace function public.game_board(p_level text, p_stamp text, p_key text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  with board as (
    select p.name, r.ticks, r.run is not null as has_run, p.key_hash = public.game_hash(p_key) as is_me,
           row_number() over (order by r.ticks, r.created_at) as rank
    from public.game_runs r join public.game_players p on p.id = r.player
    where r.level = p_level and r.stamp = p_stamp and not p.hidden)
  select jsonb_build_object(
    'total', (select count(*) from board),
    'me', (select jsonb_build_object('rank', rank, 'name', name, 'ticks', ticks) from board where is_me),
    'top', coalesce((select jsonb_agg(jsonb_build_object('rank', rank, 'name', name, 'ticks', ticks, 'has_run', has_run) order by rank) from board where rank <= 50), '[]'::jsonb))
$$;

-- One player's recorded run, to race or watch.
create or replace function public.game_run(p_level text, p_stamp text, p_name text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('ticks', r.ticks, 'run', r.run)
    from public.game_runs r join public.game_players p on p.id = r.player
    where r.level = p_level and r.stamp = p_stamp and p.name = p_name and not p.hidden and r.run is not null), jsonb_build_object('error', 'gone'))
$$;

-- Keeps a level, and gives it a code of nine letters and digits. The same level keeps its code.
create or replace function public.game_share(p_key text, p_stamp text, p_name text, p_body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.game_players; made text; bytes bytea;
begin
  if p_stamp is null or p_stamp !~ '^[0-9a-f]{12}$' or p_body is null or length(p_body) not between 20 and 700000 or p_body !~ '^BIPOLAR1:[A-Za-z0-9+/]+={0,2}$'
     or p_name is null or length(p_name) not between 1 and 24 or p_name ~ '[[:cntrl:]]' then
    return jsonb_build_object('error', 'bad');
  end if;
  me := public.game_player(p_key, 20);
  if me.id is null then return jsonb_build_object('error', 'nobody'); end if;
  update public.game_levels set body = p_body, name = p_name where owner = me.id and stamp = p_stamp returning code into made;
  if made is not null then return jsonb_build_object('code', made); end if;
  if (select count(*) from public.game_levels where owner = me.id) >= 200
     or (select count(*) from public.game_levels where created_at > now() - interval '1 day') >= 1000 then
    return jsonb_build_object('error', 'full');
  end if;
  loop
    bytes := sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8'));
    select string_agg(substr('23456789ABCDEFGHJKLMNPQRSTUVWXYZ', (get_byte(bytes, i) & 31) + 1, 1), '' order by i) into made from generate_series(0, 8) i;
    exit when not exists (select 1 from public.game_levels where code = made);
  end loop;
  insert into public.game_levels (code, owner, stamp, name, body) values (made, me.id, p_stamp, p_name, p_body);
  return jsonb_build_object('code', made);
end $$;

create or replace function public.game_level(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('code', l.code, 'stamp', l.stamp, 'name', l.name, 'author', p.name, 'body', l.body)
    from public.game_levels l join public.game_players p on p.id = l.owner
    where l.code = p_code and not l.hidden and not p.hidden), jsonb_build_object('error', 'gone'))
$$;

-- Five different players reporting a level hides it until an admin has looked.
create or replace function public.game_report(p_key text, p_kind text, p_target text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.game_players := public.game_player(p_key, 20);
begin
  if me.id is null then return jsonb_build_object('error', 'nobody'); end if;
  if not (p_kind = 'level' and exists (select 1 from public.game_levels where code = p_target)
       or p_kind = 'name' and exists (select 1 from public.game_players where name = p_target)) then
    return jsonb_build_object('error', 'gone');
  end if;
  insert into public.game_reports (kind, target, reporter) values (p_kind, p_target, me.id) on conflict do nothing;
  if p_kind = 'level' and (select count(*) from public.game_reports where kind = 'level' and target = p_target) >= 5 then
    update public.game_levels set hidden = true where code = p_target and not reviewed;
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- Deletes a player with every time and level they sent.
create or replace function public.game_forget(p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.game_runs where level in (select l.code from public.game_levels l join public.game_players p on p.id = l.owner where p.key_hash = public.game_hash(p_key));
  delete from public.game_players where key_hash = public.game_hash(p_key);
  return jsonb_build_object('ok', true);
end $$;

-- For the site's admin page.

create or replace function public.admin_game_queue()
returns table (kind text, target text, about text, hidden boolean, reports bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  return query
    select r.kind, r.target, coalesce(l.name || ' by ' || o.name, ''), coalesce(l.hidden, p.hidden, false), count(*)
    from public.game_reports r
    left join public.game_levels l on r.kind = 'level' and l.code = r.target
    left join public.game_players o on o.id = l.owner
    left join public.game_players p on r.kind = 'name' and p.name = r.target
    where l.code is not null or p.id is not null
    group by 1, 2, 3, 4 order by 5 desc;
end $$;

create or replace function public.admin_game_hide(p_kind text, p_target text, p_hidden boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  if p_kind = 'level' then update public.game_levels set hidden = p_hidden, reviewed = true where code = p_target;
  else update public.game_players set hidden = p_hidden where name = p_target; end if;
end $$;

-- Gives a player any name, such as one kept for the game's makers.
create or replace function public.admin_game_rename(p_from text, p_to text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  update public.game_players set name = upper(btrim(p_to)) where name = upper(btrim(p_from));
  if not found then raise exception 'nobody has that name'; end if;
end $$;

-- Takes one time off a board.
create or replace function public.admin_game_remove_time(p_name text, p_level text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  delete from public.game_runs r using public.game_players p where p.id = r.player and p.name = upper(btrim(p_name)) and r.level = btrim(p_level);
  if not found then raise exception 'no such time'; end if;
end $$;

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like 'game\_%' or p.proname like 'admin\_game\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function public.game_name(text, text), public.game_me(text), public.game_submit(text, text, text, int, text),
  public.game_board(text, text, text), public.game_run(text, text, text), public.game_share(text, text, text, text),
  public.game_level(text), public.game_report(text, text, text), public.game_forget(text) to anon, authenticated;
grant execute on function public.admin_game_queue(), public.admin_game_hide(text, text, boolean),
  public.admin_game_rename(text, text), public.admin_game_remove_time(text, text) to authenticated;
