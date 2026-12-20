-- BURP — Secret Santa by sign-in
-- Run this in the Supabase SQL Editor (safe to re-run).
--
-- Members sign in at /secret-santa and join the year's round under the name
-- their Secret Santa will see (their account name by default), with an
-- optional gift hint. While joining is open (secret_santa_rounds.is_active),
-- people can join or leave. An admin then draws: everyone who joined is put
-- in one random loop, so nobody gifts themselves and nobody is left out.
-- People who join after the draw wait until an admin fits them into the loop.
--
-- This replaces picking from the CRM roster (secret_santa_assignments, which
-- is left untouched). The round table is shared. All access goes through
-- server code (service-role key), so RLS is on with no policies.

create table if not exists public.secret_santa_entries (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.secret_santa_rounds(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,  -- what their Secret Santa sees
  hint text,           -- optional: likes, sizes, "no chocolate please"
  created_at timestamptz not null default now(),
  constraint secret_santa_entries_one_per_round unique (round_id, user_id)
);
alter table public.secret_santa_entries enable row level security;

create table if not exists public.secret_santa_pairs (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.secret_santa_rounds(id) on delete cascade,
  giver_entry_id uuid not null references public.secret_santa_entries(id) on delete cascade,
  recipient_entry_id uuid not null references public.secret_santa_entries(id) on delete cascade,
  seen_at timestamptz,  -- when the giver first saw who they're gifting
  created_at timestamptz not null default now(),
  constraint secret_santa_pairs_not_self check (giver_entry_id <> recipient_entry_id),
  constraint secret_santa_pairs_one_giver unique (round_id, giver_entry_id),
  constraint secret_santa_pairs_one_recipient unique (round_id, recipient_entry_id)
);
alter table public.secret_santa_pairs enable row level security;
