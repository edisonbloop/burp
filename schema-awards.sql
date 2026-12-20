-- BURP — The BURP Awards 2026 (first anniversary)
-- Run this in the Supabase SQL Editor (safe to re-run).
--
-- Signed-in members vote at /awards: one name per award (two names for the
-- pair awards), typed in themselves, plus an optional one-line reason. They
-- can change their votes until an admin closes voting. The categories live in
-- code (types/awards.ts), so `category` is the award's slug.
--
-- Names are typed, not picked from the CRM roster, so the same person can be
-- spelled several ways ("Edison", "Edison Ade"). Votes are grouped ignoring
-- capitals, spaces and punctuation, and an admin can merge the rest
-- (award_merges) before the reveal.
--
-- All access goes through server code (service-role key), so RLS is on with
-- no policies.

-- Earlier drafts stored roster ids (nominee_id) instead of typed names. They
-- were never used for real votes; replace that table if it's still there.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'award_votes' and column_name = 'nominee_id'
  ) then
    drop table public.award_votes;
  end if;
end $$;
drop table if exists public.award_voters;
drop table if exists public.award_requests;

create table if not exists public.award_votes (
  id uuid primary key default gen_random_uuid(),
  voter_id uuid not null references auth.users(id) on delete cascade,
  category text not null,
  nominee_name text not null,
  partner_name text, -- second person, pair awards only
  reason text,
  updated_at timestamptz not null default now(),
  constraint award_votes_one_per_category unique (voter_id, category)
);
create index if not exists idx_award_votes_category on public.award_votes (category);
alter table public.award_votes enable row level security;

-- Admin merges of spelling variants: every vote for `variant_key` (a name with
-- capitals, spaces and punctuation stripped) counts for `target_name` instead.
create table if not exists public.award_merges (
  variant_key text primary key,
  target_name text not null,
  created_at timestamptz not null default now()
);
alter table public.award_merges enable row level security;

-- One row of settings: whether voting is open.
create table if not exists public.award_settings (
  id int primary key default 1 check (id = 1),
  voting_open boolean not null default true
);
insert into public.award_settings (id) values (1) on conflict (id) do nothing;
alter table public.award_settings enable row level security;
