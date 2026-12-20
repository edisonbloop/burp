-- BURP Awards — nominations, then a shortlist, then voting.
-- Run this in the Supabase SQL Editor after schema-awards.sql (safe to re-run).
--
--   1. Nominating: signed-in members type who they'd nominate for each award
--      (award_nominations — what award_votes used to hold).
--   2. An admin merges spelling variants and shortlists finalists per award
--      (award_finalists), usually the most-nominated.
--   3. Voting: members pick one finalist per award (award_votes).
--   4. Closed: results go to the reveal.
--
-- award_votes is rebuilt to point at a finalist. It must be empty: this
-- refuses to run if anyone has voted under the old typed-name shape.

do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'award_votes' and column_name = 'nominee_name') then
    if exists (select 1 from public.award_votes) then
      raise exception 'award_votes already has typed votes; move them to award_nominations first';
    end if;
    drop table public.award_votes;
  end if;
end $$;

-- 1. Nominations: one per member per award (a pair for the pair awards).
create table if not exists public.award_nominations (
  id uuid primary key default gen_random_uuid(),
  voter_id uuid not null references auth.users(id) on delete cascade,
  category text not null,
  nominee_name text not null,
  partner_name text, -- second person, pair awards only
  reason text,
  updated_at timestamptz not null default now(),
  constraint award_nominations_one_per_category unique (voter_id, category)
);
create index if not exists idx_award_nominations_category on public.award_nominations (category);
alter table public.award_nominations enable row level security;

-- 2. The shortlist people vote on.
create table if not exists public.award_finalists (
  id uuid primary key default gen_random_uuid(),
  category text not null,
  nominee_name text not null,
  partner_name text,
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists idx_award_finalists_category on public.award_finalists (category);
alter table public.award_finalists enable row level security;

-- 3. Votes: one finalist per member per award.
create table if not exists public.award_votes (
  id uuid primary key default gen_random_uuid(),
  voter_id uuid not null references auth.users(id) on delete cascade,
  category text not null,
  finalist_id uuid not null references public.award_finalists(id) on delete cascade,
  reason text,
  updated_at timestamptz not null default now(),
  constraint award_votes_one_per_category unique (voter_id, category)
);
create index if not exists idx_award_votes_category on public.award_votes (category);
alter table public.award_votes enable row level security;

-- Which stage we're in.
alter table public.award_settings add column if not exists phase text not null default 'nominating';
alter table public.award_settings drop constraint if exists award_settings_phase_check;
alter table public.award_settings add constraint award_settings_phase_check
  check (phase in ('nominating', 'voting', 'closed'));
