-- Voting stays open indefinitely (Eric, 2026-12-24). Posting still closes at the end of 2026.
create or replace function public.voting_open() returns boolean
language sql stable set search_path = '' as $$ select true $$;
