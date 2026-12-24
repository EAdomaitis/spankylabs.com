-- Security advisor fixes.

-- 1. Public vote totals live in their own table, kept up to date by a trigger,
--    so the ranking view no longer needs elevated rights to read private vote rows.
create table if not exists public.post_totals (
  post_user uuid not null,
  year      int  not null,
  votes     bigint not null default 0,
  backers   int    not null default 0,
  primary key (post_user, year),
  foreign key (post_user, year) references public.posts (user_id, year) on delete cascade
);
alter table public.post_totals enable row level security;
drop policy if exists "totals are public" on public.post_totals;
create policy "totals are public" on public.post_totals for select using (true);
revoke all on public.post_totals from anon, authenticated;
grant select on public.post_totals to anon, authenticated;

create or replace function public.votes_tally() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.post_totals (post_user, year, votes, backers)
  select new.post_user, new.year, coalesce(sum(dollars), 0), count(distinct backer_id)
    from public.votes where post_user = new.post_user and year = new.year
  on conflict (post_user, year) do update set votes = excluded.votes, backers = excluded.backers;
  return null;
end $$;
drop trigger if exists votes_tally on public.votes;
create trigger votes_tally after insert on public.votes for each row execute function public.votes_tally();

insert into public.post_totals (post_user, year, votes, backers)
select post_user, year, sum(dollars), count(distinct backer_id) from public.votes group by post_user, year
on conflict (post_user, year) do update set votes = excluded.votes, backers = excluded.backers;

drop view if exists public.harbor;
create view public.harbor with (security_invoker = true) as
select p.user_id, p.year, p.name, p.title, p.what, p.helps, p.source, p.link, p.created_at,
       coalesce(t.votes, 0)::integer as votes, coalesce(t.backers, 0) as backers
from public.posts p
left join public.post_totals t on t.post_user = p.user_id and t.year = p.year
where not p.hidden;
grant select on public.harbor to anon, authenticated;

-- 2. Trigger-only functions: nobody should be able to call them directly.
revoke execute on function public.votes_tally()      from public, anon, authenticated;
revoke execute on function public.reports_guard()    from public, anon, authenticated;
revoke execute on function public.reports_autohide() from public, anon, authenticated;
do $$ begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    execute 'revoke execute on function public.rls_auto_enable() from public, anon, authenticated';
  end if;
end $$;

-- 3. Admin queue: signed-in only, never anonymous.
revoke execute on function public.admin_queue() from anon;
