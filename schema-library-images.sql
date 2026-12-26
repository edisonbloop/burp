-- BURP — Library images
-- Run this in the Supabase SQL Editor (safe to re-run).
--
-- Adds an optional cover image to library pieces, and the storage bucket that
-- holds covers and the images placed inside articles.

alter table public.library_items
  add column if not exists cover_url text;

-- Public read; uploads only happen in server code (service role), so no
-- insert policy is needed.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('library', 'library', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
