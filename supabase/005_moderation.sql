-- Reports, auto-hide, admin moderation, and tighter rules.

-- Admins (site owner). Nobody can write this table except through the SQL editor.
create table if not exists public.admins (user_id uuid primary key references auth.users on delete cascade);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;
insert into public.admins (user_id) values ('f8c33ef7-ca0f-43b2-9db7-7d0f1995081a') on conflict do nothing;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- Moderation state on posts.
alter table public.posts add column if not exists reviewed boolean not null default false;  -- admin cleared it; no more auto-hide

-- Posts: everyone sees visible posts, you see your own, admins see everything.
drop policy if exists "posts are public" on public.posts;
create policy "posts are public" on public.posts for select
  using (not hidden or user_id = auth.uid() or public.is_admin());

-- Only admins may change a post, and only its moderation flags.
revoke update on public.posts from authenticated;
grant update (hidden, reviewed) on public.posts to authenticated;
drop policy if exists "admins moderate" on public.posts;
create policy "admins moderate" on public.posts for update using (public.is_admin()) with check (public.is_admin());

-- New posts can't set moderation flags.
drop policy if exists "post your own, before the deadline" on public.posts;
create policy "post your own, before the deadline" on public.posts for insert
  with check (user_id = auth.uid() and public.posting_open(year) and not hidden and not reviewed);

-- Runs as the caller, so current_user tells a real user apart from the auto-hide trigger.
create or replace function public.posts_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if new.user_id <> old.user_id or new.year <> old.year or new.created_at <> old.created_at
       or new.name <> old.name or new.title <> old.title or new.what <> old.what or new.helps <> old.helps
       or new.source <> old.source or coalesce(new.link,'') <> coalesce(old.link,'') then
      raise exception 'posts are final';
    end if;
    if (new.hidden <> old.hidden or new.reviewed <> old.reviewed)
       and not (public.is_admin() or auth.role() = 'service_role' or current_user = 'postgres') then
      raise exception 'only the site owner can moderate posts';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

-- Stricter content: no control characters, no links hidden in the text fields.
alter table public.posts drop constraint if exists posts_clean_text;
alter table public.posts add constraint posts_clean_text check (
  name  !~ '[\x00-\x08\x0B-\x1F\x7F]' and title !~ '[\x00-\x08\x0B-\x1F\x7F]' and
  what  !~ '[\x00-\x08\x0B-\x1F\x7F]' and helps !~ '[\x00-\x08\x0B-\x1F\x7F]' and
  name !~* 'https?://' and title !~* 'https?://' and helps !~* 'https?://'
) not valid;

-- Reports: one per person per post; only admins can read them.
create table if not exists public.reports (
  id         bigint generated always as identity primary key,
  reporter   uuid not null default auth.uid() references auth.users on delete cascade,
  post_user  uuid not null,
  year       int  not null,
  reason     text not null check (reason in ('scam','hate','illegal','sexual','private-info','malware','spam','other')),
  note       text check (note is null or char_length(note) <= 300),
  created_at timestamptz not null default now(),
  unique (reporter, post_user, year),
  foreign key (post_user, year) references public.posts (user_id, year) on delete cascade,
  check (reporter <> post_user)
);
alter table public.reports enable row level security;
drop policy if exists "report as yourself" on public.reports;
create policy "report as yourself" on public.reports for insert to authenticated with check (reporter = auth.uid());
drop policy if exists "admins read reports" on public.reports;
create policy "admins read reports" on public.reports for select to authenticated using (public.is_admin());
revoke all on public.reports from anon;
grant select, insert on public.reports to authenticated;

-- A person can file at most 20 reports a day (stops report-spam).
create or replace function public.reports_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.reports where reporter = new.reporter and created_at > now() - interval '1 day') >= 20 then
    raise exception 'too many reports today';
  end if;
  return new;
end $$;
drop trigger if exists reports_guard on public.reports;
create trigger reports_guard before insert on public.reports for each row execute function public.reports_guard();

-- Five different people reporting hides a post until an admin reviews it.
create or replace function public.reports_autohide() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.posts p set hidden = true
   where p.user_id = new.post_user and p.year = new.year and not p.reviewed and not p.hidden
     and (select count(distinct r.reporter) from public.reports r where r.post_user = new.post_user and r.year = new.year) >= 5;
  return new;
end $$;
drop trigger if exists reports_autohide on public.reports;
create trigger reports_autohide after insert on public.reports for each row execute function public.reports_autohide();

-- Admin view of reported posts.
create or replace function public.admin_queue()
returns table (post_user uuid, year int, name text, title text, what text, source text, link text,
               hidden boolean, reviewed boolean, reports bigint, reasons text, notes text)
language sql stable security definer set search_path = public as $$
  select p.user_id, p.year, p.name, p.title, p.what, p.source, p.link, p.hidden, p.reviewed,
         count(r.id), string_agg(distinct r.reason, ', '), string_agg(r.note, ' | ')
  from public.posts p join public.reports r on r.post_user = p.user_id and r.year = p.year
  where public.is_admin()
  group by p.user_id, p.year
  order by p.hidden desc, count(r.id) desc
$$;
revoke all on function public.admin_queue() from public;
grant execute on function public.admin_queue() to authenticated;

-- Lock down helper functions' search paths.
alter function public.posting_open(int) set search_path = public;
alter function public.voting_open() set search_path = public;
alter function public.votes_window() set search_path = public;
