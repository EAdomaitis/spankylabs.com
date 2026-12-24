create or replace function public.posting_open(y int) returns boolean
language sql stable as $$
  select y = 2026 and now() < timestamptz '2027-01-01 00:00:00 America/Chicago'
$$;
