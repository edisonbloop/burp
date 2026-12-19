-- BURP — The BURP Awards 2026 (first anniversary)
-- Run this in the Supabase SQL Editor (safe to re-run).
--
-- Who's voting, at /awards:
--   1. Signed-in members whose account is linked to their CRM person
--      (people.linked_user_id) vote straight away.
--   2. Everyone else enters their phone number, matched (last 9 digits)
--      against people.phone in the CRM roster (everyone not marked inactive).
--   3. A number we don't have (or a signed-in member who isn't linked yet)
--      leaves their name in award_requests. An admin matches it to the right
--      person, which saves the number to the CRM (and links the account).
-- A match gives that browser the person's secret token, also in a private
-- link an admin can copy, so each person has one ballot. An admin can reset
-- a token to cut off old links.
--
-- Each voter makes one pick per award (two people for the pair awards), plus
-- an optional one-line reason, and can change votes until voting closes. The
-- categories live in code (types/awards.ts), so `category` is the award slug.
--
-- All access goes through server code (service-role key), so RLS is on with
-- no policies.

create extension if not exists "pgcrypto";

-- An earlier draft keyed votes by site account (auth.users). It was never
-- deployed; replace it if it's there.
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'award_votes')
     and not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'award_votes' and column_name = 'voter_person_id')
  then
    drop table public.award_votes;
  end if;
end $$;

-- Who has claimed which name, and the secret that proves it.
create table if not exists public.award_voters (
  person_id uuid primary key references public.people(id) on delete cascade,
  token text not null unique,
  claimed_at timestamptz not null default now()
);
alter table public.award_voters enable row level security;

create table if not exists public.award_votes (
  id uuid primary key default gen_random_uuid(),
  voter_person_id uuid not null references public.award_voters(person_id) on delete cascade,
  category text not null,
  nominee_id uuid not null references public.people(id) on delete cascade,
  partner_id uuid references public.people(id) on delete cascade, -- second person, pair awards only
  reason text,
  updated_at timestamptz not null default now(),
  constraint award_votes_one_per_category unique (voter_person_id, category),
  constraint award_votes_pair_distinct check (partner_id is null or partner_id <> nominee_id),
  constraint award_votes_not_self check (nominee_id <> voter_person_id and (partner_id is null or partner_id <> voter_person_id))
);
create index if not exists idx_award_votes_category on public.award_votes (category);
alter table public.award_votes enable row level security;

-- People we couldn't recognise, waiting for an admin to say who they are.
-- One request per phone number (or per site account, when signed in).
create table if not exists public.award_requests (
  id uuid primary key default gen_random_uuid(),
  name text not null,             -- what they typed, e.g. "Caleb Mensah"
  phone text,                     -- as they typed it
  phone_key text unique,          -- last 9 digits, for matching
  user_id uuid unique references auth.users(id) on delete cascade, -- when signed in
  created_at timestamptz not null default now(),
  constraint award_requests_has_contact check (phone_key is not null or user_id is not null)
);
alter table public.award_requests enable row level security;

-- One row of settings: whether voting is open.
create table if not exists public.award_settings (
  id int primary key default 1 check (id = 1),
  voting_open boolean not null default true
);
insert into public.award_settings (id) values (1) on conflict (id) do nothing;
alter table public.award_settings enable row level security;
