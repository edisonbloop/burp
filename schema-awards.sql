-- BURP — The BURP Awards 2026 (first anniversary)
-- Run this in the Supabase SQL Editor (safe to re-run).
--
-- Signed-in members vote at /awards: one pick per award (two people for the
-- pair awards), plus an optional one-line reason. Nominees are the people in
-- the CRM roster who aren't marked inactive. Members can change their votes
-- until an admin closes voting. The categories themselves live in code
-- (types/awards.ts), so `category` is the award's slug.
--
-- All access goes through server code (service-role key), so RLS is on with
-- no policies.

create table if not exists public.award_votes (
  id uuid primary key default gen_random_uuid(),
  voter_id uuid not null references auth.users(id) on delete cascade,
  category text not null,
  nominee_id uuid not null references public.people(id) on delete cascade,
  partner_id uuid references public.people(id) on delete cascade, -- second person, pair awards only
  reason text,
  updated_at timestamptz not null default now(),
  constraint award_votes_one_per_category unique (voter_id, category),
  constraint award_votes_pair_distinct check (partner_id is null or partner_id <> nominee_id)
);

create index if not exists idx_award_votes_category on public.award_votes (category);

alter table public.award_votes enable row level security;

-- One row of settings: whether voting is open.
create table if not exists public.award_settings (
  id int primary key default 1 check (id = 1),
  voting_open boolean not null default true
);
insert into public.award_settings (id) values (1) on conflict (id) do nothing;
alter table public.award_settings enable row level security;
