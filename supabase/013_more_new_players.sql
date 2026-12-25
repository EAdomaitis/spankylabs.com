-- Lets a stream's crowd pick names: 10,000 new players an hour, up from 1,000. The rest is the same as in 010.

create index if not exists game_players_created on public.game_players (created_at);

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
    if (select count(*) from public.game_players where created_at > now() - interval '1 hour') >= 10000 then
      return jsonb_build_object('error', 'busy');
    end if;
    insert into public.game_players (key_hash, name) values (public.game_hash(p_key), wanted);
  end if;
  return jsonb_build_object('name', wanted);
exception when unique_violation then return jsonb_build_object('error', 'taken');
end $$;
