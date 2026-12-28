-- Tenant isolation tests for supabase/saas/schema.sql. Run with scripts/test-saas-db.sh (psql, ON_ERROR_STOP).
-- Two owners (Andi = A, Budi = B) and anonymous visitors. Every check raises on failure.

create function t_ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAIL: %', msg; end if;
  raise notice 'ok - %', msg;
end $$;
grant execute on function t_ok(boolean, text) to public;

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'andi@contoh.com'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'budi@contoh.com');
insert into auth.users (id, email, raw_app_meta_data) values ('cccccccc-0000-0000-0000-000000000003', 'op@contoh.com', '{"role": "operator"}');

-- v25: the package line-up after the schema runs.
select t_ok((select price = 50000 and months = 6 and kind = 'pro' and features ->> 'domain' = 'false' and sort = 2 from public.plan_catalog where id = 'lite'),
  'v31: Lite is Rp50.000 for 6 months, without its own domain');
select t_ok((select price = 100000 and months = 12 and features ->> 'domain' = 'true' and sort = 3 from public.plan_catalog where id = 'pro'),
  'v25: Pro is Rp100.000 for 12 months, with its own domain');
select t_ok((select name = 'Trial' and days = 15 and months is null from public.plan_catalog where id = 'trial'), 'v32: the base package is the 15-day Trial');
select t_ok((select array_agg(id) from public.plan_catalog where featured) = array['pro'], 'v32: Pro is the highlighted card');
select t_ok((select description like '%domain .my.id%' from public.plan_catalog where kind = 'pro' and name = 'Pro'), 'v29: Pro''s description says .my.id');
select t_ok((select kind = 'pro' and price = 25000 and months = 3 and active and sort = 1
                    and features - 'ai_quota' - 'letters' = (select features - 'ai_quota' - 'letters' from public.plan_catalog where id = 'trial')
               from public.plan_catalog where id = 'starter'), 'v31: Starter is Rp25.000 for 3 months with the basic features (v42: plus letters)');
select t_ok((select array_agg(p.features ->> 'ai_quota' || '/' || (p.features ->> 'ai_per') order by p.sort) from public.plan_catalog p where p.kind in ('trial', 'pro'))
            = array['1/month', '3/month', '6/month', '10/month'], 'v34: AI per month: Trial 1, Starter 3, Lite 6, Pro 10');
select t_ok((select bool_and(features ->> 'ai_quota' = '30' and features ->> 'ai_per' = 'day') from public.plan_catalog where kind in ('agency', 'institution')),
  'v34: Agency and Institution keep 30 a day');
select t_ok((select array_agg(name order by sort) from public.plan_catalog where kind = 'pro') = array['Starter', 'Lite', 'Pro'], 'v27: Starter, Lite, Pro in that order');

-- ---------- Creating sites ----------
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
insert into public.sites (slug) values ('andi');
select t_ok((select owner_id from public.sites where slug = 'andi') = auth.uid(), 'A creates a site; owner_id defaults to A');

do $$ begin
  insert into public.sites (slug) values ('andi-kedua');
  raise exception 'FAIL: second site allowed';
exception when insufficient_privilege then raise notice 'ok - A cannot create a second site';
end $$;

select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}', false);
do $$ begin
  insert into public.sites (slug) values ('admin');
  raise exception 'FAIL: reserved slug allowed';
exception when check_violation then raise notice 'ok - reserved slug "admin" rejected';
end $$;
do $$ begin
  insert into public.sites (slug) values ('Budi Santoso');
  raise exception 'FAIL: invalid slug allowed';
exception when check_violation then raise notice 'ok - slug with capitals/spaces rejected';
end $$;
do $$ begin
  insert into public.sites (slug, owner_id) values ('budi', 'aaaaaaaa-0000-0000-0000-000000000001');
  raise exception 'FAIL: owner_id could be set';
exception when insufficient_privilege then raise notice 'ok - B cannot create a site owned by A';
end $$;
do $$ begin
  insert into public.sites (slug, plan) values ('budi', 'pro');
  raise exception 'FAIL: plan could be set';
exception when insufficient_privilege then raise notice 'ok - B cannot pick a paid plan on insert';
end $$;
insert into public.sites (slug) values ('budi');

reset role;
select set_config('t.site_a', (select id::text from public.sites where slug = 'andi'), false);
select set_config('t.site_b', (select id::text from public.sites where slug = 'budi'), false);

-- ---------- Reading and editing ----------
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
select t_ok((select count(*) from public.sites) = 1, 'A sees only their own site');
with u as (update public.sites set draft = '{"hack":true}' where id = current_setting('t.site_b')::uuid returning 1)
select t_ok((select count(*) from u) = 0, 'A cannot edit B''s draft');
with u as (delete from public.sites where id = current_setting('t.site_b')::uuid returning 1)
select t_ok((select count(*) from u) = 0, 'A cannot delete B''s site');

do $$ begin
  update public.sites set plan = 'pro' where slug = 'andi';
  raise exception 'FAIL: plan editable';
exception when insufficient_privilege then raise notice 'ok - A cannot upgrade their own plan';
end $$;
do $$ begin
  update public.sites set status = 'active', custom_domain = 'andi.my.id' where slug = 'andi';
  raise exception 'FAIL: status/domain editable';
exception when insufficient_privilege then raise notice 'ok - A cannot change status or custom domain';
end $$;
do $$ begin
  update public.sites set published = '{"x":1}' where slug = 'andi';
  raise exception 'FAIL: published editable directly';
exception when insufficient_privilege then raise notice 'ok - A cannot write published directly (must use publish_site)';
end $$;
do $$ begin
  update public.sites set owner_id = 'bbbbbbbb-0000-0000-0000-000000000002' where slug = 'andi';
  raise exception 'FAIL: owner_id editable';
exception when insufficient_privilege then raise notice 'ok - A cannot hand the site to someone else';
end $$;

update public.sites set draft = '{"profile":{"name":"Andi"},"v":1}' where slug = 'andi';
select t_ok((select draft ->> 'v' from public.sites where slug = 'andi') = '1', 'A edits their own draft');

-- ---------- Publishing and public reads ----------
reset role;
set role anon;
select set_config('request.jwt.claims', '', false);
do $$ begin
  perform 1 from public.sites;
  raise exception 'FAIL: anon can select sites';
exception when insufficient_privilege then raise notice 'ok - visitors cannot read the sites table';
end $$;
select t_ok((select count(*) from public.get_public_site('andi')) = 0, 'unpublished site is not public');

reset role;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}', false);
do $$ begin
  perform public.publish_site(current_setting('t.site_a')::uuid);
  raise exception 'FAIL: B published A';
exception when insufficient_privilege then raise notice 'ok - B cannot publish A''s site';
end $$;

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
select public.publish_site(current_setting('t.site_a')::uuid);
select t_ok((select updated_at <= published_at from public.sites where slug = 'andi'), 'publishing leaves no "unpublished changes"');
update public.sites set draft = '{"profile":{"name":"Andi"},"v":2}' where slug = 'andi';
select t_ok((select updated_at > published_at from public.sites where slug = 'andi'), 'editing the draft marks unpublished changes');

reset role;
set role anon;
select set_config('request.jwt.claims', '', false);
select t_ok((select data ->> 'v' from public.get_public_site('andi')) = '1', 'visitors see the published version, not the draft');
select t_ok((select count(*) from public.get_public_site('ANDI')) = 1, 'slug lookup ignores case');
select t_ok((select count(*) from public.get_public_site('budi')) = 0, 'B (never published) is not public');

-- ---------- Revisions ----------
reset role;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
select t_ok((select first_published_at is not null from public.sites where slug = 'andi'), 'v37: the first publish is recorded');
reset role;
update public.sites set first_published_at = '2026-01-01' where slug = 'andi';
set role authenticated;
select public.publish_site(current_setting('t.site_a')::uuid);
select t_ok((select first_published_at = '2026-01-01' from public.sites where slug = 'andi'), 'v37: publishing again keeps the first publish date');
select t_ok((select count(*) from public.site_revisions) = 1 and (select data ->> 'v' from public.site_revisions) = '1',
  'publishing again keeps the previous version as a revision');
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}', false);
select t_ok((select count(*) from public.site_revisions) = 0, 'B cannot see A''s revisions');

-- ---------- Messages ----------
reset role;
set role anon;
select set_config('request.jwt.claims', '', false);
insert into public.site_messages (site_id, name, email, message) values (current_setting('t.site_b')::uuid, 'Tamu', 'tamu@contoh.com', 'Halo Budi');
select t_ok(true, 'visitor sends a message to B');
do $$ begin
  insert into public.site_messages (site_id, name, email, message, read) values (current_setting('t.site_b')::uuid, 'X', 'x@x.co', 'x', true);
  raise exception 'FAIL: visitor set read';
exception when insufficient_privilege then raise notice 'ok - visitor cannot set read';
end $$;
do $$ begin
  insert into public.site_messages (site_id, name, email, message) values ('00000000-0000-0000-0000-000000000000', 'X', 'x@x.co', 'x');
  raise exception 'FAIL: message to unknown site';
exception when insufficient_privilege then raise notice 'ok - message to an unknown site rejected';
end $$;
do $$ begin
  perform 1 from public.site_messages;
  raise exception 'FAIL: visitor reads messages';
exception when insufficient_privilege then raise notice 'ok - visitors cannot read messages';
end $$;

reset role;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
select t_ok((select count(*) from public.site_messages) = 0, 'A cannot read B''s messages');
with u as (update public.site_messages set read = true returning 1) select t_ok((select count(*) from u) = 0, 'A cannot mark B''s messages read');
with u as (delete from public.site_messages returning 1) select t_ok((select count(*) from u) = 0, 'A cannot delete B''s messages');
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}', false);
select t_ok((select count(*) from public.site_messages) = 1, 'B reads their own message');
with u as (update public.site_messages set read = true returning 1) select t_ok((select count(*) from u) = 1, 'B marks their message read');

-- ---------- Visits ----------
reset role;
set role anon;
select set_config('request.jwt.claims', '', false);
select public.track_visit(current_setting('t.site_b')::uuid);
select public.track_visit(current_setting('t.site_b')::uuid);
select public.track_visit('00000000-0000-0000-0000-000000000000');
reset role;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
select t_ok((select count(*) from public.site_visits) = 0, 'A cannot read B''s visits');
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}', false);
select t_ok((select sum(count) from public.site_visits) = 2, 'B sees 2 visits; unknown site ids are ignored');

-- ---------- Storage ----------
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
insert into storage.objects (bucket_id, name) values ('media', current_setting('t.site_a') || '/portfolio/a.jpg');
select t_ok(true, 'A uploads into their own folder');
do $$ begin
  insert into storage.objects (bucket_id, name) values ('media', current_setting('t.site_b') || '/portfolio/evil.jpg');
  raise exception 'FAIL: A wrote into B''s folder';
exception when insufficient_privilege then raise notice 'ok - A cannot upload into B''s folder';
end $$;
do $$ begin
  insert into storage.objects (bucket_id, name) values ('media', 'portfolio/legacy.jpg');
  raise exception 'FAIL: unprefixed path allowed';
exception when insufficient_privilege then raise notice 'ok - paths outside a site folder are rejected';
end $$;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}', false);
insert into storage.objects (bucket_id, name) values ('media', current_setting('t.site_b') || '/cv/b.pdf');
select t_ok((select count(*) from storage.objects) = 1, 'B lists only their own files');
with u as (delete from storage.objects where name like current_setting('t.site_a') || '/%' returning 1)
select t_ok((select count(*) from u) = 0, 'B cannot delete A''s files');
with u as (update storage.objects set name = current_setting('t.site_b') || '/x.jpg' where name like current_setting('t.site_a') || '/%' returning 1)
select t_ok((select count(*) from u) = 0, 'B cannot move A''s files');

-- ---------- Custom domains (set by the server function with the service key) ----------
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
do $$ begin
  update public.sites set domain_verified_at = now() where slug = 'andi';
  raise exception 'FAIL: owner verified their own domain';
exception when insufficient_privilege then raise notice 'ok - A cannot mark a domain as verified';
end $$;
reset role;
update public.sites set custom_domain = 'andi.my.id' where slug = 'andi';
set role anon;
select set_config('request.jwt.claims', '', false);
select t_ok((select count(*) from public.get_public_site('andi.my.id')) = 0, 'unverified custom domain does not serve the site');
reset role;
update public.sites set domain_verified_at = now() where slug = 'andi';
set role anon;
select t_ok((select count(*) from public.get_public_site('andi.my.id')) = 0, 'verified domain on the free plan does not serve the site');
reset role;
update public.sites set plan = 'pro', pro_until = now() + interval '1 day' where slug = 'andi';
set role anon;
select t_ok((select count(*) from public.get_public_site('andi.my.id')) = 1, 'verified custom domain resolves to the site on Pro');
select t_ok((select data ->> '_domain' from public.get_public_site('andi')) = 'andi.my.id', 'public data names the active domain (canonical URL)');
select t_ok((select domain from public.sitemap_sites() where slug = 'andi') = 'andi.my.id'
  and not exists (select 1 from public.sitemap_sites() where slug = 'budi'), 'sitemap lists published sites only, with their active domain');
reset role;
update public.sites set custom_domain = 'cv.andi.my.id' where slug = 'andi';
select t_ok((select domain_verified_at is null from public.sites where slug = 'andi'), 'changing the domain clears its verification');
update public.sites set custom_domain = 'andi.my.id', domain_verified_at = now() where slug = 'andi';
select t_ok((select domain_verified_at is null from public.sites where slug = 'andi'), 'domain change and verification cannot happen in one update');
update public.sites set domain_verified_at = now() where slug = 'andi';

-- ---------- Reserved slugs ----------
reset role;
select t_ok(public.cvcms_slug_reserved('kawancv') and public.cvcms_slug_reserved('bca')
  and public.cvcms_slug_reserved('slot88') and public.cvcms_slug_reserved('situs-judi-online'),
  'brand, bank and gambling slugs are reserved');
select t_ok(not public.cvcms_slug_reserved('andi-pratama') and not public.cvcms_slug_reserved('dana-putri'),
  'ordinary names are not reserved');

-- ---------- Rate limits (contact form and reports) ----------
reset role;
delete from public.cvcms_hits;
set role anon;
select set_config('request.headers', '{"x-forwarded-for":"1.1.1.1, 10.0.0.1"}', false);
do $$ begin
  for i in 1..5 loop
    insert into public.site_messages (site_id, name, email, message) values (current_setting('t.site_b')::uuid, 'X', 'x@x.co', 'pesan ' || i);
  end loop;
  raise notice 'ok - one visitor can send 5 messages';
end $$;
do $$ begin
  insert into public.site_messages (site_id, name, email, message) values (current_setting('t.site_b')::uuid, 'X', 'x@x.co', 'pesan 6');
  raise exception 'FAIL: 6th message from one IP within 10 minutes allowed';
exception when raise_exception then raise notice 'ok - 6th message from the same IP is refused';
end $$;
select set_config('request.headers', '{"x-forwarded-for":"2.2.2.2"}', false);
insert into public.site_messages (site_id, name, email, message) values (current_setting('t.site_b')::uuid, 'Y', 'y@y.co', 'dari IP lain');
select t_ok(true, 'another IP can still send');
select set_config('request.headers', '{"cf-connecting-ip":"3.3.3.3","x-forwarded-for":"1.1.1.1"}', false);
insert into public.site_messages (site_id, name, email, message) values (current_setting('t.site_b')::uuid, 'Z', 'z@z.co', 'cf ip wins');
select t_ok(true, 'cf-connecting-ip is preferred over a forged x-forwarded-for');
do $$
declare sent int := 0;
begin
  for i in 10..40 loop
    perform set_config('request.headers', json_build_object('x-forwarded-for', '9.9.9.' || i)::text, false);
    begin
      insert into public.site_messages (site_id, name, email, message) values (current_setting('t.site_b')::uuid, 'Q', 'q@q.co', 'flood');
      sent := sent + 1;
    exception when raise_exception then null;
    end;
  end loop;
  if sent <> 13 then raise exception 'FAIL: per-site cap let % through (want 13 = 20 - 7)', sent; end if;
  raise notice 'ok - a site accepts at most 20 messages per hour, whatever the IPs';
end $$;
do $$ begin
  perform 1 from public.cvcms_hits;
  raise exception 'FAIL: visitors can read hits';
exception when insufficient_privilege then raise notice 'ok - visitors cannot read the hit log';
end $$;
reset role;
select t_ok((select bool_and(ip_hash ~ '^[0-9a-f]{32}$') from public.cvcms_hits), 'IPs are stored only as hashes');
delete from public.cvcms_hits;

-- ---------- Abuse reports ----------
set role anon;
select set_config('request.headers', '{"x-forwarded-for":"4.4.4.4"}', false);
insert into public.site_reports (site_id, reason, details) values (current_setting('t.site_b')::uuid, 'phishing', 'minta password');
select t_ok(true, 'a visitor can report a site');
do $$ begin
  insert into public.site_reports (site_id, reason, resolved) values (current_setting('t.site_b')::uuid, 'spam', true);
  raise exception 'FAIL: reporter could set resolved';
exception when insufficient_privilege then raise notice 'ok - a reporter cannot mark a report resolved';
end $$;
do $$ begin
  perform 1 from public.site_reports;
  raise exception 'FAIL: visitors can read reports';
exception when insufficient_privilege then raise notice 'ok - visitors cannot read reports';
end $$;
do $$ begin
  for i in 1..3 loop
    insert into public.site_reports (site_id, reason) values (current_setting('t.site_b')::uuid, 'spam');
  end loop;
  raise exception 'FAIL: report flood allowed';
exception when raise_exception then raise notice 'ok - reports are rate limited too';
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}', false);
do $$ begin
  perform 1 from public.site_reports;
  raise exception 'FAIL: owner can read reports about their site';
exception when insufficient_privilege then raise notice 'ok - site owners cannot read reports';
end $$;

-- ---------- Operator panel ----------
do $$ begin
  perform public.admin_sites();
  raise exception 'FAIL: ordinary user listed all accounts';
exception when insufficient_privilege then raise notice 'ok - ordinary users cannot use operator functions';
end $$;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","user_metadata":{"role":"operator"}}', false);
do $$ begin
  perform public.admin_set_site_status(current_setting('t.site_a')::uuid, 'suspended');
  raise exception 'FAIL: user_metadata made someone operator';
exception when insufficient_privilege then raise notice 'ok - self-editable user_metadata does not grant operator';
end $$;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","app_metadata":{"role":"operator"}}', false);
select t_ok((select count(*) from public.admin_sites()) = 3, 'operator lists every account (the operator''s own too)');
select t_ok((select email from public.admin_sites('budi')) = 'budi@contoh.com', 'operator searches by slug');
select t_ok((select open_reports from public.admin_sites('budi')) = 1, 'account list shows open reports');
select t_ok((select reason from public.admin_reports()) = 'phishing', 'operator reads reports');
select public.admin_set_site_status(current_setting('t.site_b')::uuid, 'suspended');
select t_ok((select status from public.admin_sites('budi')) = 'suspended', 'operator suspends a site');
select public.admin_set_site_status(current_setting('t.site_b')::uuid, 'active');
select public.admin_resolve_report((select id from public.admin_reports()));
select t_ok((select count(*) from public.admin_reports()) = 0, 'operator resolves a report');
reset role;
select set_config('request.headers', '', false);

-- ---------- Plans: free limits, trial, payments ----------
reset role;
-- Budi (free) with a Pro-only draft
update public.sites set draft = '{"template":"legal","settings":{"cvTemplate":"ats","bilingual":true},"portfolio":[1,2,3,4,5,6,7]}' where slug = 'budi';
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}', false);
do $$ begin
  perform public.publish_site(current_setting('t.site_b')::uuid);
  raise exception 'FAIL: free plan published Pro features';
exception when raise_exception then
  if sqlerrm not like '%templat situs ini%dua bahasa%' then raise exception 'FAIL: unclear message: %', sqlerrm; end if;
  raise notice 'ok - free plan cannot publish Pro features, and says which';
end $$;
do $$ begin
  update public.sites set plan = 'pro' where id = current_setting('t.site_b')::uuid;
  raise exception 'FAIL: owner set own plan';
exception when insufficient_privilege then raise notice 'ok - owners cannot change their plan';
end $$;
do $$ begin
  update public.sites set pro_until = now() + interval '10 years' where id = current_setting('t.site_b')::uuid;
  raise exception 'FAIL: owner set own pro_until';
exception when insufficient_privilege then raise notice 'ok - owners cannot extend Pro themselves';
end $$;
do $$ begin
  update public.sites set trial_until = now() + interval '10 years' where id = current_setting('t.site_b')::uuid;
  raise exception 'FAIL: owner extended own trial';
exception when insufficient_privilege then raise notice 'ok - owners cannot extend their trial';
end $$;
select t_ok((select trial_until between now() + interval '14 days' and now() + interval '16 days' from public.sites where slug = 'budi'),
  'a new site gets a 15-day trial (v31)');
reset role;
update public.sites set plan = 'pro', pro_until = now() + interval '1 month' where slug = 'budi';
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}', false);
select t_ok(public.publish_site(current_setting('t.site_b')::uuid) is not null, 'Pro publishes Pro features');

-- Pro ends: the published Pro content is shown with free features only
reset role;
update public.sites set pro_until = now() - interval '1 minute' where slug = 'budi';
set role anon;
select t_ok((select data ->> 'template' from public.get_public_site('budi')) = 'developer'
  and (select data #>> '{settings,bilingual}' from public.get_public_site('budi')) = 'false'
  and (select jsonb_array_length(data -> 'portfolio') from public.get_public_site('budi')) = 6,
  'expired Pro: public site falls back to free features');
reset role;
select t_ok((select published ->> 'template' from public.sites where slug = 'budi') = 'legal', 'expired Pro: nothing is deleted');

-- Stats: free sees 7 days
insert into public.site_visits (site_id, day, count) values
  (current_setting('t.site_b')::uuid, current_date - 30, 5), (current_setting('t.site_b')::uuid, current_date - 2, 3)
  on conflict do nothing;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}', false);
select t_ok((select count(*) from public.site_visits where day < current_date - 7) = 0, 'free plan sees only the last 7 days of stats');
reset role;
update public.sites set pro_until = now() + interval '1 day' where slug = 'budi';
set role authenticated;
select t_ok((select count(*) from public.site_visits where day = current_date - 30) = 1, 'Pro sees older stats');

-- Payments
reset role;
update public.sites set plan = 'free', pro_until = null where slug = 'budi';
insert into public.payments (order_id, site_id, period, amount) values ('kcv-1', current_setting('t.site_b')::uuid, 'month', 29000);
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}', false);
select t_ok((select status from public.payments) = 'pending', 'owner sees own payment');
do $$ begin
  perform raw from public.payments;
  raise exception 'FAIL: raw payload readable';
exception when insufficient_privilege then raise notice 'ok - raw gateway payload is not readable';
end $$;
do $$ begin
  perform public.cvcms_apply_payment('kcv-1', 'paid', 29000, '{}');
  raise exception 'FAIL: user applied a payment';
exception when insufficient_privilege then raise notice 'ok - users cannot mark payments paid';
end $$;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
select t_ok((select count(*) from public.payments) = 0, 'A cannot see B''s payments');
reset role;
select t_ok(public.cvcms_apply_payment('kcv-1', 'paid', 1000, '{}') = 'amount_mismatch', 'wrong amount is not applied');
select t_ok(public.cvcms_apply_payment('kcv-1', 'paid', 29000, '{}') = 'paid', 'payment applied');
select t_ok((select plan = 'pro' and pro_until between now() + interval '27 days' and now() + interval '32 days' from public.sites where slug = 'budi'),
  'paid month gives a month of Pro');
select t_ok(public.cvcms_apply_payment('kcv-1', 'paid', 29000, '{}') = 'already_paid', 'a repeated notification is not applied twice');
insert into public.payments (order_id, site_id, period, amount) values ('kcv-2', current_setting('t.site_b')::uuid, 'year', 249000);
select public.cvcms_apply_payment('kcv-2', 'paid', 249000, '{}');
select t_ok((select pro_until > now() + interval '1 year 27 days' from public.sites where slug = 'budi'), 'renewal extends from the current end');
select t_ok(public.cvcms_apply_payment('kcv-2', 'expired', 249000, '{}') = 'already_paid', 'a late expiry cannot undo a payment');

-- ---------- Events and AI quota ----------
reset role;
update public.sites set plan = 'free', pro_until = null where slug = 'budi';
set role anon;
select public.track_event(current_setting('t.site_b')::uuid, 'cv');
select public.track_event(current_setting('t.site_b')::uuid, 'cv');
select public.track_event(current_setting('t.site_b')::uuid, 'source', 'LinkedIn.com');
select public.track_event(current_setting('t.site_b')::uuid, 'hack', 'x');
reset role;
select t_ok((select count from public.site_events where kind = 'cv') = 2, 'visitors count CV downloads');
select t_ok((select source from public.site_events where kind = 'source') = 'linkedin.com', 'sources are stored lowercased');
select t_ok((select count(*) from public.site_events where kind = 'hack') = 0, 'unknown event kinds are ignored');
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}', false);
select t_ok((select count(*) from public.site_events where kind = 'cv') = 1, 'owner reads CV clicks');
select t_ok((select count(*) from public.site_events where kind = 'source') = 0, 'visit sources are hidden on the free plan');
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
select t_ok((select count(*) from public.site_events) = 0, 'A cannot read B''s events');
reset role;
update public.sites set plan = 'pro', pro_until = now() + interval '1 day' where slug = 'budi';
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}', false);
select t_ok((select count(*) from public.site_events where kind = 'source') = 1, 'Pro sees visit sources');
do $$ begin
  perform public.cvcms_ai_take(current_setting('t.site_b')::uuid, 100);
  raise exception 'FAIL: user took AI quota directly';
exception when insufficient_privilege then raise notice 'ok - users cannot touch the AI quota';
end $$;
reset role;
select t_ok(public.cvcms_ai_take(current_setting('t.site_b')::uuid, 2) and public.cvcms_ai_take(current_setting('t.site_b')::uuid, 2)
  and not public.cvcms_ai_take(current_setting('t.site_b')::uuid, 2), 'AI quota stops at the daily limit');
select t_ok((select count from public.ai_usage) = 2, 'refused requests do not grow the counter');
-- v21: the trial's quota follows the account (a re-created site starts from what was used), and failures are given back.
update public.sites set plan = 'free', pro_until = null where slug = 'budi';
delete from public.ai_usage where site_id = current_setting('t.site_b')::uuid;
select t_ok(public.cvcms_ai_take(current_setting('t.site_b')::uuid, 2, true) and public.cvcms_ai_take(current_setting('t.site_b')::uuid, 2, true)
  and not public.cvcms_ai_take(current_setting('t.site_b')::uuid, 2, true), 'trial quota used up');
delete from public.ai_usage where site_id = current_setting('t.site_b')::uuid; -- what deleting the site does
select t_ok(not public.cvcms_ai_take(current_setting('t.site_b')::uuid, 2, true), 'a re-created site does not reset the trial''s AI quota');
select public.cvcms_ai_refund(current_setting('t.site_b')::uuid);
select t_ok(public.cvcms_ai_take(current_setting('t.site_b')::uuid, 2, true), 'a failed AI request is given back');
update public.sites set plan = 'pro', pro_until = now() + interval '1 day' where slug = 'budi';

-- ---------- Showcase gallery ----------
reset role;
update public.sites set showcase = false, showcase_ok = false;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
update public.sites set showcase = true where slug = 'andi';
do $$ begin
  update public.sites set showcase_ok = true where slug = 'andi';
  raise exception 'FAIL: owner approved own showcase';
exception when insufficient_privilege then raise notice 'ok - owners cannot approve their own showcase';
end $$;
set role anon;
select t_ok((select count(*) from public.list_showcase()) = 0, 'opt-in alone does not show the site');
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","app_metadata":{"role":"operator"}}', false);
select t_ok((select count(*) from public.admin_showcase() where slug = 'andi' and not approved) = 1, 'operator sees the request');
select public.admin_set_showcase(current_setting('t.site_a')::uuid, true);
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}', false);
do $$ begin
  perform public.admin_set_showcase(current_setting('t.site_b')::uuid, true);
  raise exception 'FAIL: user approved a showcase';
exception when insufficient_privilege then raise notice 'ok - only operators approve showcase';
end $$;
set role anon;
select t_ok((select count(*) from public.list_showcase() where slug = 'andi') = 1, 'approved site is in the gallery');

-- v21: testers. Only an operator sets the role; a tester's site leaves the gallery, sitemap and business figures.
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}', false);
do $$ begin
  perform public.admin_set_role('bbbbbbbb-0000-0000-0000-000000000002', 'tester');
  raise exception 'FAIL: user made themselves a tester';
exception when insufficient_privilege then raise notice 'ok - only operators set roles';
end $$;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","app_metadata":{"role":"operator"}}', false);
do $$ begin
  perform public.admin_metrics();
  raise exception 'FAIL: an operator claim without the account role passed';
exception when insufficient_privilege then raise notice 'ok - an operator token is not enough once the account is no operator';
end $$;
select t_ok(public.my_role() = '', 'an ordinary user has no role');
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","app_metadata":{"role":"operator"}}', false);
do $$ begin
  perform public.admin_set_role('cccccccc-0000-0000-0000-000000000003', 'user');
  raise exception 'FAIL: changed an operator''s role from the panel';
exception when sqlstate 'P0001' then raise notice 'ok - the admin role is not changed from the panel';
end $$;
do $$ begin
  perform public.admin_set_role('aaaaaaaa-0000-0000-0000-000000000001', 'operator');
  raise exception 'FAIL: made someone an operator from the panel';
exception when sqlstate 'P0001' then raise notice 'ok - nobody becomes an operator from the panel';
end $$;
select t_ok((select users from public.admin_metrics()) is not null, 'metrics before');
create temp table t_m as select * from public.admin_metrics();
select public.admin_set_role('aaaaaaaa-0000-0000-0000-000000000001', 'tester');
select t_ok((select role from public.admin_users('andi')) = 'tester', 'operator makes an account a tester');
select t_ok((select users = (select users from t_m) - 1 and sites = (select sites from t_m) - 1 from public.admin_metrics()),
  'testers and their sites are not counted in business figures');
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
select t_ok(public.my_role() = 'tester', 'a tester reads their role');
select t_ok(not public.cvcms_flag_on('missing-flag'), 'an unknown flag is off');
set role anon;
select t_ok((select count(*) from public.list_showcase() where slug = 'andi') = 0
  and not exists (select 1 from public.sitemap_sites() where slug = 'andi'), 'a tester''s site is out of the gallery and sitemap');
select t_ok((select count(*) from public.feature_flags) >= 1, 'visitors read which features are released');
do $$ begin
  update public.feature_flags set status = 'all';
  raise exception 'FAIL: anon changed a feature flag';
exception when insufficient_privilege then raise notice 'ok - visitors cannot change feature flags';
end $$;
set role authenticated;
reset role;
insert into public.feature_flags (key, name, status) values ('t-beta', 'Uji', 'testers');
set role authenticated;
select t_ok(public.cvcms_flag_on('t-beta'), 'a feature for testers is on for a tester');
do $$ begin
  perform public.admin_set_flag('t-beta', 'all');
  raise exception 'FAIL: user released a feature';
exception when insufficient_privilege then raise notice 'ok - only operators release features';
end $$;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}', false);
select t_ok(not public.cvcms_flag_on('t-beta'), 'a feature for testers is off for an ordinary user');
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","app_metadata":{"role":"operator"}}', false);
select public.admin_set_flag('t-beta', 'all');
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}', false);
select t_ok(public.cvcms_flag_on('t-beta'), 'a released feature is on for everyone');
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","app_metadata":{"role":"operator"}}', false);
do $$ begin
  perform public.admin_grant_package('bbbbbbbb-0000-0000-0000-000000000002', 'agency');
  raise exception 'FAIL: gave a paying user a free package';
exception when sqlstate 'P0001' then raise notice 'ok - free packages are for testers only';
end $$;
reset role;
create temp table t_andi as select plan, pro_until, package from public.sites where slug = 'andi';
set role authenticated;
select public.admin_grant_package('aaaaaaaa-0000-0000-0000-000000000001', 'agency');
reset role;
select t_ok((select plan = 'business' from public.sites where slug = 'andi')
  and (select max_sites = 10 and kind = 'agency' from public.agencies where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  'a tester gets a package without paying');
set role authenticated;
select public.admin_grant_package('aaaaaaaa-0000-0000-0000-000000000001', null);
reset role;
select t_ok((select plan = 'free' from public.sites where slug = 'andi')
  and not exists (select 1 from public.agencies where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'), 'the package is taken back');
set role authenticated;
select public.admin_grant_package('aaaaaaaa-0000-0000-0000-000000000001', 'agency');
select public.admin_set_role('aaaaaaaa-0000-0000-0000-000000000001', 'user');
select t_ok((select role from public.admin_users('andi')) = '', 'a tester becomes an ordinary user again');
reset role;
select t_ok(not exists (select 1 from public.agencies where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  'and loses the package given for testing');
set role authenticated;
reset role;
update public.sites s set plan = t.plan, pro_until = t.pro_until, package = t.package from t_andi t where s.slug = 'andi';
delete from public.feature_flags where key = 't-beta';
set role anon;
select t_ok((select count(*) from public.list_showcase() where slug = 'andi') = 1, 'back in the gallery');

-- ---------- Suspension (operator action) ----------

reset role;
update public.sites set status = 'suspended' where slug = 'andi';
set role anon;
select t_ok((select count(*) from public.get_public_site('andi')) = 0, 'suspended site is hidden');
select t_ok((select count(*) from public.list_showcase()) = 0, 'suspended site leaves the gallery');
do $$ begin
  insert into public.site_messages (site_id, name, email, message) values (current_setting('t.site_a')::uuid, 'X', 'x@x.co', 'x');
  raise exception 'FAIL: message to suspended site';
exception when insufficient_privilege then raise notice 'ok - suspended site receives no messages';
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
do $$ begin
  perform public.publish_site(current_setting('t.site_a')::uuid);
  raise exception 'FAIL: suspended site published';
exception when insufficient_privilege then raise notice 'ok - suspended owner cannot publish';
end $$;

-- ---------- Server (service_role) access, as used by api/* and scripts/create-accounts.mjs ----------
set role service_role;
select t_ok((select count(*) from public.sites) >= 1, 'server reads every site');
update public.sites set plan = plan where slug = 'andi';
insert into public.payments (order_id, site_id, period, amount) select 'kcv-srv', id, 'month', 29000 from public.sites where slug = 'andi';
delete from public.payments where order_id = 'kcv-srv';
select t_ok((select count(*) from public.ai_usage) >= 0 and (select count(*) from public.site_editors) >= 0, 'server reads AI quota and editors');
insert into public.agencies (user_id, until) values ('aaaaaaaa-0000-0000-0000-000000000001', now()) on conflict (user_id) do update set until = excluded.until;
delete from public.agencies where user_id = 'aaaaaaaa-0000-0000-0000-000000000001';
reset role;

-- ---------- Agency plan and client editors ----------
reset role;
insert into auth.users (id, email) values
  ('dddddddd-0000-0000-0000-000000000004', 'dewi@contoh.com'),
  ('eeeeeeee-0000-0000-0000-000000000005', 'eka@agensi.com');
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-0000-0000-0000-000000000005"}', false);
insert into public.sites (slug) values ('eka');
do $$ begin
  insert into public.sites (slug) values ('eka-klien');
  raise exception 'FAIL: second site without agency';
exception when insufficient_privilege then raise notice 'ok - no second site without the Agency plan';
end $$;
do $$ begin
  perform public.create_invite((select id from public.sites where slug = 'eka'));
  raise exception 'FAIL: invite without agency';
exception when raise_exception then raise notice 'ok - inviting clients needs the Agency plan';
end $$;
reset role;
insert into public.payments (order_id, site_id, period, amount) select 'kcv-ag', id, 'agency-month', 149000 from public.sites where slug = 'eka';
select t_ok(public.cvcms_apply_payment('kcv-ag', 'paid', 149000, '{}') = 'paid', 'agency payment applied');
select t_ok((select until between now() + interval '27 days' and now() + interval '32 days' from public.agencies
  where user_id = 'eeeeeeee-0000-0000-0000-000000000005'), 'agency period recorded');
select t_ok((select plan = 'business' and pro_until > now() + interval '27 days' from public.sites where slug = 'eka'), 'agency sites become Pro');
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-0000-0000-0000-000000000005"}', false);
insert into public.sites (slug) values ('eka-klien');
select t_ok((select plan = 'business' and pro_until > now() + interval '27 days' from public.sites where slug = 'eka-klien'), 'new agency site starts Pro');
select set_config('t.site_k', (select id::text from public.sites where slug = 'eka-klien'), false);
select set_config('t.token', public.create_invite(current_setting('t.site_k')::uuid), false);

select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}', false);
do $$ begin
  perform public.create_invite(current_setting('t.site_k')::uuid);
  raise exception 'FAIL: stranger created invite';
exception when insufficient_privilege then raise notice 'ok - only the owner invites';
end $$;

select set_config('request.jwt.claims', '{"sub":"dddddddd-0000-0000-0000-000000000004"}', false);
select t_ok((select count(*) from public.sites) = 0, 'client sees nothing before accepting');
select t_ok(public.accept_invite(current_setting('t.token')) = current_setting('t.site_k')::uuid, 'client accepts the invite');
select t_ok((select count(*) from public.sites) = 1 and (select slug from public.sites) = 'eka-klien', 'client sees only the invited site');
update public.sites set draft = '{"profile":{"name":"Dewi"}}' where slug = 'eka-klien';
select t_ok((select draft #>> '{profile,name}' from public.sites where slug = 'eka-klien') = 'Dewi', 'client edits the draft');
select public.publish_site(current_setting('t.site_k')::uuid);
select t_ok((select count(*) from public.sites where published is not null) = 1, 'client publishes');
delete from public.sites where slug = 'eka-klien';
select t_ok((select count(*) from public.sites) = 1, 'client cannot delete the site');
select t_ok((select count(*) from public.payments) = 0, 'client cannot see the agency''s payments');
select t_ok((select count(*) from public.list_editors(current_setting('t.site_k')::uuid)) = 0, 'client cannot list editors');
do $$ begin
  perform public.create_invite(current_setting('t.site_k')::uuid);
  raise exception 'FAIL: client created invite';
exception when insufficient_privilege then raise notice 'ok - client cannot invite others';
end $$;
do $$ begin
  perform public.accept_invite(current_setting('t.token'));
  raise exception 'FAIL: invite reused';
exception when raise_exception then raise notice 'ok - an invite works once';
end $$;

select set_config('request.jwt.claims', '{"sub":"eeeeeeee-0000-0000-0000-000000000005"}', false);
select t_ok((select email from public.list_editors(current_setting('t.site_k')::uuid)) = 'dewi@contoh.com', 'owner lists editors');
select public.remove_editor(current_setting('t.site_k')::uuid, 'dddddddd-0000-0000-0000-000000000004');
select set_config('request.jwt.claims', '{"sub":"dddddddd-0000-0000-0000-000000000004"}', false);
select t_ok((select count(*) from public.sites) = 0, 'removed editor loses access');
reset role;

-- Institution: bulk sites, white-label, overview, hand-over
reset role;
insert into public.payments (order_id, site_id, period, amount) select 'kcv-inst', id, 'institution-year', 2500000 from public.sites where slug = 'eka';
select t_ok(public.cvcms_apply_payment('kcv-inst', 'paid', 2500000, '{}') = 'paid', 'institution payment applied');
select t_ok((select max_sites = 300 and until > now() + interval '1 year' from public.agencies where user_id = 'eeeeeeee-0000-0000-0000-000000000005'),
  'institution raises the site allowance and extends the period');
select t_ok((select kind from public.agencies where user_id = 'eeeeeeee-0000-0000-0000-000000000005') = 'institution', 'the account remembers it is an institution');
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-0000-0000-0000-000000000005"}', false);
create temp table bulk as select * from public.bulk_create_sites(
  '[{"slug":"siswa-satu","draft":{"profile":{"name":"Satu"}}},{"slug":"siswa-dua"},{"slug":"eka"},{"slug":"Admin"}]');
select t_ok((select count(*) from bulk where error is null and token is not null) = 2, 'bulk import creates sites with invite links');
select t_ok((select error from bulk where slug = 'eka') = 'alamat sudah dipakai' and (select error from bulk where slug = 'admin') = 'alamat tidak valid',
  'bad rows are reported, not fatal');
select t_ok((select draft #>> '{profile,name}' from public.sites where slug = 'siswa-satu') = 'Satu' and
  (select plan from public.sites where slug = 'siswa-dua') = 'business', 'imported sites keep their draft and are Pro');
select t_ok((select count(*) from public.my_sites_overview()) = 4 and (select open_invites from public.my_sites_overview() where slug = 'siswa-satu') = 1,
  'overview lists the institution''s sites and open invites');
update public.agencies set brand_name = 'Career Center Kampus', brand_url = 'https://karier.kampus.ac.id';
do $$ begin
  update public.agencies set brand_url = 'javascript:alert(1)';
  raise exception 'FAIL: unsafe brand link';
exception when check_violation then raise notice 'ok - brand link must be https';
end $$;
do $$ begin
  update public.agencies set until = now() + interval '9 years';
  raise exception 'FAIL: owner extended own agency';
exception when insufficient_privilege then raise notice 'ok - owners cannot extend their own period';
end $$;
select public.publish_site((select id from public.sites where slug = 'siswa-satu'));
set role anon;
select t_ok((select data #>> '{_brand,name}' from public.get_public_site('siswa-satu')) = 'Career Center Kampus', 'public site carries the white-label brand');
select t_ok((select data -> '_brand' from public.get_public_site('andi')) is null, 'other sites have no brand');

-- Student joins, then gets the site handed over
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"dddddddd-0000-0000-0000-000000000004"}', false);
select public.accept_invite((select token from bulk where slug = 'siswa-satu'));
select t_ok(public.site_brand((select site_id from bulk where slug = 'siswa-satu')) = 'Career Center Kampus', 'student sees who manages the site');
do $$ begin
  perform public.transfer_site((select site_id from bulk where slug = 'siswa-satu'), 'dddddddd-0000-0000-0000-000000000004');
  raise exception 'FAIL: editor transferred';
exception when insufficient_privilege then raise notice 'ok - only the owner hands a site over';
end $$;
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-0000-0000-0000-000000000005"}', false);
do $$ begin
  perform public.transfer_site((select site_id from bulk where slug = 'siswa-dua'), 'dddddddd-0000-0000-0000-000000000004');
  raise exception 'FAIL: handed to a non-editor';
exception when raise_exception then raise notice 'ok - a site goes only to one of its editors';
end $$;
select public.transfer_site((select site_id from bulk where slug = 'siswa-satu'), 'dddddddd-0000-0000-0000-000000000004');
select t_ok((select count(*) from public.sites where slug = 'siswa-satu') = 0, 'institution no longer sees the handed-over site');
select set_config('request.jwt.claims', '{"sub":"dddddddd-0000-0000-0000-000000000004"}', false);
select t_ok((select owner_id from public.sites where slug = 'siswa-satu') = auth.uid(), 'the student now owns it');
reset role;

-- ---------- Beta readiness: storage quota, notification opt-out, reminders, metrics ----------
reset role;
update public.sites set plan = 'free', pro_until = null, status = 'active' where slug = 'andi';
insert into storage.objects (bucket_id, name, metadata) values ('media', current_setting('t.site_a') || '/big.mp4', '{"size": 210000000}');
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
select t_ok((select used = 210000000 and quota = 50 * 1048576 from public.storage_usage(current_setting('t.site_a')::uuid)), 'owner sees storage use and quota');
do $$ begin
  insert into storage.objects (bucket_id, name) values ('media', current_setting('t.site_a') || '/more.jpg');
  raise exception 'FAIL: upload over quota';
exception when insufficient_privilege then raise notice 'ok - uploads stop at the free 50 MB quota';
end $$;
reset role;
update public.sites set plan = 'pro', pro_until = now() + interval '12 hours' where slug = 'andi';
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
insert into storage.objects (bucket_id, name) values ('media', current_setting('t.site_a') || '/more.jpg');
select t_ok(true, 'Pro gets the larger quota');
insert into storage.objects (bucket_id, name) values ('media', current_setting('t.site_a') || '/demo.mp4');
select t_ok(true, 'Pro can upload video');
reset role;
delete from storage.objects where name like '%/big.mp4';
update public.sites set plan = 'free', pro_until = null,
  draft = '{"template":"developer","portfolio":[{"file":"https://x/a.jpg"},{"file":"https://x/b.MP4?v=1"}]}' where slug = 'andi';
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
do $$ begin
  insert into storage.objects (bucket_id, name) values ('media', current_setting('t.site_a') || '/clip.webm');
  raise exception 'FAIL: free plan uploaded a video';
exception when insufficient_privilege then raise notice 'ok - free plan cannot upload video';
end $$;
insert into storage.objects (bucket_id, name) values ('media', current_setting('t.site_a') || '/photo.jpg');
select t_ok(true, 'free plan still uploads images');
do $$ begin
  perform public.publish_site(current_setting('t.site_a')::uuid);
  raise exception 'FAIL: free plan published a video';
exception when sqlstate 'P0001' then
  if sqlerrm not like '%video di portofolio%' then raise; end if;
  raise notice 'ok - free plan cannot publish a portfolio video';
end $$;
select t_ok((select jsonb_array_length(public.cvcms_free_content(draft) -> 'portfolio') = 1 from public.sites where slug = 'andi'),
  'expired Pro: video items are hidden from the public site');
reset role;
update public.sites set plan = 'pro', pro_until = now() + interval '12 hours' where slug = 'andi';
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}', false);
select t_ok((select count(*) from public.storage_usage(current_setting('t.site_a')::uuid)) = 0, 'others cannot read a site''s storage use');
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
update public.sites set notify_email = false where slug = 'andi';
select t_ok((select not notify_email from public.sites where slug = 'andi'), 'owner turns off message emails');
do $$ begin
  perform public.cvcms_due_reminders();
  raise exception 'FAIL: user read reminders';
exception when insufficient_privilege then raise notice 'ok - users cannot read the reminder queue';
end $$;
do $$ begin
  perform public.admin_metrics();
  raise exception 'FAIL: user read metrics';
exception when insufficient_privilege then raise notice 'ok - metrics are for operators only';
end $$;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","app_metadata":{"role":"operator"}}', false);
select t_ok((select users >= 4 and sites >= 3 from public.admin_metrics()), 'operator reads metrics');
reset role;
update public.agencies set until = now() + interval '3 days' where user_id = 'eeeeeeee-0000-0000-0000-000000000005';
set role service_role;
select t_ok((select count(*) from public.cvcms_due_reminders() where kind = '1d' and subject = 'andi' and email = 'andi@contoh.com') = 1,
  'Pro ending tomorrow is due for the 1-day reminder');
select t_ok((select count(*) from public.cvcms_due_reminders() where kind = '7d' and key like 'agency:%') = 1, 'agency ending in 3 days is due for the 7-day reminder');
select t_ok((select count(*) from public.cvcms_due_reminders() where subject like 'siswa-%' or subject = 'eka-klien') = 0, 'agency sites get no reminder of their own');
insert into public.reminders_sent (key) select key from public.cvcms_due_reminders();
select t_ok((select count(*) from public.cvcms_due_reminders()) = 0, 'a sent reminder is not sent again');
reset role;

-- ---------- Free-plan limits: monthly AI, 5 revisions, idle sites hidden ----------
update public.sites set plan = 'free', pro_until = null, status = 'active', draft = '{"template":"developer"}',
  published = '{"v":"old"}', published_at = now() - interval '13 months' where slug = 'andi';
update public.sites set updated_at = now() - interval '13 months' where slug = 'andi'; -- separately: a draft change resets it
delete from public.site_visits where site_id = current_setting('t.site_a')::uuid;
insert into public.ai_usage (site_id, day, count) values (current_setting('t.site_a')::uuid, date_trunc('month', current_date)::date, 1)
  on conflict do nothing;
set role service_role;
select t_ok(public.cvcms_ai_take(current_setting('t.site_a')::uuid, 2, true) and not public.cvcms_ai_take(current_setting('t.site_a')::uuid, 2, true),
  'free AI allowance counts the whole month');
select t_ok((select count(*) from public.cvcms_due_reminders() where key like 'trial:%' and subject = 'andi') = 0, 'no trial reminder weeks before the end');
reset role;
update public.sites set trial_until = now() + interval '12 hours' where slug = 'andi';
set role service_role;
select t_ok((select count(*) from public.cvcms_due_reminders() where key like 'trial:%' and kind = '1d' and subject = 'andi' and trial) = 1,
  'trial ending tomorrow is due for the 1-day reminder');
reset role;
update public.sites set trial_until = now() - interval '1 minute' where slug = 'andi';
set role anon;
select set_config('request.jwt.claims', '', false);
select t_ok((select count(*) from public.get_public_site('andi')) = 0
  and not exists (select 1 from public.sitemap_sites() where slug = 'andi'), 'after the trial a site without Pro is not public');
do $$ begin
  insert into public.site_messages (site_id, name, email, message) values (current_setting('t.site_a')::uuid, 'X', 'x@x.id', 'halo');
  raise exception 'FAIL: message to an expired trial site';
exception when insufficient_privilege then raise notice 'ok - an expired trial site takes no messages';
end $$;
reset role;
update public.trial_starts set started_at = now() - interval '40 days' where user_id = 'aaaaaaaa-0000-0000-0000-000000000001';
insert into public.sites (owner_id, slug) values ('aaaaaaaa-0000-0000-0000-000000000001', 'andi-baru');
select t_ok((select trial_until < now() from public.sites where slug = 'andi-baru'), 'a new site does not restart the account''s trial');
delete from public.sites where slug = 'andi-baru';
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
select t_ok((select count(*) from public.sites where owner_id = auth.uid()) >= 1, 'owner still reaches the dashboard data after the trial');
select public.publish_site(current_setting('t.site_a')::uuid);
select t_ok((select count(*) from public.get_public_site('andi')) = 0, 'publishing does not make an expired trial public');
reset role;
update public.sites set plan = 'pro', pro_until = now() + interval '1 month' where slug = 'andi';
set role anon;
select t_ok((select count(*) from public.get_public_site('andi')) = 1, 'paying for Pro makes it public again');
reset role;
update public.sites set plan = 'free', pro_until = null where slug = 'andi';
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
do $$ begin
  for i in 1..7 loop
    update public.sites set draft = jsonb_build_object('n', i) where slug = 'andi';
    perform public.publish_site(current_setting('t.site_a')::uuid);
  end loop;
end $$;
select t_ok((select count(*) from public.site_revisions where site_id = current_setting('t.site_a')::uuid) = 5, 'free plan keeps 5 revisions');
reset role;

-- ---------- Operator console: plan catalog, users, payments, revenue ----------
select set_config('t.prof', (select features::text from public.plan_catalog where id = 'pro'), false);
set role anon;
select set_config('request.jwt.claims', '', false);
select t_ok((select price from public.plan_catalog where id = 'pro') = 100000, 'anyone reads the plan catalog');
do $$ begin
  update public.plan_catalog set price = 1000 where id = 'pro';
  raise exception 'FAIL: anon changed a price';
exception when insufficient_privilege then raise notice 'ok - visitors cannot change prices';
end $$;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
do $$ begin
  perform public.admin_save_plan('pro', 'pro', 'Murah', '', 1000, null, true, 1, current_setting('t.prof')::jsonb);
  raise exception 'FAIL: user set a price';
exception when insufficient_privilege then raise notice 'ok - only operators set prices';
end $$;
do $$ begin
  perform public.admin_users();
  raise exception 'FAIL: user listed users';
exception when insufficient_privilege then raise notice 'ok - users, payments and revenue are for operators only';
end $$;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","app_metadata":{"role":"operator"}}', false);
select public.admin_save_plan('pro', 'pro', ' Pro Plus ', 'Paket lengkap', 399000, null, true, 1, current_setting('t.prof')::jsonb);
select t_ok((select name = 'Pro Plus' and price = 399000 from public.plan_catalog where id = 'pro'), 'operator sets name, description and prices');
do $$ begin
  perform public.admin_save_plan('pro', 'pro', 'Pro', '', 500, null, true, 1, current_setting('t.prof')::jsonb);
  raise exception 'FAIL: price below minimum';
exception when check_violation then raise notice 'ok - prices below Rp1.000 are refused';
end $$;
select public.admin_save_plan('agensi-besar', 'agency', 'Agensi Besar', '', 2900000, 25, true, 4, '{}'::jsonb);
select t_ok((select kind = 'agency' and max_sites = 25 and price = 2900000 and active from public.plan_catalog where id = 'agensi-besar'),
  'operator adds a package of an existing kind');
do $$ begin
  perform public.admin_save_plan('agensi-besar', 'pro', 'Agensi Besar', '', 2900000, null, true, 4, '{}'::jsonb);
  raise exception 'FAIL: kind changed';
exception when sqlstate 'P0001' then raise notice 'ok - the kind of a package never changes';
end $$;
do $$ begin
  perform public.admin_save_plan('agensi-kecil', 'agency', 'Agensi Kecil', '', 990000, null, true, 5, '{}'::jsonb);
  raise exception 'FAIL: agency without sites';
exception when sqlstate 'P0001' then raise notice 'ok - agency packages need a site count';
end $$;
do $$ begin
  perform public.admin_save_plan('Bad Id!', 'pro', 'X', '', 10000, null, true, 0, '{}'::jsonb);
  raise exception 'FAIL: bad id';
exception when check_violation then raise notice 'ok - package ids are lowercase slugs';
end $$;
select public.admin_save_plan('agensi-besar', 'agency', 'Agensi Besar', '', 2900000, 25, false, 4, '{}'::jsonb);
select t_ok((select not active from public.plan_catalog where id = 'agensi-besar') and (select count(*) from public.plan_catalog) = 7,
  'hiding a package keeps its row');
reset role;
insert into public.payments (order_id, site_id, period, plan, sites, amount)
  select 'kcv-big', id, 'agency-year', 'agensi-besar', 400, 2900000 from public.sites where slug = 'eka';
select t_ok(public.cvcms_apply_payment('kcv-big', 'paid', 2900000, '{}') = 'paid', 'operator-added package payment applied');
select t_ok((select max_sites = 400 and kind = 'institution' from public.agencies where user_id = 'eeeeeeee-0000-0000-0000-000000000005'),
  'a package''s own site count applies; an institution stays one');
insert into public.payments (order_id, site_id, period, plan, sites, amount)
  select 'kcv-life', id, 'agency-once', 'agency', 10, 1490000 from public.sites where slug = 'eka';
select t_ok(public.cvcms_apply_payment('kcv-life', 'paid', 1490000, '{}') = 'paid', 'one-time agency payment applied');
select t_ok((select until = '9999-12-31'::timestamptz and max_sites = 400 from public.agencies where user_id = 'eeeeeeee-0000-0000-0000-000000000005')
  and (select bool_and(pro_until = '9999-12-31'::timestamptz) from public.sites where owner_id = 'eeeeeeee-0000-0000-0000-000000000005'),
  'a one-time agency never ends, nor do its sites, and keeps the larger site count');
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","app_metadata":{"role":"operator"}}', false);
set role authenticated;
select t_ok((select plan from public.admin_payments() where order_id = 'kcv-big') = 'agensi-besar', 'orders show the package bought');
select t_ok((select count(*) from public.admin_users() where email = 'andi@contoh.com' and sites >= 1) = 1, 'operator lists users with their sites');
select t_ok((select count(*) from public.admin_payments('paid')) >= 1 and (select count(*) from public.admin_payments()) >= (select count(*) from public.admin_payments('paid')),
  'operator lists orders, filterable by status');
select t_ok((select coalesce(sum(revenue), 0) from public.admin_revenue()) > 0, 'operator sees income per month');
select public.admin_save_plan('pro', 'pro', 'Pro', 'Semua template, domain sendiri, dua bahasa, dan statistik 1 tahun.', 249000, null, true, 1, current_setting('t.prof')::jsonb);
reset role;

-- ---------- Manual payments: QRIS / bank transfer methods, orders, proofs, review ----------
reset role;
update public.sites set pro_until = now() + interval '1 day' where slug = 'andi'; -- a dated Pro: no upgrade credit yet
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
do $$ begin
  insert into public.payment_methods (kind, name, bank_name, account_name, account_number) values ('bank', 'Palsu', 'BCA', 'Penipu', '999');
  raise exception 'FAIL: user added a payment method';
exception when insufficient_privilege then raise notice 'ok - only operators add payment methods';
end $$;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","app_metadata":{"role":"operator"}}', false);
insert into public.payment_methods (kind, name, bank_name, account_name, account_number, fee)
  values ('bank', 'Transfer BCA', 'BCA', 'PT Carina', '123 456 7890', 2500);
insert into public.payment_methods (kind, name, qris_url, active) values ('qris', 'QRIS lama', 'https://x.id/q.png', false);
do $$ begin
  insert into public.payment_methods (kind, name) values ('qris', 'QRIS tanpa gambar');
  raise exception 'FAIL: incomplete method';
exception when check_violation then raise notice 'ok - a method needs its account or QRIS image';
end $$;
select set_config('t.pm', (select id::text from public.payment_methods where name = 'Transfer BCA'), false);
select set_config('t.pm_off', (select id::text from public.payment_methods where name = 'QRIS lama'), false);

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
select t_ok((select count(*) from public.payment_methods) = 1, 'users see only the active methods');
-- v20: Midtrans on/off. Users read it, only operators change it; payments are never written by users directly.
select t_ok((select midtrans_enabled from public.payment_settings), 'users read whether Midtrans is on');
do $$ begin
  perform public.admin_set_payment_settings(false);
  raise exception 'FAIL: a user switched Midtrans off';
exception when insufficient_privilege then raise notice 'ok - only operators switch Midtrans';
end $$;
do $$ begin
  update public.payment_settings set midtrans_enabled = false;
  raise exception 'FAIL: a user updated payment settings';
exception when insufficient_privilege then raise notice 'ok - payment settings are not writable by users';
end $$;
do $$ begin
  insert into public.payments (order_id, site_id, period, amount) values ('kcv-self', current_setting('t.site_a')::uuid, 'once', 1000);
  raise exception 'FAIL: a user created a payment row';
exception when insufficient_privilege then raise notice 'ok - users cannot create payment rows';
end $$;
do $$ begin
  update public.payments set status = 'paid' where site_id = current_setting('t.site_a')::uuid;
  raise exception 'FAIL: a user marked a payment paid';
exception when insufficient_privilege then raise notice 'ok - users cannot change payment rows';
end $$;
do $$ begin
  update public.payment_methods set account_number = '999' where true;
  if exists (select 1 from public.payment_methods where account_number = '999') then raise exception 'FAIL: a user changed a payment method'; end if;
  raise notice 'ok - users cannot change payment methods';
end $$;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","app_metadata":{"role":"operator"}}', false);
select public.admin_set_payment_settings(false);
select t_ok(not (select midtrans_enabled from public.payment_settings), 'operator switches Midtrans off');
select public.admin_set_payment_settings(true);
select t_ok((select not ('image/svg+xml' = any(allowed_mime_types)) and 'image/webp' = any(allowed_mime_types) and 'application/pdf' = any(allowed_mime_types)
  from storage.buckets where id = 'media'), 'media bucket takes images, video and PDF but no SVG');
set role anon;
do $$ begin
  perform 1 from public.payment_settings;
  raise exception 'FAIL: anon read payment settings';
exception when insufficient_privilege then raise notice 'ok - payment settings need a sign-in';
end $$;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
do $$ begin
  perform public.create_manual_order(current_setting('t.site_a')::uuid, 'pro', 'once', current_setting('t.pm_off')::uuid);
  raise exception 'FAIL: ordered with a hidden method';
exception when sqlstate 'P0001' then raise notice 'ok - hidden methods cannot be used';
end $$;
select set_config('t.mo', (select order_id from public.create_manual_order(current_setting('t.site_a')::uuid, 'pro', 'once', current_setting('t.pm')::uuid)), false);
select t_ok((select amount = 249000 + 2500 and fee = 2500 and method = 'manual' and status = 'pending' and method_name like 'Transfer BCA · BCA 123 456 7890%'
  from public.payments where order_id = current_setting('t.mo')), 'manual order: package price plus the method fee, method kept on the order');
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}', false);
do $$ begin
  perform public.create_manual_order(current_setting('t.site_a')::uuid, 'pro', 'once', current_setting('t.pm')::uuid);
  raise exception 'FAIL: ordered for someone else''s site';
exception when insufficient_privilege then raise notice 'ok - only the owner orders for a site';
end $$;
do $$ begin
  perform public.submit_payment_proof(current_setting('t.mo'), current_setting('t.site_a') || '/x.jpg');
  raise exception 'FAIL: stranger attached a proof';
exception when sqlstate 'P0001' then raise notice 'ok - only the owner attaches a proof';
end $$;
do $$ begin
  insert into storage.objects (bucket_id, name) values ('payment-proofs', current_setting('t.site_a') || '/evil.jpg');
  raise exception 'FAIL: stranger uploaded a proof';
exception when insufficient_privilege then raise notice 'ok - proofs go only into the owner''s folder';
end $$;
do $$ begin
  perform public.admin_review_payment(current_setting('t.mo'), true, '');
  raise exception 'FAIL: user approved a payment';
exception when insufficient_privilege then raise notice 'ok - only operators approve payments';
end $$;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
insert into storage.objects (bucket_id, name) values ('payment-proofs', current_setting('t.site_a') || '/' || current_setting('t.mo') || '.jpg');
do $$ begin
  perform public.submit_payment_proof(current_setting('t.mo'), current_setting('t.site_b') || '/x.jpg');
  raise exception 'FAIL: proof path outside the site';
exception when sqlstate 'P0001' then raise notice 'ok - a proof must be in the site''s own folder';
end $$;
select public.submit_payment_proof(current_setting('t.mo'), current_setting('t.site_a') || '/' || current_setting('t.mo') || '.jpg');
select t_ok((select proof_at is not null from public.payments where order_id = current_setting('t.mo')), 'owner attaches the proof');
select t_ok((select count(*) from storage.objects where bucket_id = 'payment-proofs') = 1, 'owner reads the proof while the order waits');
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}', false);
select t_ok((select count(*) from storage.objects where bucket_id = 'payment-proofs') = 0, 'others cannot read the proof');
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","app_metadata":{"role":"operator"}}', false);
select t_ok((select count(*) from storage.objects where bucket_id = 'payment-proofs') = 1, 'operators read proofs');
select t_ok((select proof_path is not null from public.admin_payments() where order_id = current_setting('t.mo')), 'operator sees the proof on the order');
select t_ok(public.admin_review_payment(current_setting('t.mo'), true, '') = 'paid', 'operator approves the manual payment');
reset role;
select t_ok((select s.plan = 'pro' and p.months = 12 and s.pro_until between now() + interval '11 months 27 days' and now() + interval '12 months 2 days'
               from public.sites s, public.payments p where s.slug = 'andi' and p.order_id = current_setting('t.mo')),
  'v22: approving starts Pro for its 12 months, like Midtrans does');
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
select t_ok((select count(*) from storage.objects where bucket_id = 'payment-proofs') = 0, 'a reviewed proof is no longer readable by the site owner');
insert into storage.objects (bucket_id, name) select 'payment-proofs', current_setting('t.site_a') || '/p' || g || '.jpg' from generate_series(1, 19) g;
do $$ begin
  insert into storage.objects (bucket_id, name) values ('payment-proofs', current_setting('t.site_a') || '/p21.jpg');
  raise exception 'FAIL: uploaded a 21st proof';
exception when insufficient_privilege then raise notice 'ok - at most 20 payment proofs per site';
end $$;
reset role;
delete from storage.objects where bucket_id = 'payment-proofs' and name ~ '/p[0-9]+\.jpg$';
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","app_metadata":{"role":"operator"}}', false);
do $$ begin
  perform public.admin_review_payment(current_setting('t.mo'), false, 'x');
  raise exception 'FAIL: reviewed twice';
exception when sqlstate 'P0001' then raise notice 'ok - an order is reviewed once';
end $$;
-- v22: a package with a set run can be bought again: the renewal adds its months to the current end.
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
select set_config('t.mo_renew', (select order_id from public.create_manual_order(current_setting('t.site_a')::uuid, 'pro', 'once', current_setting('t.pm')::uuid)), false);
reset role;
select t_ok(public.cvcms_apply_payment(current_setting('t.mo_renew'), 'paid', (select amount from public.payments where order_id = current_setting('t.mo_renew')), '{}') = 'paid',
  'v22: renewing Pro is a normal order');
select t_ok((select pro_until between now() + interval '23 months 27 days' and now() + interval '24 months 2 days' from public.sites where slug = 'andi'),
  'v22: a renewal extends from the current end, not from today');
-- v22: the operator sets the run per package; leaving it out keeps it (hiding a package must not make it lifetime).
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","app_metadata":{"role":"operator"}}', false);
set role authenticated;
select public.admin_save_plan('pro', 'pro', 'Pro', 'x', 249000, null, true, 1, current_setting('t.prof')::jsonb);
select t_ok((select months = 12 from public.plan_catalog where id = 'pro'), 'v22: saving without a run keeps the package''s 12 months');
select public.admin_save_plan('pro', 'pro', 'Pro', 'x', 249000, null, true, 1, current_setting('t.prof')::jsonb, 6);
select t_ok((select months = 6 from public.plan_catalog where id = 'pro'), 'v22: the operator changes the run');
select public.admin_save_plan('pro', 'pro', 'Pro', 'x', 249000, null, true, 1, current_setting('t.prof')::jsonb, 0);
select t_ok((select months is null from public.plan_catalog where id = 'pro'), 'v22: 0 makes the package run for good');
do $$ begin
  perform public.admin_save_plan('pro', 'pro', 'Pro', 'x', 249000, null, true, 1, current_setting('t.prof')::jsonb, 121);
  raise exception 'FAIL: a 121-month run';
exception when sqlstate 'P0001' then raise notice 'ok - a run is 1 to 120 months';
end $$;
-- v32: a run in days instead of months, a subtitle, and one highlighted card.
select public.admin_save_plan('pro', 'pro', 'Pro', 'x', 249000, null, true, 1, current_setting('t.prof')::jsonb, 0, 30, ' Paling lengkap ', true);
select t_ok((select days = 30 and months is null and subtitle = 'Paling lengkap' and featured from public.plan_catalog where id = 'pro'),
  'v32: the operator sets a run in days, a subtitle and the highlight');
select t_ok((select count(*) = 1 from public.plan_catalog where featured), 'v32: highlighting one package un-highlights the others');
select public.admin_save_plan('pro', 'pro', 'Pro', 'x', 249000, null, false, 1, current_setting('t.prof')::jsonb);
select t_ok((select days = 30 and subtitle = 'Paling lengkap' and featured from public.plan_catalog where id = 'pro'),
  'v32: hiding a package keeps its days, subtitle and highlight');
select public.admin_save_plan('pro', 'pro', 'Pro', 'x', 249000, null, true, 1, current_setting('t.prof')::jsonb, 24);
select t_ok((select months = 24 and days is null from public.plan_catalog where id = 'pro'), 'v32: a run in months (2 years) clears the days');
select public.admin_save_plan('pro', 'pro', 'Pro', 'x', 249000, null, true, 1, current_setting('t.prof')::jsonb, 0, 30);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
select set_config('t.mo_days', (select order_id from public.create_manual_order(current_setting('t.site_a')::uuid, 'pro', 'once', current_setting('t.pm')::uuid)), false);
reset role;
select set_config('t.end0', (select pro_until::text from public.sites where slug = 'andi'), false);
select t_ok(public.cvcms_apply_payment(current_setting('t.mo_days'), 'paid', (select amount from public.payments where order_id = current_setting('t.mo_days')), '{}') = 'paid',
  'v32: a package that runs in days is bought like any other');
select t_ok((select p.days = 30 and p.months is null and s.pro_until = current_setting('t.end0')::timestamptz + interval '30 days'
               from public.sites s, public.payments p where s.slug = 'andi' and p.order_id = current_setting('t.mo_days')),
  'v32: the order keeps its 30 days and adds them to the current end');
select t_ok((select days from public.cvcms_quote(current_setting('t.site_a')::uuid, 'pro')) = 30, 'v32: the quote carries the days');
select t_ok(public.cvcms_trial_days() = 15, 'v32: the trial package says 15 days');
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","app_metadata":{"role":"operator"}}', false);
set role authenticated;
select public.admin_save_plan('trial', 'trial', 'Trial', 'x', 0, null, true, 0, (select features from public.plan_catalog where id = 'trial'), null, 7);
select t_ok(public.cvcms_trial_days() = 7 and (select months is null from public.plan_catalog where id = 'trial'), 'v32: the operator sets the trial length in days');
do $$ begin
  perform public.admin_save_plan('trial', 'trial', 'Trial', 'x', 0, null, true, 0, '{}'::jsonb, 3);
  raise exception 'FAIL: a trial in months';
exception when sqlstate 'P0001' then raise notice 'ok - the trial runs in days only';
end $$;
select public.admin_save_plan('trial', 'trial', 'Trial', 'x', 0, null, true, 0, (select features from public.plan_catalog where id = 'trial'), null, 15);
-- v33: an upgrade order priced with a credit that a later payment already spent: recorded, not applied.
reset role;
insert into public.payments (order_id, site_id, period, plan, amount, status, method, credit, created_at)
values ('t-stale', current_setting('t.site_a')::uuid, 'once', 'lite', 20000, 'pending', 'midtrans', 30000, now() - interval '2 hours'),
       ('t-later', current_setting('t.site_a')::uuid, 'once', 'pro', 249000, 'paid', 'midtrans', 0, now() - interval '1 hour');
update public.payments set paid_at = now() - interval '1 hour' where order_id = 't-later';
select set_config('t.pk', (select coalesce(package, '') || '|' || pro_until::text from public.sites where slug = 'andi'), false);
select t_ok(public.cvcms_apply_payment('t-stale', 'paid', 20000, '{}') = 'held', 'v33: a stale upgrade order is held');
select t_ok((select status = 'paid' and held and note like 'Perlu ditinjau%' from public.payments where order_id = 't-stale')
            and (select coalesce(package, '') || '|' || pro_until::text from public.sites where slug = 'andi') = current_setting('t.pk'),
  'v33: its money is recorded, the site keeps its package and end date');
select t_ok(public.cvcms_apply_payment('t-stale', 'paid', 20000, '{}') = 'already_paid', 'v33: a held order is not applied on a retry');
insert into public.payments (order_id, site_id, period, plan, amount, status, method, credit, created_at, proof_at)
values ('t-stale-m', current_setting('t.site_a')::uuid, 'once', 'lite', 20000, 'pending', 'manual', 30000, now() - interval '2 hours', now());
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","app_metadata":{"role":"operator"}}', false);
select t_ok((select held from public.admin_payments() where order_id = 't-stale'), 'v33: the operator sees the held order');
do $$ begin
  perform public.admin_review_payment('t-stale-m', true, '');
  raise exception 'FAIL: approved a stale manual upgrade';
exception when sqlstate 'P0001' then raise notice 'ok - v33: approving a stale manual upgrade is refused';
end $$;
select public.admin_review_payment('t-stale-m', false, 'Pesan ulang');
-- v33: the owner cancels a manual order without proof; nobody else can, nor once a proof is sent.
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
select set_config('t.mo_c', (select order_id from public.create_manual_order(current_setting('t.site_a')::uuid, 'pro', 'once', current_setting('t.pm')::uuid)), false);
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}', false);
do $$ begin
  perform public.cancel_manual_order(current_setting('t.mo_c'));
  raise exception 'FAIL: another user cancelled the order';
exception when sqlstate 'P0001' then raise notice 'ok - v33: only the owner cancels an order';
end $$;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
select public.cancel_manual_order(current_setting('t.mo_c'));
select t_ok((select status = 'expired' and note = 'Dibatalkan oleh pemilik.' from public.payments where order_id = current_setting('t.mo_c')), 'v33: the owner cancels an unpaid manual order');
do $$ begin
  perform public.cancel_manual_order(current_setting('t.mo_c'));
  raise exception 'FAIL: cancelled twice';
exception when sqlstate 'P0001' then raise notice 'ok - v33: a cancelled order stays cancelled';
end $$;
reset role;
select t_ok((select credit from public.payments where order_id = current_setting('t.mo_c')) = 0, 'v33: a renewal order carries no credit');
delete from public.payments where order_id in ('t-stale', 't-later', 't-stale-m', current_setting('t.mo_c'));
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","app_metadata":{"role":"operator"}}', false);
select public.admin_save_plan('pro', 'pro', 'Pro', 'Semua template, domain sendiri, dua bahasa, dan statistik 1 tahun.', 249000, null, true, 1, current_setting('t.prof')::jsonb, 12);
-- v22: sites bought for good before become 12 months from that payment; operator/tester open-ended sites keep no end.
reset role;
update public.sites set plan = 'pro', pro_until = null where slug in ('andi', 'budi');
update public.payments set months = null, paid_at = now() - interval '2 months' where order_id = current_setting('t.mo_renew');
select t_ok(public.cvcms_annualize_lifetime() = 1, 'v22: one lifetime buyer is converted');
select t_ok((select pro_until between now() + interval '9 months 27 days' and now() + interval '10 months 2 days' from public.sites where slug = 'andi'),
  'v22: a lifetime Pro now ends 12 months after its payment');
select t_ok((select plan = 'pro' and pro_until is null from public.sites where slug = 'budi'), 'v22: an open-ended Pro without a lifetime payment keeps no end');
select t_ok(public.cvcms_annualize_lifetime() = 0, 'v22: converting again changes nothing');
select t_ok((select count(*) = 1 from public.cvcms_migrations where name = 'v22-annual'), 'v22: the one-time change is recorded, so a re-run skips it');
-- v23: at least 30 days from the change, and one notice email per converted site.
update public.payments set paid_at = now() - interval '13 months' where order_id = current_setting('t.mo_renew');
update public.sites set pro_until = (select paid_at + interval '12 months' from public.payments where order_id = current_setting('t.mo_renew')) where slug = 'andi';
select t_ok(public.cvcms_grace_lifetime() = 1, 'v23: the converted site gets the grace');
select t_ok((select pro_until between now() + interval '29 days' and now() + interval '31 days' from public.sites where slug = 'andi'),
  'v23: a payment older than 12 months still gives 30 days from the change');
select t_ok((select count(*) = 0 from public.plan_change_notices n join public.sites s on s.id = n.site_id where s.slug = 'budi'), 'v23: no notice for an open-ended site');
select t_ok((select count(*) from public.cvcms_due_reminders() where kind = 'change' and subject = 'andi' and email = 'andi@contoh.com') = 1, 'v23: the change notice is due');
insert into public.reminders_sent (key) select key from public.cvcms_due_reminders() where kind = 'change';
select t_ok((select count(*) from public.cvcms_due_reminders() where kind = 'change') = 0, 'v23: the notice goes out once');
select t_ok(public.cvcms_grace_lifetime() = 0, 'v23: running the grace again changes nothing');
update public.sites set plan = 'free', pro_until = null where slug = 'budi';
-- v16: upgrades pay the difference. Andi's Pro counts as bought for good again here (as before v22), to test the credit.
update public.sites set pro_until = null where slug = 'andi';
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","app_metadata":{"role":"operator"}}', false);
select public.admin_save_plan('pro-plus', 'pro', 'Pro Plus', '', 499000, null, true, 5, current_setting('t.prof')::jsonb);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
select t_ok((select package = 'pro' and lifetime and credit = 249000 from public.site_plan(current_setting('t.site_a')::uuid)),
  'a package bought for good counts as credit');
do $$ begin
  perform public.create_manual_order(current_setting('t.site_a')::uuid, 'pro', 'once', current_setting('t.pm')::uuid);
  raise exception 'FAIL: bought the same package again';
exception when sqlstate 'P0001' then raise notice 'ok - only a higher package can be bought';
end $$;
select set_config('t.mo2', (select order_id from public.create_manual_order(current_setting('t.site_a')::uuid, 'pro-plus', 'once', current_setting('t.pm')::uuid)), false);
select t_ok((select amount = 499000 - 249000 + 2500 and plan = 'pro-plus' from public.payments where order_id = current_setting('t.mo2')),
  'an upgrade costs the difference (plus the method fee)');
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","app_metadata":{"role":"operator"}}', false);
select t_ok(public.admin_review_payment(current_setting('t.mo2'), false, ' Dana belum masuk ') = 'failed', 'operator rejects a manual payment');
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
select t_ok((select note = 'Dana belum masuk' and status = 'failed' from public.payments where order_id = current_setting('t.mo2')), 'owner sees why it was rejected');
-- v24: a timed package counts for its unused part; a renewal pays in full; another package starts now.
reset role;
update public.sites set pro_until = now() + interval '6 months' where slug = 'andi';
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","app_metadata":{"role":"operator"}}', false);
select public.admin_save_plan('pro-plus', 'pro', 'Pro Plus', '', 499000, null, true, 5, current_setting('t.prof')::jsonb, 12);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
select t_ok((select package = 'pro' and not lifetime and credit between 120000 and 128000 from public.site_plan(current_setting('t.site_a')::uuid)),
  'v24: half a year left of a 12-month Pro is about half its price in credit');
select set_config('t.mo4', (select order_id from public.create_manual_order(current_setting('t.site_a')::uuid, 'pro', 'once', current_setting('t.pm')::uuid)), false);
select t_ok((select amount = 249000 + 2500 from public.payments where order_id = current_setting('t.mo4')), 'v24: renewing the same package pays in full');
reset role;
delete from public.payments where order_id = current_setting('t.mo4');
set role authenticated;
select set_config('t.mo5', (select order_id from public.create_manual_order(current_setting('t.site_a')::uuid, 'pro-plus', 'once', current_setting('t.pm')::uuid)), false);
select t_ok((select amount between 499000 - 128000 + 2500 and 499000 - 120000 + 2500 from public.payments where order_id = current_setting('t.mo5')),
  'v24: moving to another package pays the price minus the unused part');
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","app_metadata":{"role":"operator"}}', false);
select t_ok(public.admin_review_payment(current_setting('t.mo5'), true, '') = 'paid', 'v24: the upgrade is approved');
reset role;
select t_ok((select package = 'pro-plus' and pro_until between now() + interval '11 months 27 days' and now() + interval '12 months 2 days' from public.sites where slug = 'andi'),
  'v24: the new package runs 12 months from now, not on top of the credited months');
update public.sites set package = null, pro_until = null where slug = 'andi';
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","app_metadata":{"role":"operator"}}', false);
select public.admin_save_plan('pro-plus', 'pro', 'Pro Plus', '', 499000, null, true, 5, current_setting('t.prof')::jsonb, 0);
-- v16: each package has its own features and templates.
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","app_metadata":{"role":"operator"}}', false);
select public.admin_save_plan('pro-plus', 'pro', 'Pro Plus', '', 499000, null, true, 5,
  current_setting('t.prof')::jsonb || '{"templates": ["developer"], "portfolio": 1, "video": false, "revisions": 2, "storage_mb": 10}');
reset role;
update public.sites set package = 'pro-plus', published = '{"template": "legal", "portfolio": [{"file": "a.jpg"}, {"file": "b.jpg"}]}' where slug = 'andi';
select t_ok((select public.cvcms_site_features(id) ->> 'revisions' = '2' and public.cvcms_storage_quota(id::text) = 10 * 1048576 from public.sites where slug = 'andi'),
  'quotas come from the site''s package');
select t_ok((select data ->> 'template' = 'developer' and jsonb_array_length(data -> 'portfolio') = 1 from public.get_public_site('andi')),
  'the public site shows only what the package allows');
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
update public.sites set draft = '{"template": "legal"}' where slug = 'andi';
do $$ begin
  perform public.publish_site(current_setting('t.site_a')::uuid);
  raise exception 'FAIL: published a template outside the package';
exception when sqlstate 'P0001' then raise notice 'ok - publishing checks the package''s templates';
end $$;
update public.sites set draft = '{"template": "developer"}' where slug = 'andi';
select t_ok(public.publish_site(current_setting('t.site_a')::uuid) is not null, 'a template in the package publishes');
select t_ok((select features -> 'templates' = '["developer"]' from public.site_plan(current_setting('t.site_a')::uuid)), 'the owner reads the package''s features');
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}', false);
do $$ begin
  perform public.site_plan(current_setting('t.site_a')::uuid);
  raise exception 'FAIL: read another site''s plan';
exception when insufficient_privilege then raise notice 'ok - only owners and editors read a site''s plan';
end $$;
reset role;
update public.sites set package = null where slug = 'andi';

-- v19: saved CVs per job posting: owner (and editors) only, at most 20 per site.
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
insert into public.site_cvs (site_id, title, data) select current_setting('t.site_a')::uuid, 'Lowongan ' || g, '{"v": 1}' from generate_series(1, 20) g;
select t_ok((select count(*) from public.site_cvs) = 20, 'owner saves CVs and reads them');
do $$ begin
  insert into public.site_cvs (site_id, title, data) values (current_setting('t.site_a')::uuid, 'ke-21', '{}');
  raise exception 'FAIL: saved a 21st CV';
exception when insufficient_privilege then raise notice 'ok - at most 20 saved CVs per site';
end $$;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}', false);
select t_ok((select count(*) from public.site_cvs) = 0, 'others cannot read A''s saved CVs');
delete from public.site_cvs;
do $$ begin
  insert into public.site_cvs (site_id, title, data) values (current_setting('t.site_a')::uuid, 'x', '{}');
  raise exception 'FAIL: saved a CV on another site';
exception when insufficient_privilege then raise notice 'ok - cannot save a CV on another site';
end $$;
set role anon;
do $$ begin
  perform 1 from public.site_cvs;
  raise exception 'FAIL: anon read saved CVs';
exception when insufficient_privilege then raise notice 'ok - saved CVs are not public';
end $$;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
select t_ok((select count(*) from public.site_cvs) = 20, 'others cannot delete A''s saved CVs');
delete from public.site_cvs where title = 'Lowongan 1';
select t_ok((select count(*) from public.site_cvs) = 19, 'owner deletes a saved CV');
reset role;

-- ---------- Deleting a site removes its data ----------
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}', false);
delete from public.sites where slug = 'budi';
reset role;
select t_ok((select count(*) from public.site_messages) = 0 and (select count(*) from public.site_visits) = 0
  and (select count(*) from public.site_reports) = 0,
  'deleting a site removes its messages, visits and reports');
select t_ok((select count(*) from public.payments where site_id is null) = 2, 'payment records are kept (tax) without the site');

-- v28: a new account is public for its trial days with the trial (= Starter) features; after that not until it buys a package.
insert into auth.users (id, email) values ('ffffffff-0000-0000-0000-000000000006', 'fajar@contoh.com');
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-0000-0000-000000000006"}', false);
insert into public.sites (slug) values ('fajar');
reset role;
update public.sites set published = '{"v": 1}', published_at = now() where slug = 'fajar';
select t_ok((select trial_until between now() + interval '14 days 23 hours' and now() + interval '15 days 1 hour' from public.sites where slug = 'fajar'), 'v31: a new site gets 15 days');
select t_ok((select public.cvcms_site_features(id) - 'ai_quota' - 'letters' = (select features - 'ai_quota' - 'letters' from public.plan_catalog where id = 'starter')
               and public.cvcms_site_features(id) ->> 'ai_quota' = '1' and public.cvcms_site_features(id) ->> 'letters' = 'false' from public.sites where slug = 'fajar'),
  'v28: the trial has Starter''s features (v34: with 1 AI request a month instead of 3; v42: without letters)');
set role anon;
select t_ok((select count(*) from public.get_public_site('fajar')) = 1, 'v28: visitors can open a site in its trial');
reset role;
update public.sites set trial_until = now() - interval '1 second' where slug = 'fajar';
set role anon;
select t_ok((select count(*) from public.get_public_site('fajar')) = 0, 'v28: visitors cannot open it after the trial');
reset role;
select t_ok((select count(*) from public.cvcms_due_reminders() where subject = 'fajar') = 0, 'v28: no trial reminder after the trial');
-- v28: an account started after v25 that never had a package gets its trial (15 days since v31) from now, once; one that paid does not.
update public.cvcms_migrations set done_at = now() - interval '1 day' where name = 'v25-free';
update public.trial_starts set started_at = now() - interval '2 hours' where user_id = 'ffffffff-0000-0000-0000-000000000006';
select t_ok(public.cvcms_grant_trial() >= 1, 'v28: unpaid accounts since v25 are counted');
select t_ok((select trial_until > now() + interval '14 days 23 hours' from public.sites where slug = 'fajar'), 'v28: an unpaid account since v25 gets its trial from now');
update public.trial_starts set started_at = now() - interval '2 hours' where user_id = (select owner_id from public.sites where slug = 'andi');
update public.sites set trial_until = now() - interval '1 second' where slug = 'andi';
select public.cvcms_grant_trial();
select t_ok((select trial_until < now() from public.sites where slug = 'andi'), 'v28: an account that paid gets no new trial');
update public.sites set plan = 'pro', package = 'lite', pro_until = now() + interval '12 months' where slug = 'fajar';
set role anon;
select t_ok((select count(*) from public.get_public_site('fajar')) = 1, 'v25: on Lite the site is public');
reset role;
select t_ok((select public.cvcms_site_features(id) ->> 'domain' = 'false' from public.sites where slug = 'fajar'), 'v25: Lite has no own domain');

-- v26: a catalog like production's (the 'pro' row renamed Lite, Agency renamed "Pro" at Rp49.000) gets a real Pro back.
update public.plan_catalog set name = 'Lite', features = features || '{"domain": false}', description = 'Semua fitur Lite ditambah domain sendiri (namaanda.com).' where id = 'pro';
update public.plan_catalog set name = 'Pro', price = 49000 where id = 'agency';
select t_ok(public.cvcms_restore_pro(), 'v26: a missing one-site Pro is added');
select t_ok((select kind = 'pro' and price = 100000 and months = 12 and active and features ->> 'domain' = 'true' from public.plan_catalog where id = 'pro-domain'),
  'v26: Pro is Rp100.000 for 12 months with its own domain');
select t_ok((select name = 'Lite' and features ->> 'domain' = 'false' and description like 'Situs tampil publik%' from public.plan_catalog where id = 'pro'), 'v26: the row renamed Lite stays Lite, without a domain, with Lite''s description');
select t_ok((select name = 'Agensi' and price = 1490000 and not active from public.plan_catalog where id = 'agency'), 'v26: Agency renamed Pro goes back to Agensi, hidden');
select t_ok(not public.cvcms_restore_pro() and (select count(*) = 1 from public.plan_catalog where lower(name) = 'pro'), 'v26: running it again adds nothing');

-- v29: a newly set own domain must be .my.id; a domain connected before (here written past the trigger) keeps serving.
do $$ begin
  update public.sites set custom_domain = 'andi.com' where slug = 'andi';
  raise exception 'FAIL: a .com domain was set';
exception when check_violation then raise notice 'ok - v29: only .my.id domains can be set';
end $$;
select t_ok((select custom_domain = 'andi.my.id' from public.sites where slug = 'andi'), 'v29: a .my.id domain is kept');
alter table public.sites disable trigger sites_touch_draft;
update public.sites set custom_domain = 'lama.com', domain_verified_at = now(), plan = 'pro', package = 'pro-domain', pro_until = now() + interval '1 day', status = 'active', published = coalesce(published, '{"v": 1}') where slug = 'andi';
alter table public.sites enable trigger sites_touch_draft;
update public.sites set draft = '{"v": 29}' where slug = 'andi';
set role anon;
select t_ok((select count(*) from public.get_public_site('lama.com')) = 1, 'v29: a .com domain connected before still serves the site after other edits');
reset role;

-- v30: Lite has 20 site templates (Starter's included) and the CV templates; Pro has every template.
select t_ok((select jsonb_array_length(features -> 'templates') = 20 and features -> 'templates' @> (select features -> 'templates' from public.plan_catalog where id = 'starter')
               and jsonb_array_length(features -> 'cv_templates') = 16 from public.plan_catalog where id = 'lite'), 'v30: Lite has 20 site templates, Starter''s among them, and 12 CV templates (v43: 16 with the ATS ones)');
select t_ok((select features -> 'templates' = 'null'::jsonb or features -> 'templates' is null from public.plan_catalog where id = 'pro-domain'), 'v30: Pro keeps every template');
update public.sites set plan = 'pro', package = 'lite', pro_until = now() + interval '1 month', status = 'active', published = '{"template": "banking"}' where slug = 'fajar';
set role anon;
select t_ok((select data ->> 'template' from public.get_public_site('fajar')) = 'developer', 'v30: a Lite site is shown with a Lite template');
reset role;
update public.sites set kept_template = 'banking' where slug = 'fajar';
set role anon;
select t_ok((select data ->> 'template' from public.get_public_site('fajar')) = 'banking', 'v30: a kept template is still shown');
reset role;
select t_ok((select 'templat situs ini' = any(public.cvcms_violations('{"template": "banking"}', public.cvcms_site_features(id))) from public.sites where slug = 'fajar'),
  'v30: publishing a Pro-only template on Lite is refused');
update public.sites set published = '{"template": "developer"}' where slug = 'fajar';
select t_ok((select kept_template is null from public.sites where slug = 'fajar'), 'v30: publishing again drops the kept template');

-- v35: the AI provider. Only operators read or change it; the server reads it with the service key.
select t_ok((select provider = 'claude' and model is null from public.ai_settings), 'v35: the assistant uses Claude by default');
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
select t_ok((select count(*) from public.ai_settings) = 0, 'v35: users cannot read the AI settings');
do $$ begin
  perform public.admin_set_ai_settings('gemini', '');
  raise exception 'FAIL: a user changed the AI provider';
exception when insufficient_privilege then raise notice 'ok - only operators change the AI provider';
end $$;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","app_metadata":{"role":"operator"}}', false);
select public.admin_set_ai_settings('gemini', ' Gemini-4-Neon ');
select t_ok((select provider = 'gemini' and model = 'gemini-4-neon' from public.ai_settings), 'v35: operator picks Gemini and a model (trimmed, lower case)');
do $$ begin
  perform public.admin_set_ai_settings('gemini', 'models/x?key=1');
  raise exception 'FAIL: a malformed model name was saved';
exception when check_violation then raise notice 'ok - the model name is checked';
end $$;
do $$ begin
  perform public.admin_set_ai_settings('openai', '');
  raise exception 'FAIL: an unknown provider was saved';
exception when check_violation then raise notice 'ok - only Claude or Gemini';
end $$;
select public.admin_set_ai_settings('claude', '');
select t_ok((select provider = 'claude' and model is null from public.ai_settings), 'v35: an empty model means the default');
reset role;

-- v37: business metrics move with the data they count (fajar: no owner, so not a tester; no Agency).
update public.sites set created_at = now() - interval '60 days', first_published_at = null, trial_until = now() + interval '10 days',
  plan = 'free', pro_until = null where slug = 'fajar';
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","app_metadata":{"role":"operator"}}', false);
create temp table t_m37 as select * from public.admin_metrics();
reset role;
-- v38: a site younger than 24 hours is not judged yet; one whose trial ended under 7 days ago may still pay.
update public.sites set created_at = now() - interval '2 hours', first_published_at = now() - interval '1 hour', trial_until = now() - interval '2 days'
  where slug = 'fajar';
set role authenticated;
select t_ok((select m.new_sites_30d = o.new_sites_30d and m.trial_ended_90d = o.trial_ended_90d from public.admin_metrics() m, t_m37 o),
  'v38: a site under 24 hours old and a trial ended 2 days ago are not counted yet');
reset role;
update public.sites set created_at = now() - interval '2 days', first_published_at = now() - interval '2 days' + interval '1 hour',
  trial_until = now() - interval '10 days', plan = 'pro', pro_until = now() - interval '1 day' where slug = 'fajar';
set role authenticated;
select t_ok((select m.new_sites_30d = o.new_sites_30d + 1 and m.activated_30d = o.activated_30d + 1 from public.admin_metrics() m, t_m37 o),
  'v37: a new site published within 24 hours counts as activated');
select t_ok((select m.trial_ended_90d = o.trial_ended_90d + 1 and m.converted_90d = o.converted_90d from public.admin_metrics() m, t_m37 o),
  'v37: an ended trial without payment is not a conversion');
select t_ok((select m.churned_30d = o.churned_30d + 1 from public.admin_metrics() m, t_m37 o), 'v37: a paid package that ran out counts as churn');
select t_ok((select m.live_sites = o.live_sites - 1 from public.admin_metrics() m, t_m37 o), 'v38: a published site past its trial and package is not live');
reset role;
insert into public.payments (order_id, site_id, period, amount, status, paid_at) select 'kcv-v37', id, 'once', 25000, 'paid', now() from public.sites where slug = 'fajar';
set role authenticated;
select t_ok((select m.converted_90d = o.converted_90d + 1 and m.paid_orders_30d = o.paid_orders_30d + 1 from public.admin_metrics() m, t_m37 o),
  'v37: a paid order converts the ended trial and counts as an order');
reset role;

-- ---------- v41: beta feedback and browser errors ----------
delete from public.cvcms_hits;
set role authenticated;
select set_config('request.headers', '{"x-forwarded-for":"5.5.5.5"}', false);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
insert into public.app_feedback (kind, site_id, page, message) values ('feedback', current_setting('t.site_a')::uuid, 'Profil', 'Tolong tambah kolom NIP');
insert into public.app_feedback (kind, page, message, detail) values ('error', '/users', 'x is undefined', 'stack');
select t_ok(true, 'v41: a user sends feedback and an error report');
do $$ begin
  insert into public.app_feedback (kind, site_id, message) values ('feedback', current_setting('t.site_b')::uuid, 'pura-pura dari situs orang');
  raise exception 'FAIL: feedback tagged with someone else''s site';
exception when insufficient_privilege then raise notice 'ok - v41: feedback cannot name a site the user does not edit';
end $$;
do $$ begin
  insert into public.app_feedback (kind, message, user_id) values ('feedback', 'atas nama orang', 'bbbbbbbb-0000-0000-0000-000000000002');
  raise exception 'FAIL: feedback sent as another user';
exception when insufficient_privilege then raise notice 'ok - v41: feedback cannot be sent as another user';
end $$;
do $$ begin
  insert into public.app_feedback (kind, message) values ('feedback', '   ');
  raise exception 'FAIL: empty feedback accepted';
exception when check_violation then raise notice 'ok - v41: empty feedback is refused';
end $$;
do $$ begin
  perform 1 from public.app_feedback;
  raise exception 'FAIL: users can read feedback';
exception when insufficient_privilege then raise notice 'ok - v41: users cannot read feedback, not even their own';
end $$;
do $$ begin
  perform public.admin_feedback();
  raise exception 'FAIL: ordinary user listed feedback';
exception when insufficient_privilege then raise notice 'ok - v41: only the operator lists feedback';
end $$;
do $$ begin
  for i in 1..10 loop
    insert into public.app_feedback (kind, message) values ('error', 'banjir ' || i);
  end loop;
  raise exception 'FAIL: feedback flood allowed';
exception when raise_exception then raise notice 'ok - v41: feedback is rate limited';
end $$;
reset role;
set role anon;
do $$ begin
  insert into public.app_feedback (kind, message) values ('feedback', 'anonim');
  raise exception 'FAIL: visitors can send feedback';
exception when insufficient_privilege then raise notice 'ok - v41: visitors cannot send feedback';
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000003","app_metadata":{"role":"operator"}}', false);
select t_ok((select count(*) = 2 and bool_and(email = 'andi@contoh.com') and count(*) filter (where slug = 'andi') = 1 from public.admin_feedback()),
  'v41: the operator reads feedback with the sender''s email and site');
select public.admin_resolve_feedback(array(select id from public.admin_feedback()));
select t_ok((select count(*) from public.admin_feedback()) = 0, 'v41: the operator closes feedback');
reset role;
select set_config('request.headers', '', false);

-- ---------- v42: cover letters (Starter and up, 20 per site, owner and editors only) ----------
-- The seeded packages (ones the tests above saved through admin_save_plan carry only the features they were given).
select t_ok((select bool_and(coalesce((features ->> 'letters')::boolean, false) = (kind <> 'trial')) from public.plan_catalog
              where id in ('trial', 'starter', 'lite', 'pro', 'agency', 'institution')),
  'v42: every paid package has letters, the trial row does not');
update public.sites set plan = 'free', pro_until = null, package = null where slug = 'andi';
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
do $$ begin
  insert into public.site_letters (site_id, title, data) values (current_setting('t.site_a')::uuid, 'Staf IT', '{"company": "PT Maju"}');
  raise exception 'FAIL: a trial site saved a letter';
exception when insufficient_privilege then raise notice 'ok - v42: a trial site cannot save letters';
end $$;
reset role;
update public.sites set plan = 'pro', pro_until = null, package = 'starter' where slug = 'andi';
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
insert into public.site_letters (site_id, title, data) select current_setting('t.site_a')::uuid, 'Lamaran ' || g, '{"company": "PT Maju"}' from generate_series(1, 20) g;
update public.site_letters set data = '{"company": "PT Baru"}', updated_at = now() where title = 'Lamaran 1';
select t_ok((select count(*) = 20 and count(*) filter (where data ->> 'company' = 'PT Baru') = 1 from public.site_letters), 'v42: a Starter owner saves, edits and reads letters');
do $$ begin
  insert into public.site_letters (site_id, title, data) values (current_setting('t.site_a')::uuid, 'ke-21', '{}');
  raise exception 'FAIL: a 21st letter was saved';
exception when insufficient_privilege then raise notice 'ok - v42: at most 20 letters per site';
end $$;
do $$ begin
  insert into public.site_letters (site_id, title, data) values (current_setting('t.site_a')::uuid, 'kosong', '[]');
  raise exception 'FAIL: a letter that is not an object was saved';
exception when check_violation or insufficient_privilege then raise notice 'ok - v42: letter data must be an object';
end $$;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}', false);
update public.site_letters set title = 'dibajak' where true;
delete from public.site_letters where true;
select t_ok((select count(*) from public.site_letters) = 0, 'v42: others cannot read A''s letters');
do $$ begin
  insert into public.site_letters (site_id, title, data) values (current_setting('t.site_a')::uuid, 'titipan', '{}');
  raise exception 'FAIL: B saved a letter on A''s site';
exception when insufficient_privilege then raise notice 'ok - v42: others cannot save letters on A''s site';
end $$;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
select t_ok((select count(*) = 20 and bool_and(title <> 'dibajak') from public.site_letters), 'v42: others cannot change or delete A''s letters');
reset role;
update public.sites set plan = 'free', pro_until = null, package = null where slug = 'andi';
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', false);
do $$ begin
  update public.site_letters set title = 'diubah' where title = 'Lamaran 2';
  raise exception 'FAIL: a letter changed after the package lost letters';
exception when insufficient_privilege then raise notice 'ok - v42: after the package ends letters cannot be changed';
end $$;
delete from public.site_letters where title = 'Lamaran 2';
select t_ok((select count(*) from public.site_letters) = 19, 'v42: after the package ends the owner still reads and deletes letters');
reset role;
delete from public.site_letters;

-- ---------- v43: resume ATS CV templates ----------
select t_ok((select (features -> 'cv_templates') ?& array['ats-modern', 'ats-harvard', 'ats-pro', 'ats-compact'] and jsonb_array_length(features -> 'cv_templates') = 16
               from public.plan_catalog where id = 'lite'), 'v43: Lite has the 4 ATS CV templates (16 in all)');
select t_ok((select not (features -> 'cv_templates') ?| array['ats-modern', 'ats-harvard', 'ats-pro', 'ats-compact'] from public.plan_catalog where id = 'starter'),
  'v43: Starter keeps its 3 CV templates');
select t_ok((select features -> 'cv_templates' is null or jsonb_typeof(features -> 'cv_templates') = 'null' from public.plan_catalog where id = 'pro'),
  'v43: Pro still has every CV template');
select t_ok(public.cvcms_allowed(public.cvcms_package_features('lite') -> 'cv_templates', 'ats-harvard')
            and not public.cvcms_allowed(public.cvcms_trial_features() -> 'cv_templates', 'ats-harvard'),
  'v43: Lite may publish with an ATS template, the trial may not');

-- ---------- v44: bento and editorial site templates ----------
select t_ok((select status = 'testers' from public.feature_flags where key = 'templates-2027-02'), 'v44: the February 2027 templates start with testers');
select t_ok(public.cvcms_allowed(public.cvcms_package_features('pro') -> 'templates', 'musician')
            and not public.cvcms_allowed(public.cvcms_package_features('lite') -> 'templates', 'musician')
            and not public.cvcms_allowed(public.cvcms_package_features('starter') -> 'templates', 'journalist'),
  'v44: the new templates are Pro-only until the operator ticks them');

select 'ALL TENANT ISOLATION TESTS PASSED' as result;
