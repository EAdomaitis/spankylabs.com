-- "How can I improve on this idea?" suggestions, free upvotes on them, following ideas.
-- Same rules as posts: sign in to write, clean text only, reports auto-hide, admins moderate.

-- 1. Improvements: anyone signed in can suggest how to make an idea better.
create table if not exists public.improvements (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  post_user  uuid not null,
  year       int  not null,
  name       text not null check (char_length(name) between 1 and 60),
  body       text not null check (char_length(body) between 3 and 600),
  hidden     boolean not null default false,
  created_at timestamptz not null default now(),
  foreign key (post_user, year) references public.posts (user_id, year) on delete cascade,
  check (name !~ '[[:cntrl:]]' and body !~ '[\x00-\x09\x0b-\x1f\x7f]' and name !~* 'https?://')
);
create index if not exists improvements_post on public.improvements (post_user, year);
alter table public.improvements enable row level security;
drop policy if exists "improvements are public" on public.improvements;
create policy "improvements are public" on public.improvements for select
  using (not hidden or user_id = auth.uid() or public.is_admin());
drop policy if exists "suggest as yourself" on public.improvements;
create policy "suggest as yourself" on public.improvements for insert to authenticated
  with check (user_id = auth.uid() and not hidden);
drop policy if exists "delete your own suggestion" on public.improvements;
create policy "delete your own suggestion" on public.improvements for delete to authenticated
  using (user_id = auth.uid());
drop policy if exists "admins moderate suggestions" on public.improvements;
create policy "admins moderate suggestions" on public.improvements for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
revoke all on public.improvements from anon, authenticated;
grant select on public.improvements to anon, authenticated;
grant insert (post_user, year, name, body), delete on public.improvements to authenticated;
grant update (hidden) on public.improvements to authenticated;

-- At most 20 suggestions a day per person (stops spam).
create or replace function public.improvements_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.improvements where user_id = new.user_id and created_at > now() - interval '1 day') >= 20 then
    raise exception 'too many suggestions today';
  end if;
  return new;
end $$;
drop trigger if exists improvements_guard on public.improvements;
create trigger improvements_guard before insert on public.improvements for each row execute function public.improvements_guard();

-- 2. Upvotes on suggestions: free, one per person per suggestion, not on your own.
create table if not exists public.improvement_votes (
  improvement_id bigint not null references public.improvements on delete cascade,
  user_id        uuid   not null default auth.uid() references auth.users on delete cascade,
  created_at     timestamptz not null default now(),
  primary key (improvement_id, user_id)
);
alter table public.improvement_votes enable row level security;
drop policy if exists "see your own upvotes" on public.improvement_votes;
create policy "see your own upvotes" on public.improvement_votes for select to authenticated using (user_id = auth.uid());
drop policy if exists "upvote as yourself" on public.improvement_votes;
create policy "upvote as yourself" on public.improvement_votes for insert to authenticated
  with check (user_id = auth.uid()
    and not exists (select 1 from public.improvements i where i.id = improvement_id and i.user_id = auth.uid()));
drop policy if exists "take back your upvote" on public.improvement_votes;
create policy "take back your upvote" on public.improvement_votes for delete to authenticated using (user_id = auth.uid());
revoke all on public.improvement_votes from anon, authenticated;
grant select, delete on public.improvement_votes to authenticated;
grant insert (improvement_id) on public.improvement_votes to authenticated;

-- Public list with upvote counts (never shows who upvoted).
create table if not exists public.improvement_totals (
  improvement_id bigint primary key references public.improvements on delete cascade,
  upvotes int not null default 0
);
alter table public.improvement_totals enable row level security;
drop policy if exists "suggestion totals are public" on public.improvement_totals;
create policy "suggestion totals are public" on public.improvement_totals for select using (true);
revoke all on public.improvement_totals from anon, authenticated;
grant select on public.improvement_totals to anon, authenticated;

create or replace function public.improvement_tally() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k bigint := coalesce(new.improvement_id, old.improvement_id);
begin
  insert into public.improvement_totals (improvement_id, upvotes)
  values (k, (select count(*) from public.improvement_votes where improvement_id = k))
  on conflict (improvement_id) do update set upvotes = excluded.upvotes;
  return null;
end $$;
drop trigger if exists improvement_tally on public.improvement_votes;
create trigger improvement_tally after insert or delete on public.improvement_votes
  for each row execute function public.improvement_tally();

drop view if exists public.improvements_ranked;
create view public.improvements_ranked with (security_invoker = true) as
select i.id, i.user_id, i.post_user, i.year, i.name, i.body, i.created_at, coalesce(t.upvotes, 0) as upvotes
from public.improvements i
left join public.improvement_totals t on t.improvement_id = i.id
where not i.hidden;
grant select on public.improvements_ranked to anon, authenticated;

-- 3. Reports on suggestions: three different people hide it until an admin looks.
create table if not exists public.improvement_reports (
  improvement_id bigint not null references public.improvements on delete cascade,
  reporter       uuid not null default auth.uid() references auth.users on delete cascade,
  reason         text not null check (reason in ('scam','hate','illegal','sexual','private-info','malware','spam','other')),
  created_at     timestamptz not null default now(),
  primary key (improvement_id, reporter)
);
alter table public.improvement_reports enable row level security;
drop policy if exists "report suggestions as yourself" on public.improvement_reports;
create policy "report suggestions as yourself" on public.improvement_reports for insert to authenticated with check (reporter = auth.uid());
drop policy if exists "admins read suggestion reports" on public.improvement_reports;
create policy "admins read suggestion reports" on public.improvement_reports for select to authenticated using (public.is_admin());
revoke all on public.improvement_reports from anon, authenticated;
grant insert (improvement_id, reason) on public.improvement_reports to authenticated;
grant select on public.improvement_reports to authenticated;

create or replace function public.improvement_autohide() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.improvement_reports where reporter = new.reporter and created_at > now() - interval '1 day') > 20 then
    raise exception 'too many reports today';
  end if;
  update public.improvements set hidden = true
   where id = new.improvement_id
     and (select count(*) from public.improvement_reports r where r.improvement_id = new.improvement_id) >= 3;
  return new;
end $$;
drop trigger if exists improvement_autohide on public.improvement_reports;
create trigger improvement_autohide after insert on public.improvement_reports for each row execute function public.improvement_autohide();

-- 4. Follow ideas: private to you.
create table if not exists public.follows (
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  post_user  uuid not null,
  year       int  not null,
  created_at timestamptz not null default now(),
  primary key (user_id, post_user, year),
  foreign key (post_user, year) references public.posts (user_id, year) on delete cascade
);
alter table public.follows enable row level security;
drop policy if exists "your follows" on public.follows;
create policy "your follows" on public.follows for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.follows from anon, authenticated;
grant select, delete on public.follows to authenticated;
grant insert (post_user, year) on public.follows to authenticated;

-- 5. Suggestion count and newest-first support on the public ranking.
drop view if exists public.harbor;
create view public.harbor with (security_invoker = true) as
select p.user_id, p.year, p.name, p.title, p.what, p.helps, p.source, p.link, p.created_at,
       coalesce(t.votes, 0)::integer as votes, coalesce(t.backers, 0) as backers,
       (select count(*) from public.improvements i where i.post_user = p.user_id and i.year = p.year and not i.hidden)::integer as ideas
from public.posts p
left join public.post_totals t on t.post_user = p.user_id and t.year = p.year
where not p.hidden;
grant select on public.harbor to anon, authenticated;

-- 6. Moderation queue for suggestions.
create or replace function public.admin_improvements()
returns table (id bigint, post_title text, name text, body text, hidden boolean, reports bigint, reasons text)
language sql stable security definer set search_path = '' as $$
  select i.id, p.title, i.name, i.body, i.hidden, count(r.*), string_agg(distinct r.reason, ', ')
  from public.improvements i
  join public.posts p on p.user_id = i.post_user and p.year = i.year
  join public.improvement_reports r on r.improvement_id = i.id
  where public.is_admin()
  group by i.id, p.title order by i.hidden desc, count(r.*) desc
$$;
revoke execute on function public.admin_improvements() from public, anon;
grant execute on function public.admin_improvements() to authenticated;

revoke execute on function public.improvements_guard()   from public, anon, authenticated;
revoke execute on function public.improvement_tally()    from public, anon, authenticated;
revoke execute on function public.improvement_autohide() from public, anon, authenticated;
