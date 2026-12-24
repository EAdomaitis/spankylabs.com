-- Anonymous visit counts by source (?ref=tiktok etc). No IPs, no user ids, no cookies:
-- just one counter per day, source and event. Only admins can read it.
create table if not exists public.visit_counts (
  day   date not null default current_date,
  ref   text not null check (ref ~ '^[a-z0-9_-]{1,24}$'),
  event text not null check (event in ('home','play','game_start')),
  n     integer not null default 0,
  primary key (day, ref, event)
);
alter table public.visit_counts enable row level security;
revoke all on public.visit_counts from anon, authenticated;

create or replace function public.log_visit(p_ref text, p_event text)
returns void language plpgsql security definer set search_path = '' as $$
declare r text := lower(coalesce(p_ref, ''));
begin
  if p_event not in ('home','play','game_start') then return; end if;
  if r !~ '^[a-z0-9_-]{1,24}$' then r := 'direct'; end if;
  insert into public.visit_counts as v (day, ref, event, n) values (current_date, r, p_event, 1)
  on conflict (day, ref, event) do update set n = v.n + 1;
end $$;
revoke all on function public.log_visit(text, text) from public;
grant execute on function public.log_visit(text, text) to anon, authenticated;

create or replace function public.admin_visits(p_days integer default 30)
returns table (ref text, home bigint, play bigint, game_start bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  return query
    select v.ref,
      coalesce(sum(v.n) filter (where v.event = 'home'), 0)::bigint,
      coalesce(sum(v.n) filter (where v.event = 'play'), 0)::bigint,
      coalesce(sum(v.n) filter (where v.event = 'game_start'), 0)::bigint
    from public.visit_counts v
    where v.day > current_date - least(greatest(p_days, 1), 366)
    group by v.ref order by 2 desc, 3 desc;
end $$;
revoke all on function public.admin_visits(integer) from public;
grant execute on function public.admin_visits(integer) to authenticated;
