-- KawanCV — SaaS (multi-tenant) schema.
-- Run by the operator once per Supabase project: SQL Editor -> New query -> paste -> Run. Safe to re-run.
-- Use a separate Supabase project from any self-host install (table names don't clash, but keep data apart).
-- Tests: `pnpm run test:db` (scripts/test-saas-db.sh) runs supabase/saas/test/isolation.sql against this file.

-- ---------- Sites ----------

-- Subdomains that must never belong to a user: service names, brands people get phished with,
-- and (anywhere in the slug) words used by gambling/porn spam and the worst profanity.
-- Changing this list doesn't touch existing sites; suspend those from the operator panel.
create or replace function public.cvcms_slug_reserved(s text) returns boolean
language sql immutable as $$
  select s = any (array[
    'www', 'app', 'api', 'admin', 'users', 'user', 'dashboard', 'auth', 'login', 'signin', 'signup', 'daftar', 'masuk', 'billing',
    'mail', 'email', 'smtp', 'imap', 'ftp', 'ns1', 'ns2', 'cdn', 'static', 'assets', 'media', 'storage', 'files', 'img',
    'blog', 'docs', 'help', 'bantuan', 'support', 'status', 'about', 'tentang', 'pricing', 'harga', 'operator',
    'syarat', 'privasi', 'terms', 'privacy', 'legal', 'security', 'abuse', 'lapor', 'report', 'webmaster', 'postmaster',
    'cv', 'sample', 'portofolio-img', 'undangan', 'sitemap', 'kawancv', 'kawan', 'carina', 'cvcms', 'official', 'resmi', 'test', 'demo', 'contoh', 'root', 'system', 'null',
    'bca', 'bri', 'bni', 'mandiri', 'btn', 'bsi', 'cimb', 'permata', 'danamon', 'paypal', 'gopay', 'ovo', 'shopeepay',
    'linkaja', 'shopee', 'tokopedia', 'bukalapak', 'lazada', 'google', 'facebook', 'instagram', 'whatsapp', 'tiktok',
    'apple', 'microsoft', 'linkedin', 'pajak', 'djp', 'bpjs', 'polri', 'kemnaker', 'pemerintah', 'gov'
  ]) or s ~ '(judi|slot|gacor|togel|toto|maxwin|casino|kasino|bokep|porn|xxx|ngentot|kontol|memek|jancok|bangsat)'
$$;

create table if not exists public.sites (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  slug text not null unique,
  custom_domain text unique,
  plan text not null default 'free',
  status text not null default 'active',
  draft jsonb not null default '{}'::jsonb,
  published jsonb,
  published_at timestamptz,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint sites_slug_format check (slug ~ '^[a-z0-9](-?[a-z0-9]){2,29}$' and not public.cvcms_slug_reserved(slug)),
  constraint sites_domain_format check (custom_domain is null or custom_domain ~ '^[a-z0-9.-]+\.[a-z]{2,}$'),
  constraint sites_plan check (plan in ('free', 'pro', 'business')),
  constraint sites_status check (status in ('active', 'suspended'))
);
create index if not exists sites_owner_idx on public.sites (owner_id);
-- v2: a custom domain only serves the site once DNS/ownership is verified (set by api/domain.js).
alter table public.sites add column if not exists domain_verified_at timestamptz;
-- v4: paid period end (null on a paid plan = no end, set by the operator) and the one-time Pro trial.
alter table public.sites add column if not exists pro_until timestamptz;
alter table public.sites add column if not exists trial_used_at timestamptz;
-- v12: no free-forever plan. Each account gets one 30-day trial with the free features; after that the site
-- is not public until it's on Pro (content is kept). Sites that exist when v12 runs get 30 days from then.
alter table public.sites add column if not exists trial_until timestamptz not null default now() + interval '30 days';
-- v16: the package (plan_catalog.id) a site bought on its own; null = 'pro' (bought before v16). See cvcms_site_package.
alter table public.sites add column if not exists package text;
-- v30: a template the site showed before its package lost it; shown until the next publish (owners cannot write it).
alter table public.sites add column if not exists kept_template text;
create table if not exists public.trial_starts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  started_at timestamptz not null default now()
);
alter table public.trial_starts enable row level security;
revoke all on public.trial_starts from anon, authenticated;
insert into public.trial_starts (user_id) select distinct owner_id from public.sites on conflict do nothing;

-- v32: days of the public trial, from the trial package (plan_catalog.days); 15 before the column is filled.
-- plpgsql resolves the query when it runs, after the catalog below exists.
create or replace function public.cvcms_trial_days() returns int
language plpgsql stable security definer set search_path = public as $$
begin
  return coalesce((select days from public.plan_catalog where id = 'trial'), 15);
end $$;

-- The trial runs per account: a second (or re-created) site doesn't restart it.
create or replace function public.cvcms_trial_site() returns trigger
language plpgsql security definer set search_path = public as $$
declare t timestamptz;
begin
  insert into public.trial_starts (user_id) values (new.owner_id) on conflict do nothing;
  -- v28: one 30-day public trial per account (the trial row's features, = Starter's), from the account's first site.
  -- v32: as long as the trial package's days (set in the admin panel), 15 when unset.
  select started_at + make_interval(days => public.cvcms_trial_days()) into t from public.trial_starts where user_id = new.owner_id;
  new.trial_until := t;
  return new;
end $$;
drop trigger if exists sites_trial on public.sites;
create trigger sites_trial before insert on public.sites for each row execute function public.cvcms_trial_site();

-- v7: Agency plan (one subscription, up to 10 sites, all Pro) and client editors invited by link.
create table if not exists public.agencies (
  user_id uuid primary key references auth.users (id) on delete cascade,
  until timestamptz not null
);
-- v9: Institution plan (same machinery, more sites) and white-label (agency name/link on its sites' footer).
alter table public.agencies add column if not exists max_sites int not null default 10;
alter table public.agencies add column if not exists brand_name text;
alter table public.agencies add column if not exists brand_url text;
-- v13: which kind of package was bought last ('agency' | 'institution'); null on older rows = guess from max_sites.
alter table public.agencies add column if not exists kind text check (kind in ('agency', 'institution'));
-- v16: the multi-site package bought last (plan_catalog.id); null = the seeded 'agency' / 'institution'.
alter table public.agencies add column if not exists package text;
alter table public.agencies drop constraint if exists agencies_brand_check;
alter table public.agencies add constraint agencies_brand_check
  check (char_length(brand_name) <= 60 and (brand_url is null or brand_url ~ '^https://[^\s"<>]{3,200}$'));
alter table public.agencies enable row level security;
revoke all on public.agencies from anon, authenticated;
grant select on public.agencies to authenticated;
grant update (brand_name, brand_url) on public.agencies to authenticated;
drop policy if exists "user brands own agency" on public.agencies;
create policy "user brands own agency" on public.agencies for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "user reads own agency" on public.agencies;
create policy "user reads own agency" on public.agencies for select to authenticated using (user_id = auth.uid());

create table if not exists public.site_editors (
  site_id uuid not null references public.sites (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (site_id, user_id)
);
create index if not exists site_editors_user_idx on public.site_editors (user_id);
alter table public.site_editors enable row level security;
revoke all on public.site_editors from anon, authenticated;

create or replace function public.cvcms_is_editor(p_site uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.site_editors where site_id = p_site and user_id = auth.uid())
$$;

-- Sites an account may own: 10 while its Agency plan runs, otherwise 1. Sites beyond that stay, but no new ones.
create or replace function public.cvcms_site_limit(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select max_sites from public.agencies where user_id = p_user and until > now()), 1)
$$;
create or replace function public.cvcms_site_count(p_user uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.sites where owner_id = p_user
$$;
revoke all on function public.cvcms_is_editor(uuid), public.cvcms_site_limit(uuid), public.cvcms_site_count(uuid) from public;
grant execute on function public.cvcms_is_editor(uuid), public.cvcms_site_limit(uuid), public.cvcms_site_count(uuid) to authenticated;

alter table public.sites enable row level security;

-- Owners may only ever write slug (on create) and draft. plan, status, custom_domain, owner_id
-- and published are changed by the operator or by the security-definer functions below.
revoke all on public.sites from anon, authenticated;
grant select, delete on public.sites to authenticated;
grant insert (slug) on public.sites to authenticated;
grant update (draft) on public.sites to authenticated;

drop policy if exists "owner reads own sites" on public.sites;
create policy "owner reads own sites" on public.sites
  for select to authenticated using (owner_id = auth.uid() or public.cvcms_is_editor(id));

drop policy if exists "owner creates one site" on public.sites;
create policy "owner creates one site" on public.sites
  for insert to authenticated
  with check (owner_id = auth.uid() and public.cvcms_site_count(auth.uid()) < public.cvcms_site_limit(auth.uid()));

-- Editors (clients invited by an agency) change the draft too; deleting, paying and domains stay with the owner.
drop policy if exists "owner edits own draft" on public.sites;
create policy "owner edits own draft" on public.sites
  for update to authenticated using (owner_id = auth.uid() or public.cvcms_is_editor(id))
  with check (owner_id = auth.uid() or public.cvcms_is_editor(id));

drop policy if exists "owner deletes own site" on public.sites;
create policy "owner deletes own site" on public.sites
  for delete to authenticated using (owner_id = auth.uid());

-- updated_at tracks draft edits only, so "updated_at > published_at" means "unpublished changes".
create or replace function public.cvcms_touch_draft() returns trigger
language plpgsql as $$
begin
  if new.draft is distinct from old.draft then new.updated_at := now(); end if;
  -- A new (or removed) domain must be verified again.
  if new.custom_domain is distinct from old.custom_domain then new.domain_verified_at := null; end if;
  -- v30: publishing again drops the kept template (the new content had to pass the package's list).
  if new.published is distinct from old.published then new.kept_template := null; end if;
  -- v29: a newly set own domain must be .my.id; domains connected before stay.
  if new.custom_domain is distinct from old.custom_domain and new.custom_domain is not null and new.custom_domain not like '%.my.id' then
    raise exception 'Domain sendiri harus berakhiran .my.id.' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists sites_touch_draft on public.sites;
create trigger sites_touch_draft before update on public.sites
  for each row execute function public.cvcms_touch_draft();

-- Helpers for policies that must look at sites the caller can't select (visitors, other tenants).
-- Active = not suspended and publicly visible (v12: on Pro or in the trial). plpgsql: cvcms_live is defined below.
create or replace function public.cvcms_site_active(p_site uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  return exists (select 1 from public.sites where id = p_site and status = 'active' and public.cvcms_live(plan, pro_until, trial_until));
end $$;

-- "Owns" = may work on the site's content: the owner or an invited editor. Owner-only checks use owner_id.
create or replace function public.cvcms_owns_site(p_site uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.sites where id = p_site and owner_id = auth.uid()) or public.cvcms_is_editor(p_site)
$$;

-- v21: account classes. auth.users.raw_app_meta_data ->> 'role': 'operator' (admin, set only by the server
-- script), 'tester' (set by an admin in the panel), or none (an ordinary user). Read from auth.users, not the
-- JWT, so a change applies at once.
create or replace function public.cvcms_user_role(p_user uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select u.raw_app_meta_data ->> 'role' from auth.users u where u.id = p_user), '')
$$;
create or replace function public.cvcms_is_tester_user(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$ select public.cvcms_user_role(p_user) = 'tester' $$;
revoke all on function public.cvcms_user_role(uuid), public.cvcms_is_tester_user(uuid) from public, anon, authenticated;

-- Storage paths start with the site id: "<site uuid>/portfolio/file.jpg".
create or replace function public.cvcms_owns_path(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.sites
    where id::text = (string_to_array(p_name, '/'))[1] and (owner_id = auth.uid() or public.cvcms_is_editor(id))
  )
$$;

-- ---------- Plans (same lists as src/lib/plans.js; a unit test checks they match) ----------

create or replace function public.cvcms_pro(p_plan text, p_until timestamptz) returns boolean
language sql stable as $$ select p_plan <> 'free' and (p_until is null or p_until > now()) $$;

-- Public = on Pro, or still in the trial.
create or replace function public.cvcms_live(p_plan text, p_pro_until timestamptz, p_trial_until timestamptz) returns boolean
language sql stable as $$ select public.cvcms_pro(p_plan, p_pro_until) or coalesce(p_trial_until > now(), false) $$;

create or replace function public.cvcms_free_templates() returns text[]
language sql immutable as $$ select array['developer', 'marketing', 'designer', 'education', 'health', 'student'] $$;
create or replace function public.cvcms_free_cv_templates() returns text[]
language sql immutable as $$ select array['ats', 'modern', 'sidebar'] $$;

-- What in this content needs Pro. Empty = fine on the free plan.
-- v11: video files (portfolio) are Pro only; same extensions as mediaKind() / VIDEO_EXT in src/lib/plans.js.
create or replace function public.cvcms_is_video(p text) returns boolean
language sql immutable as $$ select coalesce(p, '') ~* '\.(mp4|webm|ogg|ogv|mov|m4v)([?#].*)?$' $$;

-- v16: what each package allows (plan_catalog.features, edited in the admin panel, tab Harga). A key the package
-- doesn't set falls back to the trial's, the most limited. Lists: null = every template. Numbers: portfolio null = no limit.
-- Same keys and trial values as TRIAL_FEATURES in src/lib/plans.js (a unit test checks).
create or replace function public.cvcms_trial_features() returns jsonb
language sql immutable as $$
  select jsonb_build_object('templates', to_jsonb(public.cvcms_free_templates()), 'cv_templates', to_jsonb(public.cvcms_free_cv_templates()),
    'portfolio', 6, 'video', false, 'cv_upload', false, 'domain', false, 'bilingual', false, 'notify', false, 'hide_badge', false,
    'storage_mb', 50, 'ai_quota', 1, 'ai_per', 'month', 'revisions', 5, 'stats_days', 7, 'csv_import', false, 'letters', false) -- v34: AI 1 a month (was 5); v42: no cover letters
$$;
create or replace function public.cvcms_allowed(p_list jsonb, p_id text) returns boolean
language sql immutable as $$ select jsonb_typeof(p_list) is distinct from 'array' or p_list ? p_id $$;
create or replace function public.cvcms_feature_on(f jsonb, p_key text) returns boolean
language sql immutable as $$ select coalesce((f ->> p_key)::boolean, false) $$;

-- plpgsql: plan_catalog is created further down.
create or replace function public.cvcms_package_features(p_package text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  return public.cvcms_trial_features() || coalesce((select c.features from public.plan_catalog c where c.id = p_package), '{}'::jsonb);
end $$;

-- The package an account's Agency/Institution plan runs on (null = none running).
create or replace function public.cvcms_account_package(p_user uuid) returns text
language plpgsql stable security definer set search_path = public as $$
begin
  return (select coalesce(a.package, case when coalesce(a.kind = 'institution', a.max_sites > 10) then 'institution' else 'agency' end)
            from public.agencies a where a.user_id = p_user and a.until > now());
end $$;

-- The package a site runs on now: 'trial' unless paid; an Agency/Institution site its owner's package; else its own.
create or replace function public.cvcms_site_package(p_site uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare r text;
begin
  select case when not public.cvcms_pro(s.plan, s.pro_until) then 'trial'
              when s.plan = 'business' then coalesce(public.cvcms_account_package(s.owner_id), 'agency')
              else coalesce(s.package, 'pro') end
    into r from public.sites s where s.id = p_site;
  return coalesce(r, 'trial');
end $$;
create or replace function public.cvcms_site_features(p_site uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  return public.cvcms_package_features(public.cvcms_site_package(p_site));
end $$;
-- For storage paths ("<site id>/..."): compares text, so another folder name never fails a uuid cast.
create or replace function public.cvcms_path_allows(p_site text, p_key text) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  return coalesce((select public.cvcms_feature_on(public.cvcms_site_features(s.id), p_key) from public.sites s where s.id::text = p_site), false);
end $$;

-- What in this content the package doesn't allow. Empty = fine.
create or replace function public.cvcms_violations(c jsonb, f jsonb) returns text[]
language sql immutable as $$
  select array_remove(array[
    case when c ? 'template' and not public.cvcms_allowed(f -> 'templates', c ->> 'template') then 'templat situs ini' end,
    case when c #>> '{settings,cvTemplate}' is not null and not public.cvcms_allowed(f -> 'cv_templates', c #>> '{settings,cvTemplate}') then 'templat CV ini' end,
    case when c #>> '{settings,cvSource}' = 'upload' and not public.cvcms_feature_on(f, 'cv_upload') then 'CV PDF unggahan' end,
    case when jsonb_typeof(f -> 'portfolio') = 'number' and jsonb_typeof(c -> 'portfolio') = 'array'
          and jsonb_array_length(c -> 'portfolio') > (f ->> 'portfolio')::int then 'lebih dari ' || (f ->> 'portfolio') || ' item portofolio' end,
    case when not public.cvcms_feature_on(f, 'video') and jsonb_typeof(c -> 'portfolio') = 'array'
          and exists (select 1 from jsonb_array_elements(c -> 'portfolio') e where public.cvcms_is_video(e ->> 'file')) then 'video di portofolio' end,
    case when (c #>> '{settings,bilingual}')::boolean is true and not public.cvcms_feature_on(f, 'bilingual') then 'dua bahasa' end
  ], null)
$$;
create or replace function public.cvcms_pro_violations(c jsonb) returns text[]
language sql immutable as $$ select public.cvcms_violations(c, public.cvcms_trial_features()) $$;

-- A published site shown with what its package allows (a lower package, or Pro ended): nothing is deleted.
create or replace function public.cvcms_limit_content(c jsonb, f jsonb) returns jsonb
language plpgsql immutable as $$
declare
  r jsonb := coalesce(c, '{}'::jsonb);
  n int := case when jsonb_typeof(f -> 'portfolio') = 'number' then (f ->> 'portfolio')::int end;
begin
  if r ? 'template' and not public.cvcms_allowed(f -> 'templates', r ->> 'template') then
    r := jsonb_set(r, '{template}', to_jsonb(coalesce(f -> 'templates' ->> 0, 'developer')));
  end if;
  r := jsonb_set(r, '{settings}', coalesce(r -> 'settings', '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object(
    'bilingual', case when not public.cvcms_feature_on(f, 'bilingual') then false end,
    'hideBranding', case when not public.cvcms_feature_on(f, 'hide_badge') then false end)));
  if not public.cvcms_allowed(f -> 'cv_templates', coalesce(r #>> '{settings,cvTemplate}', 'ats')) then
    r := jsonb_set(r, '{settings,cvTemplate}', to_jsonb(coalesce(f -> 'cv_templates' ->> 0, 'ats')));
  end if;
  if r #>> '{settings,cvSource}' = 'upload' and not public.cvcms_feature_on(f, 'cv_upload') then
    r := jsonb_set(r, '{settings,cvSource}', '"builtin"');
  end if;
  if jsonb_typeof(r -> 'portfolio') = 'array' then
    r := jsonb_set(r, '{portfolio}', coalesce((select jsonb_agg(e order by i) from (
      select e, i, row_number() over (order by i) k from jsonb_array_elements(r -> 'portfolio') with ordinality t (e, i)
       where public.cvcms_feature_on(f, 'video') or not public.cvcms_is_video(e ->> 'file')) x where n is null or k <= n), '[]'::jsonb));
  end if;
  return r;
end $$;
create or replace function public.cvcms_free_content(c jsonb) returns jsonb
language sql immutable as $$ select public.cvcms_limit_content(c, public.cvcms_trial_features()) $$;
revoke all on function public.cvcms_package_features(text), public.cvcms_account_package(uuid), public.cvcms_site_package(uuid),
  public.cvcms_site_features(uuid) from public, anon, authenticated;
grant execute on function public.cvcms_site_features(uuid) to service_role; -- api/ai.js, notify.js, domain.js
revoke all on function public.cvcms_path_allows(text, text) from public, anon;
grant execute on function public.cvcms_path_allows(text, text) to authenticated; -- storage upload policy

-- For the dashboard: the site's package, whether it was bought for good, the credit toward a higher package
-- (what that package costs now), and its features. Owner and editors only.
create or replace function public.site_plan(p_site uuid)
returns table (package text, lifetime boolean, credit int, features jsonb)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not public.cvcms_owns_site(p_site) then raise exception 'Situs tidak ditemukan.' using errcode = '42501'; end if;
  return query select q.package, q.lifetime, q.credit, public.cvcms_package_features(q.package) from public.cvcms_site_credit(p_site) q;
end $$;
revoke all on function public.site_plan(uuid) from public, anon;
grant execute on function public.site_plan(uuid) to authenticated;

-- Copy the draft to the public site. The draft may use only what the site's package allows.
create or replace function public.publish_site(p_site uuid) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  s public.sites;
  v text[];
  t timestamptz;
begin
  select * into s from public.sites where id = p_site and public.cvcms_owns_site(id) and status = 'active';
  if not found then
    raise exception 'Situs tidak ditemukan atau sedang dinonaktifkan.' using errcode = '42501';
  end if;
  v := public.cvcms_violations(s.draft, public.cvcms_site_features(s.id)); -- v16: what the site's package allows
  if cardinality(v) > 0 then
    raise exception 'Belum termasuk paket Anda: %. Ganti dulu, atau pilih paket yang lebih lengkap.', array_to_string(v, ', ')
      using errcode = 'P0001', hint = 'pro_required';
  end if;
  update public.sites set published = draft, published_at = now(), first_published_at = coalesce(first_published_at, now()) -- v37: activation metric
   where id = p_site returning published_at into t;
  return t;
end $$;

-- v12: the 14-day Pro trial is replaced by the 30-day trial above (trial_until).
drop function if exists public.start_trial(uuid);

-- v30: the package's features plus a template the site keeps showing until it publishes again.
create or replace function public.cvcms_keep_template(f jsonb, t text) returns jsonb
language sql immutable as $$
  select case when t is null or jsonb_typeof(f -> 'templates') is distinct from 'array' then f
              else jsonb_set(f, '{templates}', (f -> 'templates') || to_jsonb(t)) end
$$;

-- What visitors get: the published content of an active site, by slug or custom domain.
create or replace function public.get_public_site(p_key text)
returns table (id uuid, data jsonb)
language sql stable security definer set search_path = public as $$
  select s.id,
         public.cvcms_limit_content(s.published, public.cvcms_keep_template(public.cvcms_site_features(s.id), s.kept_template))
         || coalesce((select jsonb_build_object('_brand', jsonb_build_object('name', a.brand_name, 'url', a.brand_url))
                        from public.agencies a
                       where a.user_id = s.owner_id and a.until > now() and coalesce(a.brand_name, '') <> ''), '{}'::jsonb)
         -- v12: the active custom domain, for the canonical URL (null = <root>/<slug>)
         || jsonb_build_object('_domain', case when s.custom_domain is not null and s.domain_verified_at is not null
                                                 and public.cvcms_feature_on(public.cvcms_site_features(s.id), 'domain') then s.custom_domain end)
  from public.sites s
  where s.status = 'active' and s.published is not null and public.cvcms_live(s.plan, s.pro_until, s.trial_until)
    and (s.slug = lower(p_key)
      or (s.custom_domain = lower(p_key) and s.domain_verified_at is not null and public.cvcms_feature_on(public.cvcms_site_features(s.id), 'domain')))
  limit 1
$$;

revoke all on function public.cvcms_site_active(uuid), public.cvcms_owns_site(uuid), public.cvcms_owns_path(text),
  public.publish_site(uuid), public.get_public_site(text) from public;
grant execute on function public.cvcms_site_active(uuid), public.cvcms_owns_site(uuid), public.cvcms_owns_path(text)
  to anon, authenticated;
grant execute on function public.publish_site(uuid) to authenticated;
grant execute on function public.get_public_site(text) to anon, authenticated;

-- v12: every published site, for sitemap.xml (api/seo.js). Only what the public sites already show.
create or replace function public.sitemap_sites()
returns table (slug text, domain text, published_at timestamptz)
language sql stable security definer set search_path = public as $$
  select s.slug,
         case when s.custom_domain is not null and s.domain_verified_at is not null
               and public.cvcms_feature_on(public.cvcms_site_features(s.id), 'domain') then s.custom_domain end,
         s.published_at
    from public.sites s
   where s.status = 'active' and s.published is not null and public.cvcms_live(s.plan, s.pro_until, s.trial_until)
     and not public.cvcms_is_tester_user(s.owner_id) -- v21: test sites stay out of search engines
   order by s.published_at desc, s.slug
$$;
revoke all on function public.sitemap_sites() from public;
grant execute on function public.sitemap_sites() to anon, authenticated;

-- ---------- Revisions (snapshot of the previous published version, 30 per site) ----------

create table if not exists public.site_revisions (
  id bigint generated always as identity primary key,
  site_id uuid not null references public.sites (id) on delete cascade,
  data jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists site_revisions_site_idx on public.site_revisions (site_id, id desc);
alter table public.site_revisions enable row level security;
revoke all on public.site_revisions from anon, authenticated;
grant select on public.site_revisions to authenticated;

drop policy if exists "owner reads own revisions" on public.site_revisions;
create policy "owner reads own revisions" on public.site_revisions
  for select to authenticated using (public.cvcms_owns_site(site_id));

create or replace function public.cvcms_snapshot_site() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.published is not null and new.published is distinct from old.published then
    insert into public.site_revisions (site_id, data, created_at) values (old.id, old.published, coalesce(old.published_at, now()));
    delete from public.site_revisions
     where site_id = old.id
       and id not in (select r.id from public.site_revisions r where r.site_id = old.id order by r.id desc
                       limit (public.cvcms_site_features(old.id) ->> 'revisions')::int); -- v16: per package
  end if;
  return new;
end $$;
drop trigger if exists sites_snapshot on public.sites;
create trigger sites_snapshot before update on public.sites
  for each row execute function public.cvcms_snapshot_site();

-- ---------- Contact messages ----------

create table if not exists public.site_messages (
  id bigint generated always as identity primary key,
  site_id uuid not null references public.sites (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  email text not null check (char_length(email) between 3 and 200),
  message text not null check (char_length(message) between 1 and 5000),
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists site_messages_site_idx on public.site_messages (site_id, created_at desc);
alter table public.site_messages enable row level security;
revoke all on public.site_messages from anon, authenticated;
grant insert (site_id, name, email, message) on public.site_messages to anon, authenticated;
grant select, delete on public.site_messages to authenticated;
grant update (read) on public.site_messages to authenticated;

drop policy if exists "visitors send to active sites" on public.site_messages;
create policy "visitors send to active sites" on public.site_messages
  for insert to anon, authenticated with check (read = false and public.cvcms_site_active(site_id));

drop policy if exists "owner manages own messages" on public.site_messages;
create policy "owner manages own messages" on public.site_messages
  for all to authenticated using (public.cvcms_owns_site(site_id)) with check (public.cvcms_owns_site(site_id));

-- ---------- Rate limit for anonymous writes (contact form, abuse reports) ----------

-- Recent anonymous writes, kept one day. The IP is only stored hashed. Nobody but these functions reads it.
create table if not exists public.cvcms_hits (
  kind text not null,
  site_id uuid,
  ip_hash text not null,
  at timestamptz not null default now()
);
create index if not exists cvcms_hits_ip_idx on public.cvcms_hits (kind, ip_hash, at);
create index if not exists cvcms_hits_site_idx on public.cvcms_hits (kind, site_id, at);
alter table public.cvcms_hits enable row level security;
revoke all on public.cvcms_hits from anon, authenticated;

-- Trigger args: kind, max per IP per 10 minutes, max per site per hour.
-- shortcut: the IP comes from the proxy headers PostgREST passes on (cf-connecting-ip, else the first
-- x-forwarded-for entry, which a client can forge); the per-site cap still bounds a forged flood.
create or replace function public.cvcms_rate_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  h json := nullif(current_setting('request.headers', true), '')::json;
  v_ip text := md5(coalesce(h ->> 'cf-connecting-ip', trim(split_part(h ->> 'x-forwarded-for', ',', 1)), ''));
begin
  delete from public.cvcms_hits where at < now() - interval '1 day';
  if (select count(*) from public.cvcms_hits
       where kind = tg_argv[0] and ip_hash = v_ip and at > now() - interval '10 minutes') >= tg_argv[1]::int
     or (select count(*) from public.cvcms_hits
       where kind = tg_argv[0] and site_id = new.site_id and at > now() - interval '1 hour') >= tg_argv[2]::int then
    raise exception 'Terlalu banyak kiriman. Coba lagi nanti.' using errcode = 'P0001', hint = 'rate_limit';
  end if;
  insert into public.cvcms_hits (kind, site_id, ip_hash) values (tg_argv[0], new.site_id, v_ip);
  return new;
end $$;

drop trigger if exists site_messages_rate_limit on public.site_messages;
create trigger site_messages_rate_limit before insert on public.site_messages
  for each row execute function public.cvcms_rate_limit('message', '5', '20');

-- ---------- Abuse reports (anyone can report a public site; only the operator reads them) ----------

create table if not exists public.site_reports (
  id bigint generated always as identity primary key,
  site_id uuid not null references public.sites (id) on delete cascade,
  reason text not null check (reason in ('spam', 'phishing', 'illegal', 'impersonation', 'other')),
  details text not null default '' check (char_length(details) <= 2000),
  email text check (email is null or char_length(email) <= 200),
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists site_reports_open_idx on public.site_reports (resolved, created_at desc);
alter table public.site_reports enable row level security;
revoke all on public.site_reports from anon, authenticated;
grant insert (site_id, reason, details, email) on public.site_reports to anon, authenticated;

drop policy if exists "anyone reports active sites" on public.site_reports;
create policy "anyone reports active sites" on public.site_reports
  for insert to anon, authenticated with check (resolved = false and public.cvcms_site_active(site_id));

drop trigger if exists site_reports_rate_limit on public.site_reports;
create trigger site_reports_rate_limit before insert on public.site_reports
  for each row execute function public.cvcms_rate_limit('report', '3', '30');

-- ---------- Operator (super-admin) ----------
-- Make someone operator (they must sign in again afterwards):
--   update auth.users set raw_app_meta_data = raw_app_meta_data || '{"role":"operator"}' where email = '...';
-- app_metadata can't be changed by users themselves, unlike user_metadata.

-- v21: the token says operator AND the account still is one, so a removed operator loses access at once,
-- not when their token expires.
create or replace function public.cvcms_is_operator() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'operator' and public.cvcms_user_role(auth.uid()) = 'operator'
$$;

create or replace function public.cvcms_require_operator() returns void
language plpgsql stable as $$
begin
  if not public.cvcms_is_operator() then
    raise exception 'Khusus operator.' using errcode = '42501';
  end if;
end $$;

-- Every account, with its site if it has one. p_search matches email, slug or domain.
drop function if exists public.admin_sites(text); -- v4 added pro_until to the result
create or replace function public.admin_sites(p_search text default '')
returns table (user_id uuid, email text, signed_up_at timestamptz, last_sign_in_at timestamptz,
               site_id uuid, slug text, custom_domain text, plan text, pro_until timestamptz, status text,
               published_at timestamptz, open_reports bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.cvcms_require_operator();
  return query
    select u.id, u.email::text, u.created_at, u.last_sign_in_at, s.id, s.slug, s.custom_domain, s.plan, s.pro_until, s.status, s.published_at,
           (select count(*) from public.site_reports r where r.site_id = s.id and not r.resolved)
      from auth.users u left join public.sites s on s.owner_id = u.id
     where coalesce(p_search, '') = ''
        or u.email ilike '%' || p_search || '%' or s.slug ilike '%' || p_search || '%' or s.custom_domain ilike '%' || p_search || '%'
     order by u.created_at desc
     limit 200;
end $$;

create or replace function public.admin_set_site_status(p_site uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.cvcms_require_operator();
  update public.sites set status = p_status where id = p_site;
end $$;

create or replace function public.admin_reports()
returns table (id bigint, site_id uuid, slug text, status text, reason text, details text, email text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.cvcms_require_operator();
  return query
    select r.id, r.site_id, s.slug, s.status, r.reason, r.details, r.email, r.created_at
      from public.site_reports r join public.sites s on s.id = r.site_id
     where not r.resolved
     order by r.created_at desc
     limit 200;
end $$;

create or replace function public.admin_resolve_report(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.cvcms_require_operator();
  update public.site_reports set resolved = true where id = p_id;
end $$;

revoke all on function public.cvcms_rate_limit(), public.admin_sites(text), public.admin_set_site_status(uuid, text),
  public.admin_reports(), public.admin_resolve_report(bigint) from public;
grant execute on function public.admin_sites(text), public.admin_set_site_status(uuid, text),
  public.admin_reports(), public.admin_resolve_report(bigint) to authenticated;

-- ---------- Payments (Midtrans; rows written only by api/billing.js and api/midtrans.js) ----------

-- Kept after the account is deleted (tax records): site_id becomes null.
create table if not exists public.payments (
  order_id text primary key,
  site_id uuid references public.sites (id) on delete set null,
  period text not null,
  amount int not null check (amount > 0),
  status text not null default 'pending' check (status in ('pending', 'paid', 'expired', 'failed')),
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  raw jsonb
);
-- v7: Agency periods. Named constraint so re-runs can widen it.
alter table public.payments drop constraint if exists payments_period_check;
alter table public.payments add constraint payments_period_check check (period in ('month', 'year', 'agency-month', 'agency-year', 'institution-month', 'institution-year', 'once', 'agency-once', 'institution-once'));
-- v15: packages are paid once and never end ('once'); the month/year periods stay for older orders.
-- v13: the package (plan_catalog.id) and its site count at checkout, so later price/package edits don't change what was bought.
alter table public.payments add column if not exists plan text;
alter table public.payments add column if not exists sites int check (sites between 1 and 1000);
-- v14: manual payment (QRIS/bank transfer set by the operator): which method (snapshot), its fee, the proof, review note.
alter table public.payments add column if not exists method text not null default 'midtrans' check (method in ('midtrans', 'manual'));
alter table public.payments add column if not exists method_name text;
alter table public.payments add column if not exists method_id uuid; -- no FK: deleting a method keeps the order and its method_name
alter table public.payments add column if not exists fee int not null default 0 check (fee >= 0);
alter table public.payments add column if not exists proof_path text;
alter table public.payments add column if not exists proof_at timestamptz;
alter table public.payments add column if not exists note text;
-- v22: months the package runs, copied from plan_catalog.months at checkout; null = for good (period rules, as before).
alter table public.payments add column if not exists months int check (months between 1 and 120);
-- v32: or days, for a package that runs a set number of days (then months is null).
alter table public.payments add column if not exists days int check (days between 1 and 3650);
-- v33: the upgrade credit the order's price was lowered by (0 = full price), and held = paid but not applied:
-- an upgrade paid after the site's package already changed (its credit no longer exists), left to the operator.
alter table public.payments add column if not exists credit int not null default 0 check (credit >= 0);
alter table public.payments add column if not exists held boolean not null default false;
create index if not exists payments_site_idx on public.payments (site_id, created_at desc);
alter table public.payments enable row level security;
revoke all on public.payments from anon, authenticated;
grant select (order_id, site_id, period, plan, amount, status, created_at, paid_at, method, method_id, method_name, fee, proof_at, note, months, days, held) on public.payments to authenticated;

drop policy if exists "owner reads own payments" on public.payments;
create policy "owner reads own payments" on public.payments
  for select to authenticated using (exists (select 1 from public.sites s where s.id = site_id and s.owner_id = auth.uid()));

-- v33: an upgrade order (price lowered by the credit of the package the site had) is stale once another order
-- of the same site was paid after it was made: that credit is spent, so the order must not start the package.
create or replace function public.cvcms_stale_upgrade(p public.payments) returns boolean
language sql stable security definer set search_path = public as $$
  select p.credit > 0 and exists (select 1 from public.payments x where x.site_id = p.site_id and x.order_id <> p.order_id
                                      and x.status = 'paid' and not x.held and x.paid_at > p.created_at)
$$;
revoke all on function public.cvcms_stale_upgrade(public.payments) from public, anon, authenticated;

-- Called by api/midtrans.js (service key) after the notification signature checks out.
-- Idempotent: a paid order is applied once; Pro is extended from whichever is later, now or the current end.
create or replace function public.cvcms_apply_payment(p_order text, p_status text, p_amount int, p_raw jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  p public.payments;
  o uuid;
  u timestamptz;
  iv interval;
  pk text;
begin
  select * into p from public.payments where order_id = p_order for update;
  if not found then return 'unknown'; end if;
  if p.amount <> p_amount then return 'amount_mismatch'; end if;
  if p.status = 'paid' then return 'already_paid'; end if;
  update public.payments set status = p_status, raw = p_raw, paid_at = case when p_status = 'paid' then now() end
   where order_id = p_order;
  -- v33: the money is recorded, but a stale upgrade waits for the operator (refund, or extend by hand).
  if p_status = 'paid' and public.cvcms_stale_upgrade(p) then
    update public.payments set held = true,
           note = 'Perlu ditinjau admin: paket situs sudah berubah sebelum pesanan selisih harga ini dibayar.'
     where order_id = p_order;
    return 'held';
  end if;
  -- v15: 'once' = lifetime. Agency/Institution: until 9999-12-31 (the column needs a date); Pro: pro_until null.
  -- v22: an order with months (a package that runs for a set time) adds those months instead.
  iv := case when p.days is not null then make_interval(days => p.days) -- v32
             when p.months is not null then make_interval(months => p.months)
             when p.period like '%once' then null when p.period like '%year' then interval '1 year' else interval '1 month' end;
  if p_status = 'paid' and (p.period like 'agency-%' or p.period like 'institution-%') then
    -- Agency/Institution: extend the account's period (and site allowance), then lift every site it owns.
    select owner_id into o from public.sites where id = p.site_id;
    insert into public.agencies (user_id, until, max_sites, kind, package)
    values (o, coalesce(now() + iv, '9999-12-31'), coalesce(p.sites, case when p.period like 'institution-%' then 300 else 10 end), split_part(p.period, '-', 1), p.plan)
    on conflict (user_id) do update set until = coalesce(greatest(public.agencies.until, now()) + iv, '9999-12-31'),
                                        max_sites = greatest(public.agencies.max_sites, excluded.max_sites),
                                        kind = case when public.agencies.kind = 'institution' then 'institution' else excluded.kind end,
                                        package = coalesce(excluded.package, public.agencies.package)
    returning until into u;
    -- v17: a Pro bought for good also moves up (its owner paid the difference); open-ended business sites stay as they are.
    update public.sites set plan = 'business', pro_until = greatest(coalesce(pro_until, u), u)
     where owner_id = o and not (plan = 'business' and pro_until is null);
  elsif p_status = 'paid' then
    pk := public.cvcms_site_package(p.site_id); -- before the change below
    update public.sites set package = coalesce(p.plan, package) where id = p.site_id; -- v16; v17: also on an upgrade from a lifetime Pro
    update public.sites
       set plan = case when plan = 'free' then 'pro' else plan end,
           -- v24: a renewal adds to the current end; another package starts now (its unused part was the credit)
           pro_until = case when coalesce(p.plan, pk) = pk then greatest(coalesce(pro_until, now()), now()) else now() end + iv -- null (lifetime) when iv is null
     where id = p.site_id
       and not (plan <> 'free' and pro_until is null); -- an open-ended plan from the operator stays open-ended
  end if;
  return p_status;
end $$;
revoke all on function public.cvcms_apply_payment(text, text, int, jsonb) from public, anon, authenticated;
grant execute on function public.cvcms_apply_payment(text, text, int, jsonb) to service_role;

-- ---------- Visit counter (one row per site per day, no personal data) ----------

create table if not exists public.site_visits (
  site_id uuid not null references public.sites (id) on delete cascade,
  day date not null default current_date,
  count int not null default 0,
  primary key (site_id, day)
);
alter table public.site_visits enable row level security;
revoke all on public.site_visits from anon, authenticated;
grant select on public.site_visits to authenticated;

-- Free plan: last 7 days. Pro: a year.
create or replace function public.cvcms_stats_days(p_site uuid) returns int
language sql stable security definer set search_path = public as $$
  select (public.cvcms_site_features(id) ->> 'stats_days')::int from public.sites where id = p_site -- v16: per package
$$;
revoke all on function public.cvcms_stats_days(uuid) from public;
grant execute on function public.cvcms_stats_days(uuid) to authenticated;

drop policy if exists "owner reads own visits" on public.site_visits;
create policy "owner reads own visits" on public.site_visits
  for select to authenticated using (public.cvcms_owns_site(site_id) and day > current_date - public.cvcms_stats_days(site_id));

create or replace function public.track_visit(p_site uuid) returns void
language sql security definer set search_path = public as $$
  insert into public.site_visits (site_id, day, count)
  select p_site, current_date, 1 where public.cvcms_site_active(p_site)
  on conflict (site_id, day) do update set count = public.site_visits.count + 1;
$$;
revoke all on function public.track_visit(uuid) from public;
grant execute on function public.track_visit(uuid) to anon, authenticated;

-- ---------- Events: CV downloads, contact clicks, visit sources (one row per site/day/kind/source) ----------

create table if not exists public.site_events (
  site_id uuid not null references public.sites (id) on delete cascade,
  day date not null default current_date,
  kind text not null check (kind in ('cv', 'contact', 'source')),
  source text not null default '' check (char_length(source) <= 60),
  count int not null default 0,
  primary key (site_id, day, kind, source)
);
alter table public.site_events enable row level security;
revoke all on public.site_events from anon, authenticated;
grant select on public.site_events to authenticated;

-- Same window as visits; where visitors come from is a Pro feature.
drop policy if exists "owner reads own events" on public.site_events;
create policy "owner reads own events" on public.site_events
  for select to authenticated using (
    public.cvcms_owns_site(site_id) and day > current_date - public.cvcms_stats_days(site_id)
    and (kind <> 'source' or public.cvcms_stats_days(site_id) > 7)
  );

-- shortcut: like track_visit, anyone can bump these counters (no personal data); add a per-IP cap if inflated counts become a problem.
create or replace function public.track_event(p_site uuid, p_kind text, p_source text default '') returns void
language sql security definer set search_path = public as $$
  insert into public.site_events (site_id, day, kind, source, count)
  select p_site, current_date, p_kind, left(lower(coalesce(p_source, '')), 60), 1
   where public.cvcms_site_active(p_site) and p_kind in ('cv', 'contact', 'source')
  on conflict (site_id, day, kind, source) do update set count = public.site_events.count + 1;
$$;
revoke all on function public.track_event(uuid, text, text) from public;
grant execute on function public.track_event(uuid, text, text) to anon, authenticated;

-- ---------- AI assistant quota (api/ai.js, service key only) ----------

create table if not exists public.ai_usage (
  site_id uuid not null references public.sites (id) on delete cascade,
  day date not null default current_date,
  count int not null default 0,
  primary key (site_id, day)
);
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;

-- Takes one AI request from today's allowance (p_month: this calendar month's); false once the limit is reached.
drop function if exists public.cvcms_ai_take(uuid, int); -- v12 added p_month
-- v21: the trial's quota is also counted per account (ai_owner_usage outlives the site), so deleting and
-- re-creating a site doesn't hand out a fresh quota. Days are Jakarta days (users' midnight, not UTC's).
create table if not exists public.ai_owner_usage (
  owner_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  count int not null default 0,
  primary key (owner_id, day)
);
alter table public.ai_owner_usage enable row level security;
revoke all on public.ai_owner_usage from anon, authenticated;
create or replace function public.cvcms_today() returns date
language sql stable as $$ select (now() at time zone 'Asia/Jakarta')::date $$;

create or replace function public.cvcms_ai_take(p_site uuid, p_limit int, p_month boolean default false) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  n int;
  o uuid := (select owner_id from public.sites where id = p_site);
  trial boolean := public.cvcms_site_package(p_site) = 'trial';
  d0 date := case when p_month then date_trunc('month', public.cvcms_today())::date else public.cvcms_today() end;
begin
  perform pg_advisory_xact_lock(hashtext('ai:' || case when trial then o::text else p_site::text end)); -- two requests at once can't both take the last one
  select coalesce(sum(count), 0) into n from public.ai_usage where site_id = p_site and day >= d0;
  if trial then
    n := greatest(n, (select coalesce(sum(count), 0) from public.ai_owner_usage where owner_id = o and day >= d0));
  end if;
  if n >= p_limit then return false; end if;
  insert into public.ai_usage (site_id, day, count) values (p_site, public.cvcms_today(), 1)
  on conflict (site_id, day) do update set count = public.ai_usage.count + 1;
  if trial then
    insert into public.ai_owner_usage (owner_id, day, count) values (o, public.cvcms_today(), 1)
    on conflict (owner_id, day) do update set count = public.ai_owner_usage.count + 1;
  end if;
  return true;
end $$;
-- v21: the server gives the request back when the AI failed (busy, declined, incomplete answer).
create or replace function public.cvcms_ai_refund(p_site uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.ai_usage set count = greatest(count - 1, 0) where site_id = p_site and day = public.cvcms_today();
  update public.ai_owner_usage set count = greatest(count - 1, 0)
   where owner_id = (select owner_id from public.sites where id = p_site) and day = public.cvcms_today();
end $$;
revoke all on function public.cvcms_ai_take(uuid, int, boolean), public.cvcms_ai_refund(uuid) from public, anon, authenticated;
grant execute on function public.cvcms_ai_take(uuid, int, boolean), public.cvcms_ai_refund(uuid) to service_role;

-- ---------- v6: showcase gallery (owner opts in, operator approves) ----------

alter table public.sites add column if not exists showcase boolean not null default false;
alter table public.sites add column if not exists showcase_ok boolean not null default false;
grant update (showcase) on public.sites to authenticated;

-- Landing page gallery: published, active, opted in and approved. Only public facts (what the site shows anyway).
create or replace function public.list_showcase()
returns table (slug text, domain text, name text, role text, photo text, template text)
language sql stable security definer set search_path = public as $$
  select s.slug,
         case when s.domain_verified_at is not null and public.cvcms_feature_on(public.cvcms_site_features(s.id), 'domain') then s.custom_domain end,
         s.published #>> '{profile,name}', s.published #>> '{profile,role}', s.published #>> '{profile,photo}', s.published ->> 'template'
    from public.sites s
   where s.showcase and s.showcase_ok and s.status = 'active' and s.published is not null
     and public.cvcms_live(s.plan, s.pro_until, s.trial_until)
     and not public.cvcms_is_tester_user(s.owner_id) -- v21: and out of the gallery
   order by s.published_at desc
   limit 24
$$;
revoke all on function public.list_showcase() from public;
grant execute on function public.list_showcase() to anon, authenticated;

create or replace function public.admin_showcase()
returns table (site_id uuid, slug text, name text, approved boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.cvcms_require_operator();
  return query
    select s.id, s.slug, s.published #>> '{profile,name}', s.showcase_ok
      from public.sites s where s.showcase and s.published is not null
     order by s.showcase_ok, s.published_at desc limit 200;
end $$;

create or replace function public.admin_set_showcase(p_site uuid, p_ok boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.cvcms_require_operator();
  update public.sites set showcase_ok = p_ok where id = p_site;
end $$;
revoke all on function public.admin_showcase(), public.admin_set_showcase(uuid, boolean) from public;
grant execute on function public.admin_showcase(), public.admin_set_showcase(uuid, boolean) to authenticated;

-- ---------- v6-v17: referrals, removed in v18 ----------
-- Databases that had them keep the columns (sites.referred_by, referral_rewarded_at, referral_balance,
-- payments.balance_used), unused, so no data is lost.
drop function if exists public.set_referrer(uuid, text);
drop function if exists public.my_referrals(uuid);
drop function if exists public.cvcms_reward_referrer(uuid);
drop function if exists public.admin_set_referral_reward(int);
drop table if exists public.saas_settings;

-- ---------- v7: Agency sites and client editors ----------

-- A site created while the owner's Agency plan runs is Pro until the agency period ends.
create or replace function public.cvcms_agency_site() returns trigger
language plpgsql security definer set search_path = public as $$
declare u timestamptz;
begin
  select until into u from public.agencies where user_id = new.owner_id and until > now();
  if u is not null then new.plan := 'business'; new.pro_until := u; end if;
  return new;
end $$;
drop trigger if exists sites_agency_site on public.sites;
create trigger sites_agency_site before insert on public.sites
  for each row execute function public.cvcms_agency_site();

-- One-time invite links (7 days) from an agency owner to a client, who then edits that site only.
create table if not exists public.site_invites (
  token text primary key default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  site_id uuid not null references public.sites (id) on delete cascade,
  created_at timestamptz not null default now(),
  used_at timestamptz,
  used_by uuid references auth.users (id) on delete set null
);
alter table public.site_invites add column if not exists expires_at timestamptz not null default now() + interval '7 days'; -- v9
alter table public.site_invites enable row level security;
revoke all on public.site_invites from anon, authenticated;

create or replace function public.create_invite(p_site uuid) returns text
language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if not exists (select 1 from public.sites where id = p_site and owner_id = auth.uid() and status = 'active') then
    raise exception 'Situs tidak ditemukan.' using errcode = '42501';
  end if;
  if public.cvcms_site_limit(auth.uid()) <= 1 then
    raise exception 'Undang klien khusus paket Agensi.' using errcode = 'P0001', hint = 'agency_required';
  end if;
  if (select count(*) from public.site_invites where site_id = p_site and used_at is null and expires_at > now()) >= 20 then
    raise exception 'Terlalu banyak undangan aktif.' using errcode = 'P0001';
  end if;
  insert into public.site_invites (site_id) values (p_site) returning token into t;
  return t;
end $$;

create or replace function public.accept_invite(p_token text) returns uuid
language plpgsql security definer set search_path = public as $$
declare i public.site_invites;
begin
  select * into i from public.site_invites where token = p_token and used_at is null and expires_at > now() for update;
  if not found then
    raise exception 'Undangan tidak berlaku atau sudah dipakai.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.sites where id = i.site_id and owner_id = auth.uid()) then return i.site_id; end if;
  insert into public.site_editors (site_id, user_id) values (i.site_id, auth.uid()) on conflict do nothing;
  update public.site_invites set used_at = now(), used_by = auth.uid() where token = p_token;
  return i.site_id;
end $$;

create or replace function public.list_editors(p_site uuid) returns table (user_id uuid, email text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select e.user_id, u.email::text, e.created_at
    from public.site_editors e join auth.users u on u.id = e.user_id
   where e.site_id = p_site and exists (select 1 from public.sites s where s.id = p_site and s.owner_id = auth.uid())
   order by e.created_at
$$;

-- The owner removes an editor, or an editor leaves.
create or replace function public.remove_editor(p_site uuid, p_user uuid) returns void
language sql security definer set search_path = public as $$
  delete from public.site_editors
   where site_id = p_site and user_id = p_user
     and (p_user = auth.uid() or exists (select 1 from public.sites s where s.id = p_site and s.owner_id = auth.uid()))
$$;
revoke all on function public.create_invite(uuid), public.accept_invite(text), public.list_editors(uuid), public.remove_editor(uuid, uuid) from public;
grant execute on function public.create_invite(uuid), public.accept_invite(text), public.list_editors(uuid), public.remove_editor(uuid, uuid) to authenticated;

-- ---------- v9: Institution tools (bulk sites from CSV, overview, hand over to the student) ----------

-- Creates one site per row ({slug, draft}) for the caller, each with a 30-day invite link, within the
-- plan's site allowance. Rows that fail (taken/invalid address, limit reached) come back with an error.
create or replace function public.bulk_create_sites(p_rows jsonb)
returns table (slug text, site_id uuid, token text, error text)
language plpgsql security definer set search_path = public as $$
declare r jsonb; sid uuid; t text;
begin
  if auth.uid() is null then raise exception 'Masuk dulu.' using errcode = '42501'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 300 then
    raise exception 'Maksimal 300 baris sekali impor.' using errcode = 'P0001';
  end if;
  if not public.cvcms_feature_on(public.cvcms_package_features(public.cvcms_account_package(auth.uid())), 'csv_import') then
    raise exception 'Impor CSV tidak termasuk paket Anda.' using errcode = 'P0001'; -- v16: per package
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    slug := lower(r ->> 'slug'); site_id := null; token := null; error := null;
    if public.cvcms_site_count(auth.uid()) >= public.cvcms_site_limit(auth.uid()) then
      error := 'batas situs paket tercapai';
    else
      begin
        insert into public.sites (owner_id, slug, draft) values (auth.uid(), slug, coalesce(r -> 'draft', '{}'::jsonb))
        returning id into sid;
        insert into public.site_invites (site_id, expires_at) values (sid, now() + interval '30 days') returning site_invites.token into t;
        site_id := sid; token := t;
      exception
        when unique_violation then error := 'alamat sudah dipakai';
        when check_violation then error := 'alamat tidak valid';
      end;
    end if;
    return next;
  end loop;
end $$;

-- Owner's sites with what an institution tracks: published?, editors joined, open invites.
create or replace function public.my_sites_overview()
returns table (site_id uuid, slug text, name text, published_at timestamptz, editors bigint, open_invites bigint)
language sql stable security definer set search_path = public as $$
  select s.id, s.slug, s.draft #>> '{profile,name}', s.published_at,
         (select count(*) from public.site_editors e where e.site_id = s.id),
         (select count(*) from public.site_invites i where i.site_id = s.id and i.used_at is null and i.expires_at > now())
    from public.sites s where s.owner_id = auth.uid()
   order by s.created_at
$$;

-- Hands a site to one of its editors (e.g. a graduating student): they become the owner; Pro stays until
-- its current end, after which they can renew it themselves.
create or replace function public.transfer_site(p_site uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.sites where id = p_site and owner_id = auth.uid()) then
    raise exception 'Situs tidak ditemukan.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.site_editors where site_id = p_site and user_id = p_user) then
    raise exception 'Situs hanya bisa diserahkan ke editornya.' using errcode = 'P0001';
  end if;
  -- The domain is set up on the owner's side (Vercel); it must be disconnected first (menu Domain).
  if exists (select 1 from public.sites where id = p_site and custom_domain is not null) then
    raise exception 'Lepas domain sendiri situs ini dulu (menu Domain).' using errcode = 'P0001';
  end if;
  delete from public.site_editors where site_id = p_site;
  delete from public.site_invites where site_id = p_site and used_at is null;
  update public.sites set owner_id = p_user where id = p_site;
end $$;

-- Name of the agency that manages a site, for its editors' dashboard ("Dikelola oleh ...").
create or replace function public.site_brand(p_site uuid) returns text
language sql stable security definer set search_path = public as $$
  select nullif(a.brand_name, '') from public.sites s join public.agencies a on a.user_id = s.owner_id
   where s.id = p_site and public.cvcms_owns_site(p_site) and a.until > now()
$$;
revoke all on function public.bulk_create_sites(jsonb), public.my_sites_overview(), public.transfer_site(uuid, uuid), public.site_brand(uuid) from public;
grant execute on function public.bulk_create_sites(jsonb), public.my_sites_overview(), public.transfer_site(uuid, uuid), public.site_brand(uuid) to authenticated;

-- ---------- Storage (public bucket, writes limited to the owner's "<site id>/" folder) ----------

insert into storage.buckets (id, name, public) values ('media', 'media', true) on conflict (id) do nothing;

-- Storage quota per site (same as STORAGE_MB in src/lib/plans.js): free 50 MB, Pro 2 GB, Agency/Institution 5 GB.
create or replace function public.cvcms_storage_quota(p_site text) returns bigint
language sql stable security definer set search_path = public as $$
  select (public.cvcms_site_features(s.id) ->> 'storage_mb')::bigint * 1048576 -- v16: per package
    from public.sites s where s.id::text = p_site
$$;
create or replace function public.cvcms_storage_used(p_site text) returns bigint
language sql stable security definer set search_path = public, storage as $$
  select coalesce(sum((metadata ->> 'size')::bigint), 0)::bigint from storage.objects
   where bucket_id = 'media' and name like p_site || '/%'
$$;
-- For the dashboard: { used, quota } in bytes, for a site the caller works on.
create or replace function public.storage_usage(p_site uuid) returns table (used bigint, quota bigint)
language sql stable security definer set search_path = public as $$
  select public.cvcms_storage_used(p_site::text), public.cvcms_storage_quota(p_site::text) where public.cvcms_owns_site(p_site)
$$;
revoke all on function public.cvcms_storage_quota(text), public.cvcms_storage_used(text), public.storage_usage(uuid) from public;
grant execute on function public.cvcms_storage_quota(text), public.cvcms_storage_used(text), public.storage_usage(uuid) to authenticated;
create or replace function public.cvcms_site_is_pro(p_site text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select public.cvcms_pro(s.plan, s.pro_until) from public.sites s where s.id::text = p_site), false)
$$;
revoke all on function public.cvcms_site_is_pro(text) from public;
grant execute on function public.cvcms_site_is_pro(text) to authenticated;

drop policy if exists "saas owner uploads" on storage.objects;
-- v10: an upload is refused once the site's files reach its plan quota (the last file may overshoot by at most
-- the bucket's per-file limit, since its own size isn't known yet when the policy runs).
create policy "saas owner uploads" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'media' and public.cvcms_owns_path(name)
    and public.cvcms_storage_used(split_part(name, '/', 1)) < public.cvcms_storage_quota(split_part(name, '/', 1))
    and (not public.cvcms_is_video(name) or public.cvcms_path_allows(split_part(name, '/', 1), 'video')));

drop policy if exists "saas owner lists" on storage.objects;
create policy "saas owner lists" on storage.objects
  for select to authenticated using (bucket_id = 'media' and public.cvcms_owns_path(name));

drop policy if exists "saas owner updates" on storage.objects;
create policy "saas owner updates" on storage.objects
  for update to authenticated using (bucket_id = 'media' and public.cvcms_owns_path(name))
  with check (bucket_id = 'media' and public.cvcms_owns_path(name));

drop policy if exists "saas owner deletes" on storage.objects;
create policy "saas owner deletes" on storage.objects
  for delete to authenticated using (bucket_id = 'media' and public.cvcms_owns_path(name));

-- ---------- Version (the app checks this; bump with SAAS_SCHEMA_VERSION in src/lib/content.js) ----------

-- ---------- v10: beta readiness (notification opt-out, expiry reminders, operator metrics) ----------

alter table public.sites add column if not exists notify_email boolean not null default true;
grant update (notify_email) on public.sites to authenticated;

-- Reminder emails already sent (one per subject, plan end date and kind), so the daily cron never repeats one.
create table if not exists public.reminders_sent (
  key text primary key,
  sent_at timestamptz not null default now()
);
alter table public.reminders_sent enable row level security;
revoke all on public.reminders_sent from anon, authenticated;

-- What the daily cron (api/cron.js) should send now: Pro sites and Agency/Institution accounts ending within
-- 7 days ("7d") or 1 day ("1d"). Sites on an agency are covered by the agency's own reminder.
create or replace function public.cvcms_due_reminders()
returns table (key text, email text, kind text, ends_at timestamptz, subject text, trial boolean)
language sql stable security definer set search_path = public as $$
  with due as (
    select 'site:' || s.id || ':' || k.kind || ':' || s.pro_until::date as key, u.email::text, k.kind, s.pro_until as ends_at,
           s.slug as subject, (s.trial_used_at is not null and s.pro_until - s.trial_used_at <= make_interval(days => public.cvcms_trial_days())) as trial
      from public.sites s join auth.users u on u.id = s.owner_id
     cross join (values ('7d', interval '7 days', interval '1 day'), ('1d', interval '1 day', interval '0 days')) k(kind, hi, lo)
     where s.plan = 'pro' and s.status = 'active' and s.pro_until > now() + k.lo and s.pro_until <= now() + k.hi
    union all
    select 'agency:' || a.user_id || ':' || k.kind || ':' || a.until::date, u.email::text, k.kind, a.until,
           case when coalesce(a.kind = 'institution', a.max_sites > 10) then 'Institusi' else 'Agensi' end, false
      from public.agencies a join auth.users u on u.id = a.user_id
     cross join (values ('7d', interval '7 days', interval '1 day'), ('1d', interval '1 day', interval '0 days')) k(kind, hi, lo)
     where a.until > now() + k.lo and a.until <= now() + k.hi
    union all
    -- v12: the 30-day trial ending (sites not on Pro); after it the site is no longer public.
    select 'trial:' || s.id || ':' || k.kind || ':' || s.trial_until::date, u.email::text, k.kind, s.trial_until, s.slug, true
      from public.sites s join auth.users u on u.id = s.owner_id
     cross join (values ('7d', interval '7 days', interval '1 day'), ('1d', interval '1 day', interval '0 days')) k(kind, hi, lo)
     where s.status = 'active' and not public.cvcms_pro(s.plan, s.pro_until)
       and s.trial_until > now() + k.lo and s.trial_until <= now() + k.hi
  )
  select * from due where not exists (select 1 from public.reminders_sent r where r.key = due.key)
$$;
revoke all on function public.cvcms_due_reminders() from public, anon, authenticated;
grant execute on function public.cvcms_due_reminders() to service_role;

-- Operator dashboard numbers (roadmap section 5).
drop function if exists public.admin_metrics(); -- v37/v38 added columns; a function's result columns can't change in place
create function public.admin_metrics()
returns table (users bigint, signups_7d bigint, sites bigint, published bigint, active_7d bigint, pro bigint, agencies bigint,
               revenue_30d bigint, cv_clicks_30d bigint, visits_30d bigint, ai_requests_30d bigint,
               new_sites_30d bigint, activated_30d bigint, trial_ended_90d bigint, converted_90d bigint, churned_30d bigint, paid_orders_30d bigint,
               live_sites bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.cvcms_require_operator();
  -- v21: tester accounts and their sites are left out of every business figure.
  return query with
    u as (select * from auth.users au where public.cvcms_user_role(au.id) not in ('tester', 'operator')),
    s as (select * from public.sites st where not public.cvcms_is_tester_user(st.owner_id))
  select
    (select count(*) from u),
    (select count(*) from u where u.created_at > now() - interval '7 days'),
    (select count(*) from s),
    (select count(*) from s x where x.published is not null),
    (select count(*) from s x where x.updated_at > now() - interval '7 days'),
    (select count(*) from s x where public.cvcms_pro(x.plan, x.pro_until) and x.plan <> 'free'),
    (select count(*) from public.agencies a where a.until > now() and not public.cvcms_is_tester_user(a.user_id)),
    (select coalesce(sum(p.amount), 0)::bigint from public.payments p where p.status = 'paid' and p.paid_at > now() - interval '30 days'
        and (p.site_id is null or p.site_id in (select s.id from s))),
    (select coalesce(sum(e.count), 0)::bigint from public.site_events e where e.kind = 'cv' and e.day > current_date - 30 and e.site_id in (select s.id from s)),
    (select coalesce(sum(v.count), 0)::bigint from public.site_visits v where v.day > current_date - 30 and v.site_id in (select s.id from s)),
    (select coalesce(sum(q.count), 0)::bigint from public.ai_usage q where q.day > current_date - 30 and q.site_id in (select s.id from s)),
    -- v37, roadmap section 5. Activation: self-made sites published within 24 hours of being created.
    -- v38: only sites that have had their full 24 hours, and not the ones an Agency/Institution made for clients/students.
    (select count(*) from s x where x.created_at > now() - interval '30 days' and x.created_at <= now() - interval '24 hours'
        and not exists (select 1 from public.agencies a where a.user_id = x.owner_id)),
    (select count(*) from s x where x.created_at > now() - interval '30 days' and x.created_at <= now() - interval '24 hours'
        and not exists (select 1 from public.agencies a where a.user_id = x.owner_id)
        and x.first_published_at <= x.created_at + interval '24 hours'),
    -- Conversion: sites whose trial ended 7–90 days ago, and of those the ones that paid for themselves. v38: the
    -- 7 days let people who pay once their site goes offline count; Agency/Institution accounts pay per account.
    (select count(*) from s x where x.trial_until > now() - interval '90 days' and x.trial_until <= now() - interval '7 days'
        and not exists (select 1 from public.agencies a where a.user_id = x.owner_id)),
    (select count(*) from s x where x.trial_until > now() - interval '90 days' and x.trial_until <= now() - interval '7 days'
        and not exists (select 1 from public.agencies a where a.user_id = x.owner_id)
        and exists (select 1 from public.payments p where p.site_id = x.id and p.status = 'paid')),
    -- Churn: a paid package that ran out in the last 30 days (a renewal moves pro_until forward, so these were not renewed).
    (select count(*) from s x where x.plan <> 'free' and x.pro_until > now() - interval '30 days' and x.pro_until <= now()),
    (select count(*) from public.payments p where p.status = 'paid' and p.paid_at > now() - interval '30 days'
        and (p.site_id is null or p.site_id in (select s.id from s))),
    -- v38: sites visitors can open now (per-site averages divide by these, not by every site ever published).
    (select count(*) from s x where x.published is not null and x.status = 'active' and public.cvcms_live(x.plan, x.pro_until, x.trial_until));
end $$;
revoke all on function public.admin_metrics() from public;
grant execute on function public.admin_metrics() to authenticated;

-- ---------- v12: operator console — plan catalog, users, payments, revenue ----------

-- Package names, descriptions and prices, edited by the operator. api/billing.js charges these; the seeds
-- match DEFAULT_PLANS / PRICES in src/lib/plans.js (the fallback when this table can't be read).
create table if not exists public.plan_catalog (
  id text primary key check (id ~ '^[a-z][a-z0-9-]{1,29}$'),
  name text not null check (length(name) between 1 and 40),
  description text not null default '' check (length(description) <= 300),
  price_month int check (price_month is null or price_month >= 1000),
  price_year int not null check (price_year >= 1000),
  updated_at timestamptz not null default now()
);
-- v13: the operator adds packages of an existing kind (same features) and hides old ones (kept for history).
alter table public.plan_catalog drop constraint if exists plan_catalog_id_check;
alter table public.plan_catalog add constraint plan_catalog_id_check check (id ~ '^[a-z][a-z0-9-]{1,29}$');
alter table public.plan_catalog add column if not exists kind text not null default 'pro' check (kind in ('pro', 'agency', 'institution'));
alter table public.plan_catalog add column if not exists max_sites int check (max_sites between 2 and 1000);
alter table public.plan_catalog add column if not exists active boolean not null default true;
alter table public.plan_catalog add column if not exists sort int not null default 0;
-- v15: one price, paid once, the package never ends. price_month / price_year are kept only for older rows.
alter table public.plan_catalog add column if not exists price int check (price >= 1000);
alter table public.plan_catalog alter column price_year drop not null;
insert into public.plan_catalog (id, kind, name, description, price, max_sites, sort) values
  ('pro', 'pro', 'Pro', 'Semua templat, domain sendiri, dua bahasa, dan statistik 1 tahun.', 249000, null, 1),
  ('agency', 'agency', 'Agensi', 'Hingga 10 situs Pro dalam satu akun, undang klien sebagai editor.', 1490000, 10, 2),
  ('institution', 'institution', 'Institusi', '300 situs siswa, impor daftar siswa dari CSV, dan merek institusi.', 2500000, 300, 3)
on conflict (id) do nothing;
-- Rows from before v13/v15.
update public.plan_catalog set kind = id, max_sites = case id when 'agency' then 10 else 300 end, sort = case id when 'agency' then 2 else 3 end
 where id in ('agency', 'institution') and max_sites is null;
update public.plan_catalog set sort = 1 where id = 'pro' and sort = 0;
update public.plan_catalog set price = price_year where price is null;
alter table public.plan_catalog alter column price set not null;
-- v22: how long a package runs once bought, in months; null = for good. Set per package in the admin panel (tab Harga).
alter table public.plan_catalog add column if not exists months int check (months between 1 and 120);
-- v32: a package can run a number of days instead (months is then null); the trial package's days = the trial length.
-- subtitle: a short line under the name on the price cards; featured: the one card the landing page highlights.
alter table public.plan_catalog add column if not exists days int check (days between 1 and 3650);
alter table public.plan_catalog add column if not exists subtitle text not null default '' check (length(subtitle) <= 60);
alter table public.plan_catalog add column if not exists featured boolean not null default false;
-- v16: features per package (see cvcms_trial_features), and the trial itself as a package (id 'trial', price 0,
-- never sold, never hidden): the operator sets what the 30-day trial includes.
alter table public.plan_catalog add column if not exists features jsonb not null default '{}'::jsonb check (jsonb_typeof(features) = 'object');
alter table public.plan_catalog drop constraint if exists plan_catalog_kind_check;
alter table public.plan_catalog add constraint plan_catalog_kind_check check (kind in ('trial', 'pro', 'agency', 'institution'));
alter table public.plan_catalog drop constraint if exists plan_catalog_price_check;
alter table public.plan_catalog add constraint plan_catalog_price_check check (case when kind = 'trial' then price = 0 else price >= 1000 end);
alter table public.plan_catalog drop constraint if exists plan_catalog_sites_check; -- re-added below with the trial
insert into public.plan_catalog (id, kind, name, description, price, max_sites, sort, features)
values ('trial', 'trial', 'Masa coba', 'Gratis 30 hari untuk mencoba.', 0, null, 0, public.cvcms_trial_features())
on conflict (id) do nothing;
-- Packages from before v16 get what Pro/Agency/Institution always had.
update public.plan_catalog
   set features = jsonb_build_object('templates', null, 'cv_templates', null, 'portfolio', null, 'video', true, 'cv_upload', true,
         'domain', true, 'bilingual', true, 'notify', true, 'hide_badge', true,
         'storage_mb', case when kind = 'pro' then 2048 else 5120 end, 'ai_quota', 30, 'ai_per', 'day', 'revisions', 30,
         'stats_days', 365, 'csv_import', kind <> 'pro')
 where features = '{}'::jsonb and kind <> 'trial';
alter table public.plan_catalog drop constraint if exists plan_catalog_sites_check;
alter table public.plan_catalog add constraint plan_catalog_sites_check check ((kind in ('pro', 'trial')) = (max_sites is null));
alter table public.plan_catalog enable row level security;
revoke all on public.plan_catalog from anon, authenticated;
grant select on public.plan_catalog to anon, authenticated;
drop policy if exists "anyone reads the plan catalog" on public.plan_catalog;
create policy "anyone reads the plan catalog" on public.plan_catalog for select using (true);

drop function if exists public.admin_set_plan(text, text, text, int, int); -- v13: admin_save_plan
drop function if exists public.admin_save_plan(text, text, text, text, int, int, int, boolean, int); -- v15: one price
drop function if exists public.admin_save_plan(text, text, text, text, int, int, boolean, int); -- v16: features
drop function if exists public.admin_save_plan(text, text, text, text, int, int, boolean, int, jsonb); -- v22: months
drop function if exists public.admin_save_plan(text, text, text, text, int, int, boolean, int, jsonb, int); -- v32: days, subtitle, featured
-- Add (new id) or edit a package and its features. The kind of an existing package never changes.
-- Hiding (p_active false) keeps the row: old payments and receipts still name it, buyers keep what they paid for.
-- The trial: name, description and features only (price 0, always on).
-- v22: p_months = how long it runs (0 = for good); left out (null) keeps what the package has, so older callers can't reset it.
-- v32: p_days = a run in days instead (0 = none); when either is given both are set, so a package runs in months or in days.
-- The trial takes days only (its length). p_subtitle / p_featured left out keep what the package has; featuring one un-features the rest.
create or replace function public.admin_save_plan(p_id text, p_kind text, p_name text, p_description text,
  p_price int, p_sites int, p_active boolean, p_sort int, p_features jsonb, p_months int default null,
  p_days int default null, p_subtitle text default null, p_featured boolean default null)
returns void language plpgsql security definer set search_path = public as $$
declare m int; d int; timed boolean := p_months is not null or p_days is not null;
begin
  perform public.cvcms_require_operator();
  if p_kind not in ('pro', 'agency', 'institution', 'trial') or (p_kind = 'trial') <> (p_id = 'trial') then
    raise exception 'Jenis paket tidak dikenal.' using errcode = 'P0001';
  end if;
  if p_kind in ('agency', 'institution') and p_sites is null then raise exception 'Jumlah situs wajib diisi untuk paket ini.' using errcode = 'P0001'; end if;
  if exists (select 1 from public.plan_catalog where id = p_id and kind <> p_kind) then
    raise exception 'Jenis paket yang sudah ada tidak bisa diubah. Buat paket baru.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_features) is distinct from 'object' then raise exception 'Fitur paket tidak valid.' using errcode = 'P0001'; end if;
  if p_months not between 0 and 120 then raise exception 'Masa aktif 1 sampai 120 bulan, atau kosong untuk selamanya.' using errcode = 'P0001'; end if;
  if p_days not between 0 and 3650 then raise exception 'Masa aktif 1 sampai 3650 hari.' using errcode = 'P0001'; end if;
  if length(btrim(coalesce(p_subtitle, ''))) > 60 then raise exception 'Subjudul maksimal 60 karakter.' using errcode = 'P0001'; end if;
  d := nullif(p_days, 0);
  m := case when d is null then nullif(p_months, 0) end;
  if p_kind = 'trial' then
    m := null;
    if timed and d is null then raise exception 'Lama trial diisi dalam hari.' using errcode = 'P0001'; end if;
  end if;
  insert into public.plan_catalog (id, kind, name, description, price, max_sites, active, sort, features, months, days, subtitle, featured, updated_at)
  values (p_id, p_kind, btrim(p_name), btrim(coalesce(p_description, '')), case when p_kind = 'trial' then 0 else p_price end,
          case when p_kind in ('pro', 'trial') then null else p_sites end, p_kind = 'trial' or coalesce(p_active, true),
          coalesce(p_sort, 0), p_features, m, case when p_kind = 'trial' then coalesce(d, 15) else d end,
          btrim(coalesce(p_subtitle, '')), coalesce(p_featured, false), now())
  on conflict (id) do update set name = excluded.name, description = excluded.description, price = excluded.price,
    max_sites = excluded.max_sites, active = excluded.active, sort = excluded.sort, features = excluded.features,
    months = case when timed then excluded.months else public.plan_catalog.months end,
    days = case when timed then excluded.days else public.plan_catalog.days end,
    subtitle = case when p_subtitle is null then public.plan_catalog.subtitle else excluded.subtitle end,
    featured = coalesce(p_featured, public.plan_catalog.featured), updated_at = now();
  if p_featured then update public.plan_catalog set featured = false where id <> p_id and featured; end if;
end $$;

-- v16: upgrade = pay the difference. A package bought for good counts as credit at what it costs now.
-- v24: a package that runs for a set time counts for its unused part (days left / its run), at what it costs now.
create or replace function public.cvcms_site_credit(p_site uuid)
returns table (package text, lifetime boolean, credit int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare pk text := public.cvcms_site_package(p_site); life boolean; s public.sites; c public.plan_catalog; cr int := 0;
begin
  select * into s from public.sites x where x.id = p_site;
  select * into c from public.plan_catalog x where x.id = pk;
  life := coalesce((s.plan = 'pro' and s.pro_until is null)
      or (s.plan = 'business' and exists (select 1 from public.agencies a where a.user_id = s.owner_id and a.until >= '9999-01-01')), false)
      and pk <> 'trial';
  if life then
    cr := coalesce(c.price, 0);
  elsif pk <> 'trial' and s.plan = 'pro' and s.pro_until > now() and coalesce(c.months, c.days) is not null then
    cr := floor(c.price * extract(epoch from s.pro_until - now())
                / extract(epoch from now() + make_interval(months => coalesce(c.months, 0), days => coalesce(c.days, 0)) - now()))::int;
  end if;
  return query select pk, life, cr;
end $$;

-- What a site pays now for a package: its price minus the credit. Refuses a package that isn't higher.
drop function if exists public.cvcms_quote(uuid, text); -- v18: without the referral balance column of v17; v22: + months; v32: + days
create or replace function public.cvcms_quote(p_site uuid, p_plan text)
returns table (price int, kind text, sites int, name text, credit int, months int, days int)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare c public.plan_catalog; cr int; pk text; life boolean;
begin
  select * into c from public.plan_catalog x where x.id = p_plan and x.active and x.kind <> 'trial';
  if not found then raise exception 'Paket ini tidak tersedia. Muat ulang halaman lalu pilih lagi.' using errcode = 'P0001'; end if;
  select q.credit, q.package, q.lifetime into cr, pk, life from public.cvcms_site_credit(p_site) q;
  -- v24: renewing the same timed package pays in full (its months are added to the current end, not credited).
  if pk = p_plan and not life then cr := 0; end if;
  if (cr > 0 and c.price <= cr) or (pk = p_plan and life) then
    raise exception 'Paket Anda sudah setara atau lebih tinggi dari paket ini.' using errcode = 'P0001';
  end if;
  return query select greatest(c.price - coalesce(cr, 0), 1000), c.kind, c.max_sites, c.name, coalesce(cr, 0), c.months, c.days;
end $$;
revoke all on function public.cvcms_site_credit(uuid), public.cvcms_quote(uuid, text) from public, anon, authenticated;
grant execute on function public.cvcms_quote(uuid, text) to service_role;

-- Every account with its sites, Pro sites, total paid and Agency/Institution end.
drop function if exists public.admin_users(text); -- v21: + role
create or replace function public.admin_users(p_search text default '')
returns table (user_id uuid, email text, signed_up_at timestamptz, last_sign_in_at timestamptz,
               sites bigint, paid_sites bigint, paid_total bigint, agency_until timestamptz, role text, package text)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform public.cvcms_require_operator();
  return query
    select u.id, u.email::text, u.created_at, u.last_sign_in_at,
           (select count(*) from public.sites s where s.owner_id = u.id),
           (select count(*) from public.sites s where s.owner_id = u.id and public.cvcms_pro(s.plan, s.pro_until)),
           (select coalesce(sum(p.amount), 0)::bigint from public.payments p join public.sites s on s.id = p.site_id
             where s.owner_id = u.id and p.status = 'paid'),
           (select a.until from public.agencies a where a.user_id = u.id),
           coalesce(u.raw_app_meta_data ->> 'role', ''),
           (select public.cvcms_site_package(s.id) from public.sites s where s.owner_id = u.id order by s.created_at limit 1)
      from auth.users u
     where coalesce(p_search, '') = '' or u.email ilike '%' || p_search || '%'
     order by u.created_at desc
     limit 500;
end $$;

-- Orders (every payment row, newest first); p_status '' = all.
drop function if exists public.admin_payments(text); -- v13 added plan, v14 the manual payment columns, v22 months, v32 days, v33 held
create or replace function public.admin_payments(p_status text default '')
returns table (order_id text, created_at timestamptz, paid_at timestamptz, period text, plan text, amount int, status text, email text, slug text,
               method text, method_name text, proof_path text, proof_at timestamptz, note text, months int, days int, held boolean)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform public.cvcms_require_operator();
  return query
    select p.order_id, p.created_at, p.paid_at, p.period, p.plan, p.amount, p.status, u.email::text, s.slug,
           p.method, p.method_name, p.proof_path, p.proof_at, p.note, p.months, p.days, p.held
      from public.payments p
      left join public.sites s on s.id = p.site_id
      left join auth.users u on u.id = s.owner_id
     where coalesce(p_status, '') = '' or p.status = p_status
     order by p.created_at desc
     limit 500;
end $$;

-- Income per month, last 12 months (paid orders by payment date; pending by order date).
create or replace function public.admin_revenue()
returns table (month date, paid bigint, revenue bigint, pending bigint)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform public.cvcms_require_operator();
  return query
    select date_trunc('month', coalesce(p.paid_at, p.created_at))::date,
           count(*) filter (where p.status = 'paid'),
           coalesce(sum(p.amount) filter (where p.status = 'paid'), 0)::bigint,
           count(*) filter (where p.status = 'pending')
      from public.payments p
     where coalesce(p.paid_at, p.created_at) >= date_trunc('month', now()) - interval '11 months'
       and not exists (select 1 from public.sites s where s.id = p.site_id and public.cvcms_is_tester_user(s.owner_id)) -- v21
     group by 1 order by 1 desc;
end $$;
revoke all on function public.admin_save_plan(text, text, text, text, int, int, boolean, int, jsonb, int, int, text, boolean), public.admin_users(text),
  public.admin_payments(text), public.admin_revenue() from public;
grant execute on function public.admin_save_plan(text, text, text, text, int, int, boolean, int, jsonb, int, int, text, boolean), public.admin_users(text),
  public.admin_payments(text), public.admin_revenue() to authenticated;

-- ---------- v14: manual payment methods (QRIS / bank transfer) next to Midtrans ----------

-- Set by the operator (panel admin, tab Metode bayar). Signed-in users read the active ones to pay.
create table if not exists public.payment_methods (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('qris', 'bank')),
  name text not null check (length(btrim(name)) between 1 and 60),
  bank_name text not null default '' check (length(bank_name) <= 60),
  account_name text not null default '' check (length(account_name) <= 80),
  account_number text not null default '' check (account_number ~ '^[0-9 .-]{0,40}$'),
  logo_url text check (logo_url ~ '^https://'),
  qris_url text check (qris_url ~ '^https://'),
  fee int not null default 0 check (fee between 0 and 1000000),
  active boolean not null default true,
  sort int not null default 0,
  updated_at timestamptz not null default now(),
  constraint payment_methods_complete check (
    (kind = 'bank' and bank_name <> '' and account_name <> '' and account_number ~ '[0-9]') or (kind = 'qris' and qris_url is not null))
);
alter table public.payment_methods enable row level security;
revoke all on public.payment_methods from anon, authenticated;
grant select, insert, update, delete on public.payment_methods to authenticated;
drop policy if exists "users read active methods" on public.payment_methods;
create policy "users read active methods" on public.payment_methods for select to authenticated
  using (active or public.cvcms_is_operator());
drop policy if exists "operator manages methods" on public.payment_methods;
create policy "operator manages methods" on public.payment_methods for all to authenticated
  using (public.cvcms_is_operator()) with check (public.cvcms_is_operator());

-- Owner orders a package to pay by hand: amount = package price + the method's fee. Returns the order.
create or replace function public.create_manual_order(p_site uuid, p_plan text, p_dur text, p_method uuid)
returns table (order_id text, amount int)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  c public.plan_catalog;
  m public.payment_methods;
  price int;
  cr int;
  o text;
begin
  if not exists (select 1 from public.sites where id = p_site and owner_id = auth.uid() and status = 'active') then
    raise exception 'Situs tidak ditemukan atau sedang dinonaktifkan.' using errcode = '42501';
  end if;
  if p_dur is distinct from 'once' then raise exception 'Paket ini tidak tersedia. Muat ulang halaman lalu pilih lagi.' using errcode = 'P0001'; end if;
  select * into c from public.plan_catalog where id = p_plan;
  select q.price, q.credit into price, cr from public.cvcms_quote(p_site, p_plan) q; -- v16: the difference on an upgrade
  select * into m from public.payment_methods where id = p_method and active;
  if not found then raise exception 'Metode pembayaran ini tidak tersedia.' using errcode = 'P0001'; end if;
  if (select count(*) from public.payments where site_id = p_site and method = 'manual' and status = 'pending') >= 3 then
    raise exception 'Masih ada 3 pesanan manual yang menunggu. Selesaikan atau tunggu konfirmasi dulu.' using errcode = 'P0001';
  end if;
  o := 'kcv-' || left(p_site::text, 8) || '-' || to_hex((extract(epoch from clock_timestamp()) * 1000)::bigint);
  insert into public.payments (order_id, site_id, period, plan, sites, amount, method, method_id, method_name, fee, months, days, credit)
  values (o, p_site, case when c.kind = 'pro' then 'once' else c.kind || '-once' end, c.id, c.max_sites, price + m.fee, 'manual', m.id,
          m.name || case when m.kind = 'bank' then ' · ' || m.bank_name || ' ' || m.account_number || ' a.n. ' || m.account_name else '' end, m.fee,
          c.months, c.days, coalesce(cr, 0));
  return query select o, price + m.fee;
end $$;

-- Owner attaches the proof (a file they uploaded to payment-proofs/<site id>/...) to a pending manual order.
create or replace function public.submit_payment_proof(p_order text, p_path text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.payments p set proof_path = p_path, proof_at = now()
   where p.order_id = p_order and p.method = 'manual' and p.status = 'pending'
     and split_part(p_path, '/', 1) = p.site_id::text and p_path !~ '\.\.'
     and exists (select 1 from public.sites s where s.id = p.site_id and s.owner_id = auth.uid());
  if not found then raise exception 'Pesanan tidak ditemukan atau sudah diproses.' using errcode = 'P0001'; end if;
end $$;

-- v33: the owner cancels a manual order not yet paid (no proof sent), so old orders don't block new ones (at most 3 wait).
create or replace function public.cancel_manual_order(p_order text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.payments p set status = 'expired', note = 'Dibatalkan oleh pemilik.'
   where p.order_id = p_order and p.method = 'manual' and p.status = 'pending' and p.proof_at is null
     and exists (select 1 from public.sites s where s.id = p.site_id and s.owner_id = auth.uid());
  if not found then raise exception 'Pesanan tidak ditemukan, sudah diproses, atau buktinya sudah dikirim.' using errcode = 'P0001'; end if;
end $$;
revoke all on function public.cancel_manual_order(text) from public, anon;
grant execute on function public.cancel_manual_order(text) to authenticated;

-- Operator approves (the package starts, as with Midtrans) or rejects (with a note the owner sees).
create or replace function public.admin_review_payment(p_order text, p_ok boolean, p_note text default '')
returns text language plpgsql security definer set search_path = public as $$
declare
  p public.payments;
begin
  perform public.cvcms_require_operator();
  select * into p from public.payments where order_id = p_order and method = 'manual' and status = 'pending';
  if not found then raise exception 'Pesanan tidak ditemukan atau sudah diproses.' using errcode = 'P0001'; end if;
  if p_ok and public.cvcms_stale_upgrade(p) then
    raise exception 'Pesanan ini harga selisih dari paket lama, tetapi paket situs sudah berubah setelah dipesan. Tolak pesanan ini, lalu minta pengguna memesan ulang (atau kembalikan dananya).' using errcode = 'P0001';
  end if;
  update public.payments set note = nullif(btrim(coalesce(p_note, '')), '') where order_id = p_order;
  return public.cvcms_apply_payment(p_order, case when p_ok then 'paid' else 'failed' end, p.amount,
    jsonb_build_object('manual', true, 'by', auth.uid()));
end $$;
revoke all on function public.create_manual_order(uuid, text, text, uuid), public.submit_payment_proof(text, text),
  public.admin_review_payment(text, boolean, text) from public;
grant execute on function public.create_manual_order(uuid, text, text, uuid), public.submit_payment_proof(text, text),
  public.admin_review_payment(text, boolean, text) to authenticated;

-- Proofs are private (they show bank details): the owner and operators read them, nobody changes them.
create or replace function public.cvcms_proof_count(p_site text) returns int
language sql stable security definer set search_path = public, storage as $$
  select count(*)::int from storage.objects o where o.bucket_id = 'payment-proofs' and split_part(o.name, '/', 1) = p_site
$$;
-- A proof not yet attached to an order (just uploaded) counts as pending too.
create or replace function public.cvcms_proof_pending(p_path text) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.payments p where p.proof_path = p_path and p.status <> 'pending')
$$;
revoke all on function public.cvcms_proof_count(text), public.cvcms_proof_pending(text) from public, anon;
grant execute on function public.cvcms_proof_count(text), public.cvcms_proof_pending(text) to authenticated;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;
drop policy if exists "owner uploads payment proof" on storage.objects;
create policy "owner uploads payment proof" on storage.objects for insert to authenticated with check (
  bucket_id = 'payment-proofs' and exists (select 1 from public.sites s where s.id::text = split_part(name, '/', 1) and s.owner_id = auth.uid())
  and public.cvcms_proof_count(split_part(name, '/', 1)) < 20); -- v21: proofs are small and few; no storage flood
drop policy if exists "owner and operator read payment proof" on storage.objects;
-- v21: the owner reads a proof only while its order waits (after a site changes hands, the new owner
-- can't open the old owner's bank transfers); operators read all.
create policy "owner and operator read payment proof" on storage.objects for select to authenticated using (
  bucket_id = 'payment-proofs' and (public.cvcms_is_operator()
    or (exists (select 1 from public.sites s where s.id::text = split_part(name, '/', 1) and s.owner_id = auth.uid())
        and public.cvcms_proof_pending(name))));
-- Bank logos and QRIS images: public, in media/_payment/, written by operators only.
drop policy if exists "operator manages payment images" on storage.objects;
create policy "operator manages payment images" on storage.objects for all to authenticated
  using (bucket_id = 'media' and name like '\_payment/%' and public.cvcms_is_operator())
  with check (bucket_id = 'media' and name like '\_payment/%' and public.cvcms_is_operator());

-- ---------- v19: CVs tailored to one job posting, saved per site (private to the owner and editors) ----------
-- data = the whole tailored content, frozen: later edits to the site don't change a CV already sent.
create table if not exists public.site_cvs (
  id bigint generated always as identity primary key,
  site_id uuid not null references public.sites (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 1048576),
  created_at timestamptz not null default now()
);
create index if not exists site_cvs_site_idx on public.site_cvs (site_id, id desc);
create or replace function public.cvcms_cv_count(p_site uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.site_cvs where site_id = p_site and public.cvcms_owns_site(p_site) -- no counts of others' sites
$$;
revoke all on function public.cvcms_cv_count(uuid) from public, anon;
grant execute on function public.cvcms_cv_count(uuid) to authenticated; -- the insert policy runs as the user
alter table public.site_cvs enable row level security;
revoke all on public.site_cvs from anon, authenticated;
grant select, insert (site_id, title, data), delete on public.site_cvs to authenticated;
drop policy if exists "owner reads own cvs" on public.site_cvs;
create policy "owner reads own cvs" on public.site_cvs for select to authenticated using (public.cvcms_owns_site(site_id));
drop policy if exists "owner saves up to 20 cvs" on public.site_cvs;
create policy "owner saves up to 20 cvs" on public.site_cvs for insert to authenticated
  with check (public.cvcms_owns_site(site_id) and public.cvcms_cv_count(site_id) < 20);
drop policy if exists "owner deletes own cvs" on public.site_cvs;
create policy "owner deletes own cvs" on public.site_cvs for delete to authenticated using (public.cvcms_owns_site(site_id));

-- ---------- v20: which payment methods are on. Manual methods: payment_methods.active; Midtrans: here ----------
create table if not exists public.payment_settings (
  id boolean primary key default true check (id),
  midtrans_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.payment_settings (id) values (true) on conflict (id) do nothing;
alter table public.payment_settings enable row level security;
revoke all on public.payment_settings from anon, authenticated;
grant select on public.payment_settings to authenticated;
drop policy if exists "signed-in users read payment settings" on public.payment_settings;
create policy "signed-in users read payment settings" on public.payment_settings for select to authenticated using (true);
create or replace function public.admin_set_payment_settings(p_midtrans boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.cvcms_require_operator();
  update public.payment_settings set midtrans_enabled = coalesce(p_midtrans, true), updated_at = now() where id; -- pg-safeupdate on PostgREST refuses an UPDATE without WHERE
end $$;
revoke all on function public.admin_set_payment_settings(boolean) from public, anon;
grant execute on function public.admin_set_payment_settings(boolean) to authenticated;

-- Security audit (v20): the public media bucket takes only what the app uploads. No SVG/HTML, which could
-- run scripts or host phishing pages from the storage domain. Same list as MEDIA_TYPES in src/lib/content.js.
update storage.buckets set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif',
  'video/mp4', 'video/webm', 'video/quicktime', 'video/ogg', 'video/x-m4v', 'application/pdf']
 where id = 'media';

-- ---------- v21: testers and features released to testers first ----------
-- The signed-in user's class: 'operator', 'tester' or '' (dashboard shows features by it).
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$ select public.cvcms_user_role(auth.uid()) $$;
revoke all on function public.my_role() from public, anon;
grant execute on function public.my_role() to authenticated;

-- Admin makes an account a tester or an ordinary user again. Never touches an operator (that stays server-only).
create or replace function public.admin_set_role(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.cvcms_require_operator();
  if p_role not in ('tester', 'user') then raise exception 'Peran tidak dikenal.' using errcode = 'P0001'; end if;
  if public.cvcms_user_role(p_user) = 'operator' then raise exception 'Peran admin hanya diubah lewat skrip server.' using errcode = 'P0001'; end if;
  -- A tester going back to ordinary user loses the packages given for testing, unless they ever paid.
  if p_role = 'user' and public.cvcms_is_tester_user(p_user)
     and not exists (select 1 from public.payments p join public.sites s on s.id = p.site_id where s.owner_id = p_user and p.status = 'paid') then
    delete from public.agencies where user_id = p_user;
    update public.sites set plan = 'free', pro_until = null, package = null where owner_id = p_user;
  end if;
  update auth.users set raw_app_meta_data = case when p_role = 'tester' then coalesce(raw_app_meta_data, '{}') || '{"role": "tester"}'
                                                 else coalesce(raw_app_meta_data, '{}') - 'role' end
   where id = p_user;
  if not found then raise exception 'Akun tidak ditemukan.' using errcode = 'P0001'; end if;
end $$;

-- A tester gets any package without paying (p_plan null = back to the trial). Testers only: real users pay.
create or replace function public.admin_grant_package(p_user uuid, p_plan text) returns void
language plpgsql security definer set search_path = public as $$
declare c public.plan_catalog;
begin
  perform public.cvcms_require_operator();
  if not public.cvcms_is_tester_user(p_user) then raise exception 'Paket gratis hanya untuk akun tester.' using errcode = 'P0001'; end if;
  if p_plan is null then
    delete from public.agencies where user_id = p_user;
    update public.sites set plan = 'free', pro_until = null, package = null where owner_id = p_user;
    return;
  end if;
  select * into c from public.plan_catalog where id = p_plan and kind <> 'trial';
  if not found then raise exception 'Paket tidak ditemukan.' using errcode = 'P0001'; end if;
  if c.kind = 'pro' then
    delete from public.agencies where user_id = p_user;
    update public.sites set plan = 'pro', pro_until = null, package = c.id where owner_id = p_user;
  else
    insert into public.agencies (user_id, until, max_sites, kind, package) values (p_user, '9999-12-31', coalesce(c.max_sites, case when c.kind = 'institution' then 300 else 10 end), c.kind, c.id)
    on conflict (user_id) do update set until = excluded.until, max_sites = excluded.max_sites, kind = excluded.kind, package = excluded.package;
    update public.sites set plan = 'business', pro_until = '9999-12-31', package = null where owner_id = p_user;
  end if;
end $$;

-- Features released step by step: off -> testers (and admins) -> all. Rows are added by schema.sql together
-- with the code that checks them (featureOn in src/lib/content.js); the admin only moves the status.
create table if not exists public.feature_flags (
  key text primary key check (key ~ '^[a-z0-9][a-z0-9-]{1,39}$'),
  name text not null check (length(name) between 1 and 80),
  description text not null default '' check (length(description) <= 300),
  status text not null default 'testers' check (status in ('off', 'testers', 'all')),
  updated_at timestamptz not null default now()
);
insert into public.feature_flags (key, name, description, status) values
  ('templates-2026-12', 'Template Desember 2026', 'Kecantikan/MUA, Konsultan/Freelancer, Teknisi/Otomotif, Perbankan/Customer Service.', 'all')
on conflict (key) do nothing;
alter table public.feature_flags enable row level security;
-- Readable by visitors too: the landing page counts only released templates. Nothing secret in it.
-- shortcut: flags only hide things in the dashboard; publish_site doesn't check them, so a draft edited through
-- the API can still use a feature in testing. Check cvcms_flag_on in cvcms_violations once a paid feature ships this way.
revoke all on public.feature_flags from anon, authenticated;
grant select on public.feature_flags to anon, authenticated;
drop policy if exists "signed-in users read feature flags" on public.feature_flags;
drop policy if exists "anyone reads feature flags" on public.feature_flags;
create policy "anyone reads feature flags" on public.feature_flags for select using (true);
create or replace function public.admin_set_flag(p_key text, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.cvcms_require_operator();
  update public.feature_flags set status = p_status, updated_at = now() where key = p_key;
  if not found then raise exception 'Fitur tidak ditemukan.' using errcode = 'P0001'; end if;
end $$;
-- For SQL that gates a feature: on for everyone, or for testers and admins while it is being tested.
create or replace function public.cvcms_flag_on(p_key text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select f.status = 'all' or (f.status = 'testers' and public.cvcms_user_role(auth.uid()) in ('tester', 'operator'))
                     from public.feature_flags f where f.key = p_key), false)
$$;
revoke all on function public.admin_set_role(uuid, text), public.admin_grant_package(uuid, text), public.admin_set_flag(text, text),
  public.cvcms_flag_on(text) from public, anon;
grant execute on function public.admin_set_role(uuid, text), public.admin_grant_package(uuid, text), public.admin_set_flag(text, text),
  public.cvcms_flag_on(text) to authenticated;

-- ---------- Server access (api/*, scripts/create-accounts.mjs) ----------
-- The serverless functions use the secret (service_role) key. Newer Supabase projects no longer grant
-- service_role access to new tables by default, so grant it here; RLS doesn't apply to it (BYPASSRLS).
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- v22: Pro and Lite run for 12 months. Sites bought "for good" before: 12 months from that payment (owner's decision,
-- Des 2026). Sites made open-ended by the operator or as testers (no such payment) keep no end. Returns sites changed.
create or replace function public.cvcms_annualize_lifetime() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.sites s set pro_until = x.paid_at + make_interval(months => c.months)
    from (select distinct on (site_id) site_id, plan, paid_at from public.payments
           where status = 'paid' and period = 'once' and months is null and days is null and site_id is not null
           order by site_id, paid_at desc) x
    join public.plan_catalog c on c.id = coalesce(x.plan, 'pro')
   where s.id = x.site_id and s.plan = 'pro' and s.pro_until is null and c.months is not null;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.cvcms_annualize_lifetime() from public, anon, authenticated;

-- One-time data changes, recorded so a re-run of this file never repeats them (or undoes the operator's later edits).
create table if not exists public.cvcms_migrations (name text primary key, done_at timestamptz not null default now());
alter table public.cvcms_migrations enable row level security;
revoke all on public.cvcms_migrations from anon, authenticated;
do $$ begin
  if not exists (select 1 from public.cvcms_migrations where name = 'v22-annual') then
    update public.plan_catalog set months = 12
     where kind = 'pro' and months is null and (id in ('pro', 'lite') or lower(btrim(name)) in ('pro', 'lite'));
    perform public.cvcms_annualize_lifetime();
    insert into public.cvcms_migrations (name) values ('v22-annual');
  end if;
end $$;

-- v23: sites converted by v22 get at least 30 days from the change (so a payment older than 12 months does not
-- end the site at once) and one notice email (plan_change_notices, sent by the daily cron as reminder kind 'change').
create table if not exists public.plan_change_notices (
  site_id uuid primary key references public.sites (id) on delete cascade,
  ends_at timestamptz not null
);
alter table public.plan_change_notices enable row level security;
revoke all on public.plan_change_notices from anon, authenticated;
create or replace function public.cvcms_grace_lifetime() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with conv as (
    update public.sites s set pro_until = greatest(s.pro_until, now() + interval '30 days')
      from (select distinct on (site_id) site_id, plan, paid_at from public.payments
             where status = 'paid' and period = 'once' and months is null and days is null and site_id is not null
             order by site_id, paid_at desc) x
      join public.plan_catalog c on c.id = coalesce(x.plan, 'pro')
     where s.id = x.site_id and s.plan = 'pro' and c.months is not null
       and s.pro_until = x.paid_at + make_interval(months => c.months) -- exactly what v22 set
    returning s.id, s.pro_until
  )
  insert into public.plan_change_notices (site_id, ends_at) select id, pro_until from conv
    on conflict (site_id) do update set ends_at = excluded.ends_at;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.cvcms_grace_lifetime() from public, anon, authenticated;
do $$ begin
  if not exists (select 1 from public.cvcms_migrations where name = 'v23-grace') then
    perform public.cvcms_grace_lifetime();
    insert into public.cvcms_migrations (name) values ('v23-grace');
  end if;
end $$;

-- v23: + 'change' (the v22 notice, once per site, while the new end is ahead).
create or replace function public.cvcms_due_reminders()
returns table (key text, email text, kind text, ends_at timestamptz, subject text, trial boolean)
language sql stable security definer set search_path = public as $$
  with due as (
    select 'site:' || s.id || ':' || k.kind || ':' || s.pro_until::date as key, u.email::text, k.kind, s.pro_until as ends_at,
           s.slug as subject, (s.trial_used_at is not null and s.pro_until - s.trial_used_at <= make_interval(days => public.cvcms_trial_days())) as trial
      from public.sites s join auth.users u on u.id = s.owner_id
     cross join (values ('7d', interval '7 days', interval '1 day'), ('1d', interval '1 day', interval '0 days')) k(kind, hi, lo)
     where s.plan = 'pro' and s.status = 'active' and s.pro_until > now() + k.lo and s.pro_until <= now() + k.hi
    union all
    select 'agency:' || a.user_id || ':' || k.kind || ':' || a.until::date, u.email::text, k.kind, a.until,
           case when coalesce(a.kind = 'institution', a.max_sites > 10) then 'Institusi' else 'Agensi' end, false
      from public.agencies a join auth.users u on u.id = a.user_id
     cross join (values ('7d', interval '7 days', interval '1 day'), ('1d', interval '1 day', interval '0 days')) k(kind, hi, lo)
     where a.until > now() + k.lo and a.until <= now() + k.hi
    union all
    select 'trial:' || s.id || ':' || k.kind || ':' || s.trial_until::date, u.email::text, k.kind, s.trial_until, s.slug, true
      from public.sites s join auth.users u on u.id = s.owner_id
     cross join (values ('7d', interval '7 days', interval '1 day'), ('1d', interval '1 day', interval '0 days')) k(kind, hi, lo)
     where s.status = 'active' and not public.cvcms_pro(s.plan, s.pro_until)
       and s.trial_until > now() + k.lo and s.trial_until <= now() + k.hi
    union all
    select 'change:' || s.id, u.email::text, 'change', s.pro_until, s.slug, false
      from public.plan_change_notices n join public.sites s on s.id = n.site_id join auth.users u on u.id = s.owner_id
     where s.status = 'active' and s.pro_until > now()
  )
  select * from due where not exists (select 1 from public.reminders_sent r where r.key = due.key)
$$;
revoke all on function public.cvcms_due_reminders() from public, anon, authenticated;
grant execute on function public.cvcms_due_reminders() to service_role;

-- v25: Gratis (not public, no end) / Lite Rp50.000 (public, no own domain) / Pro Rp100.000 (+ own domain), 12 months each.
-- Lite = Pro's features without the domain; an existing package named Lite is reused. Recorded once: the operator's later
-- edits in the Harga tab stay. Its done_at is also the cut-off for the old 30-day public trial (cvcms_trial_site).
do $$
declare lid text; pf jsonb;
begin
  if not exists (select 1 from public.cvcms_migrations where name = 'v25-free') then
    update public.plan_catalog set name = 'Gratis', description = 'Susun situs dan lihat pratinjau. Tampil publik mulai paket Lite.'
     where id = 'trial';
    update public.plan_catalog set price = 100000, months = 12, sort = 2, active = true,
           description = 'Semua fitur Lite ditambah domain sendiri, termasuk gratis domain namaanda.my.id selama Pro aktif.', features = features || '{"domain": true}'
     where id = 'pro' returning features into pf;
    select id into lid from public.plan_catalog where kind = 'pro' and (id = 'lite' or lower(btrim(name)) = 'lite')
     order by (id = 'lite') desc limit 1;
    if lid is null then
      insert into public.plan_catalog (id, kind, name, description, price, max_sites, active, sort, features, months)
      values ('lite', 'pro', 'Lite', 'Situs tampil publik dengan semua templat dan fitur, tanpa domain sendiri.', 50000, null, true, 1,
              coalesce(pf, '{}') || '{"domain": false}', 12);
    else
      update public.plan_catalog set price = 50000, months = 12, sort = 1, active = true, features = coalesce(pf, features) || '{"domain": false}'
       where id = lid;
    end if;
    update public.plan_catalog set sort = 3 where id = 'agency';
    update public.plan_catalog set sort = 4 where id = 'institution';
    insert into public.cvcms_migrations (name) values ('v25-free');
  end if;
end $$;

-- v26: a catalog where the 'pro' row had been renamed Lite (so v25 reused it as Lite) has no one-site package called Pro:
-- add it (Lite's features + own domain), keeping the 'pro' row and its buyers on Lite. An Agency row renamed "Pro" goes
-- back to Agensi, hidden (its buyers stay active). Returns whether Pro was added.
create or replace function public.cvcms_restore_pro() returns boolean
language plpgsql security definer set search_path = public as $$
declare added boolean := false;
begin
  if not exists (select 1 from public.plan_catalog where kind = 'pro' and lower(btrim(name)) = 'pro') then
    insert into public.plan_catalog (id, kind, name, description, price, max_sites, active, sort, features, months)
    select 'pro-domain', 'pro', 'Pro', 'Semua fitur Lite ditambah domain sendiri, termasuk gratis domain namaanda.my.id selama Pro aktif.',
           100000, null, true, 2, coalesce(l.features, '{}') || '{"domain": true}', 12
      from (select features from public.plan_catalog where kind = 'pro' and lower(btrim(name)) = 'lite' order by sort limit 1) l
     right join (select 1) one on true
    on conflict (id) do nothing;
    added := found;
  end if;
  -- v25 gave the row renamed Lite Pro's description.
  update public.plan_catalog set description = 'Situs tampil publik dengan semua templat dan fitur, tanpa domain sendiri.'
   where kind = 'pro' and lower(btrim(name)) = 'lite' and description like 'Semua fitur Lite%';
  update public.plan_catalog
     set name = 'Agensi', price = 1490000, active = false,
         description = 'Hingga 10 situs Pro dalam satu akun, undang klien sebagai editor.'
   where kind = 'agency' and lower(btrim(name)) = 'pro';
  return added;
end $$;
revoke all on function public.cvcms_restore_pro() from public, anon, authenticated;
do $$ begin
  if not exists (select 1 from public.cvcms_migrations where name = 'v26-pro') then
    perform public.cvcms_restore_pro();
    insert into public.cvcms_migrations (name) values ('v26-pro');
  end if;
end $$;

-- v27: no free package on sale. The 'trial' row stays (what a site has before it buys anything: build and preview,
-- not public) as "Tanpa paket"; Starter Rp25.000 for 6 months = those basic features, public. Order: Starter, Lite, Pro.
do $$ begin
  if not exists (select 1 from public.cvcms_migrations where name = 'v27-starter') then
    update public.plan_catalog set name = 'Tanpa paket', description = 'Menyusun situs dan melihat pratinjau sebelum membeli paket. Situs tidak tampil publik.'
     where id = 'trial';
    if not exists (select 1 from public.plan_catalog where kind = 'pro' and lower(btrim(name)) = 'starter') then
      insert into public.plan_catalog (id, kind, name, description, price, max_sites, active, sort, features, months)
      values ('starter', 'pro', 'Starter', 'Situs tampil publik dengan fitur dasar untuk mulai.', 25000, null, true, 1,
              coalesce((select features from public.plan_catalog where id = 'trial'), public.cvcms_trial_features()), 6)
      on conflict (id) do nothing;
    end if;
    update public.plan_catalog set sort = 2 where kind = 'pro' and lower(btrim(name)) = 'lite';
    update public.plan_catalog set sort = 3 where kind = 'pro' and lower(btrim(name)) = 'pro';
    update public.plan_catalog set sort = 4 where id = 'agency';
    update public.plan_catalog set sort = 5 where id = 'institution';
    insert into public.cvcms_migrations (name) values ('v27-starter');
  end if;
end $$;

-- v28: the 30-day trial is back, public, with Starter's features. Accounts started after v25 that never had a
-- package (no paid order, no Agency, no site ever on a package) get theirs from now. Returns how many accounts.
create or replace function public.cvcms_grant_trial() returns int
language plpgsql security definer set search_path = public as $$
declare cut timestamptz := (select done_at from public.cvcms_migrations where name = 'v25-free'); n int;
begin
  if cut is null then return 0; end if;
  with fresh as (
    select t.user_id from public.trial_starts t
     where t.started_at >= cut
       and not exists (select 1 from public.agencies a where a.user_id = t.user_id)
       and not exists (select 1 from public.sites s where s.owner_id = t.user_id and (s.plan <> 'free' or s.pro_until is not null))
       and not exists (select 1 from public.payments p join public.sites s on s.id = p.site_id where s.owner_id = t.user_id and p.status = 'paid')
  ), moved as (
    update public.trial_starts t set started_at = now() from fresh f where t.user_id = f.user_id returning t.user_id
  ), sites as (
    update public.sites s set trial_until = now() + interval '15 days' from moved m where s.owner_id = m.user_id returning 1
  )
  select count(*) into n from moved;
  return n;
end $$;
revoke all on function public.cvcms_grant_trial() from public, anon, authenticated;
do $$ begin
  if not exists (select 1 from public.cvcms_migrations where name = 'v28-trial') then
    perform public.cvcms_grant_trial();
    update public.plan_catalog set name = 'Trial', description = 'Coba 30 hari: situs tampil publik dengan fitur Starter. Setelah itu pilih paket agar tetap tampil.'
     where id = 'trial';
    insert into public.cvcms_migrations (name) values ('v28-trial');
  end if;
end $$;

-- v29: Pro's own domain is .my.id only (cvcms_touch_draft refuses others); its description says so.
do $$ begin
  if not exists (select 1 from public.cvcms_migrations where name = 'v29-myid') then
    update public.plan_catalog set description = 'Semua fitur Lite ditambah domain .my.id, termasuk gratis namaanda.my.id dari KawanCV selama Pro aktif.'
     where kind = 'pro' and lower(btrim(name)) = 'pro' and description = 'Semua fitur Lite ditambah domain sendiri, termasuk gratis domain namaanda.my.id selama Pro aktif.';
    insert into public.cvcms_migrations (name) values ('v29-myid');
  end if;
end $$;

-- v30: Lite gets 20 site templates (all of Starter's included) and today's 12 CV templates; Pro keeps all of them.
-- Lite sites already showing one of the other templates keep it until they publish again (sites.kept_template).
do $$
declare
  lite constant jsonb := '["developer", "marketing", "accounting", "sales", "designer", "hr", "education", "content", "health", "engineering", "legal", "admin", "photographer", "data", "itsupport", "pm", "architect", "culinary", "hospitality", "student"]';
  cvs constant jsonb := '["ats", "modern", "sidebar", "dark", "creative", "elegant", "compact", "executive", "timeline", "swiss", "bold", "academic"]';
begin
  if not exists (select 1 from public.cvcms_migrations where name = 'v30-lite') then
    update public.sites s set kept_template = s.published ->> 'template'
     where s.published ? 'template' and not (lite ? (s.published ->> 'template'))
       and exists (select 1 from public.plan_catalog p where p.id = public.cvcms_site_package(s.id) and p.kind = 'pro' and lower(btrim(p.name)) = 'lite');
    update public.plan_catalog set features = features || jsonb_build_object('templates', lite, 'cv_templates', cvs)
     where kind = 'pro' and lower(btrim(name)) = 'lite';
    update public.plan_catalog set description = 'Situs tampil publik dengan 20 templat situs, semua templat CV, dan fitur lengkap, tanpa domain sendiri.'
     where kind = 'pro' and lower(btrim(name)) = 'lite' and description = 'Situs tampil publik dengan semua templat dan fitur, tanpa domain sendiri.';
    update public.plan_catalog set description = 'Semua templat situs dan CV, ditambah domain .my.id, termasuk gratis namaanda.my.id dari KawanCV selama Pro aktif.'
     where kind = 'pro' and lower(btrim(name)) = 'pro' and description = 'Semua fitur Lite ditambah domain .my.id, termasuk gratis namaanda.my.id dari KawanCV selama Pro aktif.';
    insert into public.cvcms_migrations (name) values ('v30-lite');
  end if;
end $$;

-- v31: Trial 15 days (cvcms_trial_site), Starter 3 months, Lite 6 months, Pro stays 12. Packages already bought
-- and trials already running keep their end dates; the new runs apply to purchases and renewals from now on.
do $$ begin
  if not exists (select 1 from public.cvcms_migrations where name = 'v31-terms') then
    update public.plan_catalog set description = 'Coba 15 hari: situs tampil publik dengan fitur dasar. Setelah itu pilih paket agar tetap tampil.' where id = 'trial' and description = 'Coba 30 hari: situs tampil publik dengan fitur Starter. Setelah itu pilih paket agar tetap tampil.';
    update public.plan_catalog set months = 3 where kind = 'pro' and lower(btrim(name)) = 'starter' and months = 6;
    update public.plan_catalog set months = 6 where kind = 'pro' and lower(btrim(name)) = 'lite' and months = 12;
    insert into public.cvcms_migrations (name) values ('v31-terms');
  end if;
end $$;

-- v32: the trial package carries its length (15 days, as v31 set); Pro is the highlighted card, as the landing page showed it.
do $$ begin
  if not exists (select 1 from public.cvcms_migrations where name = 'v32-cards') then
    update public.plan_catalog set days = 15 where id = 'trial' and days is null;
    update public.plan_catalog set featured = true
     where id = (select id from public.plan_catalog where active and kind <> 'trial' and not exists (select 1 from public.plan_catalog where featured)
                  order by (kind = 'pro') desc, sort desc limit 1);
    insert into public.cvcms_migrations (name) values ('v32-cards');
  end if;
end $$;

-- v34: AI assistant quota per calendar month: Trial 1, Starter 3, Lite 6, Pro 10 (Agency/Institution keep theirs).
-- Packages are found by name, as in v25–v31 (production ids differ from a fresh install's). Applies from now on;
-- requests already used this month count toward the new quota.
do $$ begin
  if not exists (select 1 from public.cvcms_migrations where name = 'v34-ai') then
    update public.plan_catalog set features = features || '{"ai_quota": 1, "ai_per": "month"}' where id = 'trial';
    update public.plan_catalog set features = features || '{"ai_quota": 3, "ai_per": "month"}' where kind = 'pro' and lower(btrim(name)) = 'starter';
    update public.plan_catalog set features = features || '{"ai_quota": 6, "ai_per": "month"}' where kind = 'pro' and lower(btrim(name)) = 'lite';
    update public.plan_catalog set features = features || '{"ai_quota": 10, "ai_per": "month"}' where kind = 'pro' and lower(btrim(name)) = 'pro';
    insert into public.cvcms_migrations (name) values ('v34-ai');
  end if;
end $$;

-- v36: the two settings updates gained "where id" (pg-safeupdate refused them through the API).
-- ---------- v35: which AI the assistant uses. API keys stay in server env (ANTHROPIC_API_KEY / GEMINI_API_KEY) ----------
create table if not exists public.ai_settings (
  id boolean primary key default true check (id),
  provider text not null default 'claude' check (provider in ('claude', 'gemini')),
  model text check (model ~ '^[a-z0-9][a-z0-9.-]{0,79}$'), -- null: the app's default model for that provider
  updated_at timestamptz not null default now()
);
insert into public.ai_settings (id) values (true) on conflict (id) do nothing;
alter table public.ai_settings enable row level security;
revoke all on public.ai_settings from anon, authenticated;
grant select on public.ai_settings to authenticated;
drop policy if exists "operators read ai settings" on public.ai_settings;
create policy "operators read ai settings" on public.ai_settings for select to authenticated using (public.cvcms_is_operator());
create or replace function public.admin_set_ai_settings(p_provider text, p_model text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.cvcms_require_operator();
  update public.ai_settings set provider = p_provider, model = nullif(lower(btrim(p_model)), ''), updated_at = now() where id; -- same: pg-safeupdate
end $$;
revoke all on function public.admin_set_ai_settings(text, text) from public, anon;
grant execute on function public.admin_set_ai_settings(text, text) to authenticated;

-- ---------- v37: business metrics (admin Ringkasan). The first publish is kept; published_at moves on every publish ----------
alter table public.sites add column if not exists first_published_at timestamptz;
-- Sites published before v37: the oldest kept revision, else the last publish (revisions are trimmed, so this is a best guess).
update public.sites x set first_published_at = least(x.published_at, (select min(r.created_at) from public.site_revisions r where r.site_id = x.id))
 where x.first_published_at is null and x.published_at is not null;

-- v38: admin_metrics counts fairer cohorts (see the function) and the sites live now.
-- v39: the January 2027 templates (two new layouts: dock and panel) start with testers and the operator;
-- the operator releases them to everyone in the admin panel's Fitur tab. Pro has every template; Starter/Lite
-- lists in plan_catalog don't name them, so they are Pro-only until the operator ticks them there.
insert into public.feature_flags (key, name, description, status) values
  ('templates-2027-01', 'Template Januari 2027', 'Layout baru dock bawah dan panel profil terbagi: Videografer, Pelatih Kebugaran, Penulis/Copywriter, Agen Properti.', 'testers')
on conflict (key) do nothing;
-- v44: the February 2027 templates (two more layouts: bento grid and editorial newspaper), released the same way.
insert into public.feature_flags (key, name, description, status) values
  ('templates-2027-02', 'Template Februari 2027', 'Layout baru grid bento dan editorial koran: Musisi/Produser, Pengembang Game, Jurnalis/Reporter, Peneliti/Akademisi.', 'testers')
on conflict (key) do nothing;
-- ---------- v41: beta feedback and browser errors from the dashboard (signed-in users send, only the operator reads) ----------
create table if not exists public.app_feedback (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('feedback', 'error')),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  site_id uuid references public.sites (id) on delete set null,
  page text not null default '' check (char_length(page) <= 200),
  message text not null check (char_length(btrim(message)) between 1 and 2000),
  detail text not null default '' check (char_length(detail) <= 4000),
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists app_feedback_open_idx on public.app_feedback (resolved, created_at desc);
alter table public.app_feedback enable row level security;
revoke all on public.app_feedback from anon, authenticated;
grant insert (kind, site_id, page, message, detail) on public.app_feedback to authenticated;
drop policy if exists "users send feedback" on public.app_feedback;
create policy "users send feedback" on public.app_feedback for insert to authenticated
  with check (user_id = auth.uid() and not resolved
    and (site_id is null or public.cvcms_owns_site(site_id) or public.cvcms_is_editor(site_id)));
-- shortcut: one bucket for both kinds (10 per IP per 10 minutes, 30 per site per hour); the dashboard also sends
-- at most 3 errors per page load. Resolved rows are never deleted: add a cleanup if the table grows past ~100k rows.
drop trigger if exists app_feedback_rate_limit on public.app_feedback;
create trigger app_feedback_rate_limit before insert on public.app_feedback
  for each row execute function public.cvcms_rate_limit('feedback', '10', '30');

create or replace function public.admin_feedback()
returns table (id bigint, kind text, page text, message text, detail text, email text, slug text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.cvcms_require_operator();
  return query
    select f.id, f.kind, f.page, f.message, f.detail, u.email::text, s.slug, f.created_at
      from public.app_feedback f join auth.users u on u.id = f.user_id left join public.sites s on s.id = f.site_id
     where not f.resolved
     order by f.created_at desc
     limit 300;
end $$;
-- An array, so the console can close every copy of one error at once.
create or replace function public.admin_resolve_feedback(p_ids bigint[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.cvcms_require_operator();
  update public.app_feedback set resolved = true where id = any (p_ids);
end $$;
revoke all on function public.admin_feedback(), public.admin_resolve_feedback(bigint[]) from public, anon;
grant execute on function public.admin_feedback(), public.admin_resolve_feedback(bigint[]) to authenticated;

-- ---------- v42: cover letters (surat lamaran), saved per site, at most 20; packages with feature 'letters' (Starter and up) ----------
create table if not exists public.site_letters (
  id bigint generated always as identity primary key,
  site_id uuid not null references public.sites (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  -- { company, recipient, address, city, date (yyyy-mm-dd), position, body }
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 20000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists site_letters_site_idx on public.site_letters (site_id, updated_at desc);
-- Owner or editor, and the site's package includes letters; p_new also checks the 20-letter limit.
create or replace function public.cvcms_letters_ok(p_site uuid, p_new boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select public.cvcms_owns_site(p_site)
     and public.cvcms_feature_on(public.cvcms_site_features(p_site), 'letters')
     and (not p_new or (select count(*) from public.site_letters where site_id = p_site) < 20)
$$;
revoke all on function public.cvcms_letters_ok(uuid, boolean) from public, anon;
grant execute on function public.cvcms_letters_ok(uuid, boolean) to authenticated; -- the policies run as the user
alter table public.site_letters enable row level security;
revoke all on public.site_letters from anon, authenticated;
grant select, insert (site_id, title, data), update (title, data, updated_at), delete on public.site_letters to authenticated;
drop policy if exists "owner reads own letters" on public.site_letters;
create policy "owner reads own letters" on public.site_letters for select to authenticated using (public.cvcms_owns_site(site_id));
drop policy if exists "owner saves up to 20 letters" on public.site_letters;
create policy "owner saves up to 20 letters" on public.site_letters for insert to authenticated
  with check (public.cvcms_letters_ok(site_id, true));
-- A package that lost letters keeps reading and deleting them, but can't change them.
drop policy if exists "owner edits own letters" on public.site_letters;
create policy "owner edits own letters" on public.site_letters for update to authenticated
  using (public.cvcms_owns_site(site_id)) with check (public.cvcms_letters_ok(site_id, false));
drop policy if exists "owner deletes own letters" on public.site_letters;
create policy "owner deletes own letters" on public.site_letters for delete to authenticated using (public.cvcms_owns_site(site_id));
-- Once: every paid package gets letters (the operator can switch it off per package in the admin panel afterwards).
do $$ begin
  if not exists (select 1 from public.cvcms_migrations where name = 'v42-letters') then
    update public.plan_catalog set features = features || '{"letters": true}' where kind <> 'trial';
    insert into public.cvcms_migrations (name) values ('v42-letters');
  end if;
end $$;

-- ---------- v43: four resume ATS CV templates (ats-modern, ats-harvard, ats-pro, ats-compact) ----------
-- Pro lists no CV templates (= all), so it has them already. Once: every package that had all 12 CV templates
-- before (Lite) gets them too; Trial and Starter keep their 3. The operator can change any list afterwards.
do $$
declare
  old constant jsonb := '["ats", "modern", "sidebar", "dark", "creative", "elegant", "compact", "executive", "timeline", "swiss", "bold", "academic"]';
  ats constant jsonb := '["ats-modern", "ats-harvard", "ats-pro", "ats-compact"]';
begin
  if not exists (select 1 from public.cvcms_migrations where name = 'v43-ats-cv') then
    update public.plan_catalog set features = jsonb_set(features, '{cv_templates}', (features -> 'cv_templates') || ats)
     where jsonb_typeof(features -> 'cv_templates') = 'array' and (features -> 'cv_templates') @> old
       and not (features -> 'cv_templates') ?| array['ats-modern', 'ats-harvard', 'ats-pro', 'ats-compact'];
    insert into public.cvcms_migrations (name) values ('v43-ats-cv');
  end if;
end $$;

create or replace function public.cvcms_saas_version() returns int language sql immutable as $$ select 44 $$;
grant execute on function public.cvcms_saas_version() to anon, authenticated;
