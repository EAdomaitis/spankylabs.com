-- spankylabs.com database: one post per person per year, backed with $1 votes.
-- Run once in the Supabase SQL editor. Safe to re-run.

-- Posting for a year closes at midnight Dec 31 -> Jan 1, US Eastern.
create or replace function public.posting_open(y int) returns boolean
language sql stable as $$
  select now() < make_timestamptz(y + 1, 1, 1, 0, 0, 0, 'America/New_York')
     and y = extract(year from now() at time zone 'America/New_York')::int
$$;

create table if not exists public.posts (
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  year       int  not null,
  name       text not null check (char_length(name) between 1 and 60),
  title      text not null check (char_length(title) between 1 and 80),
  what       text not null check (char_length(what) between 1 and 400),
  helps      text not null check (char_length(helps) between 1 and 80),
  source     text not null check (source ~* '^https://' and char_length(source) <= 300),   -- open source is required
  link       text check (link is null or link = '' or (link ~* '^https://' and char_length(link) <= 300)),
  hidden     boolean not null default false,        -- owner moderation
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, year)                        -- one post per person per year
);

-- Backing: one row per backer per project per year. Only the payment webhook
-- (service role) writes here, so every vote is a real $1.
create table if not exists public.votes (
  backer_id  uuid not null references auth.users on delete cascade,
  post_user  uuid not null,
  year       int  not null,
  stripe_ref text,
  created_at timestamptz not null default now(),
  primary key (backer_id, post_user, year),
  foreign key (post_user, year) references public.posts (user_id, year) on delete cascade,
  check (backer_id <> post_user)
);

alter table public.posts enable row level security;
alter table public.votes enable row level security;

drop policy if exists "posts are public" on public.posts;
create policy "posts are public" on public.posts for select using (not hidden or user_id = auth.uid());

drop policy if exists "post your own, before the deadline" on public.posts;
create policy "post your own, before the deadline" on public.posts for insert
  with check (user_id = auth.uid() and public.posting_open(year) and not hidden);

drop policy if exists "edit your own, before the deadline" on public.posts;
create policy "edit your own, before the deadline" on public.posts for update
  using (user_id = auth.uid() and public.posting_open(year))
  with check (user_id = auth.uid() and public.posting_open(year) and not hidden);

drop policy if exists "see your own backing" on public.votes;
create policy "see your own backing" on public.votes for select using (backer_id = auth.uid());

-- Users may not flip moderation flags or move a post to another year.
create or replace function public.posts_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    if new.year <> old.year or new.user_id <> old.user_id or new.created_at <> old.created_at then
      raise exception 'year, owner and created_at cannot change';
    end if;
    if new.hidden <> old.hidden and auth.role() <> 'service_role' then
      raise exception 'only the owner of the site can hide posts';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists posts_guard on public.posts;
create trigger posts_guard before insert or update on public.posts for each row execute function public.posts_guard();

-- Five votes per backer per year.
create or replace function public.votes_limit() returns trigger language plpgsql as $$
begin
  if (select count(*) from public.votes where backer_id = new.backer_id and year = new.year) >= 5 then
    raise exception 'five votes per year';
  end if;
  return new;
end $$;
drop trigger if exists votes_limit on public.votes;
create trigger votes_limit before insert on public.votes for each row execute function public.votes_limit();

-- Public ranking: counts distinct backers, never shows who backed what.
create or replace view public.harbor with (security_invoker = false) as
  select p.user_id, p.year, p.name, p.title, p.what, p.helps, p.source, p.link, p.created_at,
         (select count(*) from public.votes v where v.post_user = p.user_id and v.year = p.year) as backers
  from public.posts p
  where not p.hidden;

grant select on public.harbor to anon, authenticated;
revoke all on public.votes from anon;
grant select on public.votes to authenticated;
grant select, insert, update on public.posts to authenticated;
grant select on public.posts to anon;
