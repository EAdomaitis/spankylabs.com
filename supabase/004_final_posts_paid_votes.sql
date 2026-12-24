-- Posts are final once launched, and votes are $1 donations with no cap.

-- 1. No editing after posting.
drop policy if exists "edit your own, before the deadline" on public.posts;
revoke update on public.posts from authenticated;

-- 2. Votes: one row per payment. Each $1 is one vote; give as many as you like.
drop view if exists public.harbor;
drop trigger if exists votes_limit on public.votes;
drop function if exists public.votes_limit();
drop table if exists public.votes;

create table public.votes (
  id         bigint generated always as identity primary key,
  backer_id  uuid not null references auth.users on delete cascade,
  post_user  uuid not null,
  year       int  not null,
  dollars    int  not null check (dollars between 1 and 10000),   -- votes bought in this payment
  stripe_ref text not null unique,                               -- one row per Stripe payment
  created_at timestamptz not null default now(),
  foreign key (post_user, year) references public.posts (user_id, year) on delete cascade,
  check (backer_id <> post_user)
);
alter table public.votes enable row level security;
create policy "see your own backing" on public.votes for select using (backer_id = auth.uid());
revoke all on public.votes from anon;
grant select on public.votes to authenticated;

-- Voting runs through the end of 2027 (midnight Central), then closes for good.
create or replace function public.voting_open() returns boolean
language sql stable as $$ select now() < timestamptz '2028-01-01 00:00:00 America/Chicago' $$;
create or replace function public.votes_window() returns trigger language plpgsql as $$
begin
  if not public.voting_open() then raise exception 'voting closed at the end of 2027'; end if;
  return new;
end $$;
create trigger votes_window before insert on public.votes for each row execute function public.votes_window();

-- 3. Public ranking by dollars donated; never shows who backed what.
create view public.harbor with (security_invoker = false) as
  select p.user_id, p.year, p.name, p.title, p.what, p.helps, p.source, p.link, p.created_at,
         coalesce((select sum(v.dollars) from public.votes v where v.post_user = p.user_id and v.year = p.year), 0)::int as votes,
         (select count(distinct v.backer_id) from public.votes v where v.post_user = p.user_id and v.year = p.year)::int as backers
  from public.posts p
  where not p.hidden;
grant select on public.harbor to anon, authenticated;
