-- KawanCV setup. Run once in Supabase: SQL Editor -> New query -> paste -> Run.
-- The /admin setup wizard fills in {{ADMIN_EMAIL}} for you; if running by hand, replace it with the admin's email.
-- Safe to re-run.

create table if not exists public.site_content (
  id int primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.site_content enable row level security;

-- Table privileges (newer Supabase projects don't grant these automatically); RLS below still decides who may write.
grant select on public.site_content to anon, authenticated;
grant insert, update on public.site_content to authenticated;

drop policy if exists "public read" on public.site_content;
create policy "public read" on public.site_content
  for select using (true);

drop policy if exists "admin write" on public.site_content;
create policy "admin write" on public.site_content
  for all to authenticated
  using ((auth.jwt() ->> 'email') = '{{ADMIN_EMAIL}}')
  with check ((auth.jwt() ->> 'email') = '{{ADMIN_EMAIL}}');

-- Public bucket for profile photo and portfolio images.
insert into storage.buckets (id, name, public)
values ('media', 'media', true)
on conflict (id) do nothing;

drop policy if exists "admin upload media" on storage.objects;
create policy "admin upload media" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'media' and (auth.jwt() ->> 'email') = '{{ADMIN_EMAIL}}');

drop policy if exists "admin list media" on storage.objects;
create policy "admin list media" on storage.objects
  for select to authenticated
  using (bucket_id = 'media' and (auth.jwt() ->> 'email') = '{{ADMIN_EMAIL}}');

drop policy if exists "admin delete media" on storage.objects;
create policy "admin delete media" on storage.objects
  for delete to authenticated
  using (bucket_id = 'media' and (auth.jwt() ->> 'email') = '{{ADMIN_EMAIL}}');

-- ---------- v2: contact form, visit stats, revision history ----------

create table if not exists public.messages (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 1 and 100),
  email text not null check (char_length(email) between 3 and 200),
  message text not null check (char_length(message) between 1 and 5000),
  read boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.messages enable row level security;
grant insert on public.messages to anon, authenticated;
grant select, update, delete on public.messages to authenticated;

drop policy if exists "anyone can send" on public.messages;
create policy "anyone can send" on public.messages
  for insert to anon, authenticated with check (read = false);
drop policy if exists "admin manages messages" on public.messages;
create policy "admin manages messages" on public.messages
  for all to authenticated
  using ((auth.jwt() ->> 'email') = '{{ADMIN_EMAIL}}')
  with check ((auth.jwt() ->> 'email') = '{{ADMIN_EMAIL}}');

create table if not exists public.visits (
  day date primary key,
  count integer not null default 0
);
alter table public.visits enable row level security;
grant select on public.visits to authenticated;
drop policy if exists "admin reads visits" on public.visits;
create policy "admin reads visits" on public.visits
  for select to authenticated using ((auth.jwt() ->> 'email') = '{{ADMIN_EMAIL}}');

-- Visitors can only bump today's counter, never read or edit the table directly.
create or replace function public.track_visit() returns void
language sql security definer set search_path = public as $$
  insert into public.visits (day, count) values (current_date, 1)
  on conflict (day) do update set count = public.visits.count + 1;
$$;
revoke all on function public.track_visit() from public;
grant execute on function public.track_visit() to anon, authenticated;

create table if not exists public.revisions (
  id bigint generated always as identity primary key,
  data jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.revisions enable row level security;
grant select on public.revisions to authenticated;
drop policy if exists "admin reads revisions" on public.revisions;
create policy "admin reads revisions" on public.revisions
  for select to authenticated using ((auth.jwt() ->> 'email') = '{{ADMIN_EMAIL}}');

-- Every save keeps the previous version; only the newest 30 are kept.
create or replace function public.snapshot_content() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.revisions (data, created_at) values (old.data, old.updated_at);
  delete from public.revisions where id not in (select id from public.revisions order by id desc limit 30);
  return new;
end;
$$;
drop trigger if exists site_content_snapshot on public.site_content;
create trigger site_content_snapshot before update on public.site_content
  for each row execute function public.snapshot_content();

-- Lets the app check whether this SQL (and which version of it) has been run.
create or replace function public.cvcms_version() returns integer
language sql stable as $$ select 2 $$;
grant execute on function public.cvcms_version() to anon, authenticated;
