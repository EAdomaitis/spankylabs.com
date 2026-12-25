-- Bipolar online saves: for players who choose to sign in with Google, so their name and progress follow them.
-- One row for each account. The table is closed to everyone. The functions only ever touch the caller's own row.
-- The names do not start with game_, because 010 takes back the rights of everything that does when it runs again.
-- Safe to run again.

create table if not exists public.player_saves (
  user_id    uuid primary key references auth.users on delete cascade,
  body       text not null,
  version    int  not null,
  day        date not null default current_date,
  hits       int  not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.player_saves enable row level security;
revoke all on public.player_saves from public, anon, authenticated;

-- The save, or only its version when the game already has that one. An empty answer means there is none.
create or replace function public.player_save_get(p_have int default 0) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select case when s.version = p_have then jsonb_build_object('version', s.version)
      else jsonb_build_object('version', s.version, 'body', s.body) end
    from public.player_saves s where s.user_id = auth.uid()), '{}'::jsonb)
$$;

-- Saves, but only over the version the game last saw. Otherwise another device was first, and the game has to merge.
create or replace function public.player_save_put(p_body text, p_version int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); now_at int;
begin
  if me is null or p_version is null or p_body is null or length(p_body) not between 20 and 3000000
     or p_body !~ '^BIPOLARSAVE1:[A-Za-z0-9+/]+={0,2}$' then return jsonb_build_object('error', 'bad'); end if;
  if p_version = 0 then
    -- Counting from the clock, so a save made again after being deleted never looks like the old one.
    insert into public.player_saves (user_id, body, version) values (me, p_body, extract(epoch from now())::int)
      on conflict (user_id) do nothing returning version into now_at;
  else
    if exists (select 1 from public.player_saves where user_id = me and day = current_date and hits >= 2000) then
      return jsonb_build_object('error', 'full');
    end if;
    update public.player_saves set body = p_body, version = version + 1, updated_at = now(),
        hits = case when day = current_date then hits else 0 end + 1, day = current_date
      where user_id = me and version = p_version returning version into now_at;
  end if;
  return case when now_at is null then jsonb_build_object('error', 'changed') else jsonb_build_object('version', now_at) end;
end $$;

create or replace function public.player_save_delete() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.player_saves where user_id = auth.uid();
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.player_save_get(int), public.player_save_put(text, int), public.player_save_delete() from public, anon, authenticated;
grant execute on function public.player_save_get(int), public.player_save_put(text, int), public.player_save_delete() to authenticated;
