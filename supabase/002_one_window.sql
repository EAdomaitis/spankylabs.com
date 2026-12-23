-- Posting is a single window that closes for good at midnight Dec 31, 2026 -> Jan 1, 2027 (US Eastern).
-- After that nobody can post or edit, ever: the harbor becomes a permanent record.
-- One post per person, total.
create or replace function public.posting_open(y int) returns boolean
language sql stable as $$
  select y = 2026 and now() < timestamptz '2027-01-01 00:00:00 America/New_York'
$$;

create unique index if not exists posts_one_per_person on public.posts (user_id);
