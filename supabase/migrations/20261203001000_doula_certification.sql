-- MWDA doula certification: private onboarding records, signed agreements,
-- reviewer role, audit log, certification rules, and directory badges.
-- Private data (home address, ID result, background result, insurance policy)
-- is visible only to the doula and MWDA reviewers; the public directory shows
-- only badges (Certified, Insured, course badges), email and hourly rate.

------------------------------------------------------------------------------
-- 1. Reviewers (MWDA staff), matched by sign-in email
------------------------------------------------------------------------------
create table if not exists public.mwda_staff (
  email text primary key check (email = lower(email)),
  role text not null default 'reviewer' check (role in ('reviewer', 'admin')),
  added_at timestamptz not null default now()
);
alter table public.mwda_staff enable row level security;   -- no policies: read only through functions
-- First admin: the founder account that owns this project (by account id, not address).
insert into public.mwda_staff (email, role)
  select lower(u.email), 'admin' from auth.users u where u.id = '8fd9ec4a-e774-4cdc-868b-6a0bfb0b6c2d'
on conflict (email) do nothing;

create or replace function private.is_mwda_staff()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.mwda_staff s
                 where s.email = lower(coalesce((select auth.jwt()) ->> 'email', '')));
$$;
revoke execute on function private.is_mwda_staff() from public, anon;
grant execute on function private.is_mwda_staff() to authenticated;

create or replace function public.am_i_mwda_staff()
returns boolean language sql stable security definer set search_path = '' as $$ select private.is_mwda_staff(); $$;
revoke execute on function public.am_i_mwda_staff() from public, anon;
grant execute on function public.am_i_mwda_staff() to authenticated;

-- Admins add or remove reviewers from the reviewer console.
create or replace function public.mwda_admin_set_staff(p_email text, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.mwda_staff s where s.role = 'admin'
                 and s.email = lower(coalesce((select auth.jwt()) ->> 'email', ''))) then
    raise exception 'MWDA admins only.';
  end if;
  if p_role is null then
    delete from public.mwda_staff where email = lower(trim(p_email))
      and email <> lower(coalesce((select auth.jwt()) ->> 'email', ''));   -- can't remove yourself
  else
    if p_role not in ('reviewer', 'admin') then raise exception 'Role must be reviewer or admin.'; end if;
    if lower(trim(p_email)) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid email.'; end if;
    insert into public.mwda_staff (email, role) values (lower(trim(p_email)), p_role)
      on conflict (email) do update set role = excluded.role;
  end if;
end; $$;
revoke execute on function public.mwda_admin_set_staff(text, text) from public, anon;
grant execute on function public.mwda_admin_set_staff(text, text) to authenticated;

create or replace function public.mwda_admin_staff_list()
returns table (email text, role text, added_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_mwda_staff() then raise exception 'MWDA reviewers only.'; end if;
  return query select s.email, s.role, s.added_at from public.mwda_staff s order by s.added_at;
end; $$;
revoke execute on function public.mwda_admin_staff_list() from public, anon;
grant execute on function public.mwda_admin_staff_list() to authenticated;

------------------------------------------------------------------------------
-- 2. Public profile additions
------------------------------------------------------------------------------
alter table public.doula_profiles add column if not exists hourly_rate numeric(7,2)
  check (hourly_rate is null or hourly_rate between 0 and 1000);

------------------------------------------------------------------------------
-- 3. Documents the doula signs (text lives in mwda/legal/, versioned here)
------------------------------------------------------------------------------
create table if not exists public.mwda_documents (
  key text primary key,
  title text not null,
  version text not null,
  sort int not null default 0
);
alter table public.mwda_documents enable row level security;
drop policy if exists "mwda_documents_read" on public.mwda_documents;
create policy "mwda_documents_read" on public.mwda_documents for select to anon, authenticated using (true);
insert into public.mwda_documents (key, title, version, sort) values
  ('program_disclosure', 'Certification Program Disclosure and Acknowledgment', '2026-12-03', 1),
  ('background_disclosure', 'Background Check Disclosure', '2026-12-03', 2),
  ('background_authorization', 'Background Check and Ongoing Monitoring Authorization', '2026-12-03', 3),
  ('doula_agreement', 'MWDA Doula Agreement', '2026-12-03', 4),
  ('listing_consent', 'Directory Listing Consent', '2026-12-03', 5),
  ('privacy_notice', 'Doula Privacy Notice', '2026-12-03', 6)
on conflict (key) do update set title = excluded.title, version = excluded.version, sort = excluded.sort;

create table if not exists public.doula_agreements (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  doc_key text not null references public.mwda_documents(key),
  doc_version text not null,
  signed_name text not null check (char_length(trim(signed_name)) between 3 and 160),
  signed_at timestamptz not null default now(),
  user_agent text check (char_length(user_agent) <= 400)
);
alter table public.doula_agreements enable row level security;
drop policy if exists "doula_agreements_read" on public.doula_agreements;
drop policy if exists "doula_agreements_sign" on public.doula_agreements;
create policy "doula_agreements_read" on public.doula_agreements for select to authenticated
  using ((select auth.uid()) = user_id or private.is_mwda_staff());
create policy "doula_agreements_sign" on public.doula_agreements for insert to authenticated
  with check ((select auth.uid()) = user_id and signed_at > now() - interval '1 minute');

------------------------------------------------------------------------------
-- 4. Private onboarding record
------------------------------------------------------------------------------
create table if not exists public.doula_onboarding (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  legal_first text check (char_length(legal_first) <= 80),
  legal_middle text check (char_length(legal_middle) <= 80),
  legal_last text check (char_length(legal_last) <= 80),
  home_street text check (char_length(home_street) <= 160),
  home_city text check (char_length(home_city) <= 80),
  home_state text check (char_length(home_state) <= 2),
  home_zip text check (char_length(home_zip) <= 10),
  personal_phone text check (char_length(personal_phone) <= 40),
  -- driver's license verification (Stripe Identity). No license number or images are stored.
  id_status text not null default 'not_started' check (id_status in ('not_started','pending','verified','requires_input','canceled')),
  id_session_id text,
  id_verified_at timestamptz,
  id_name_match boolean,
  bg_status text not null default 'not_started' check (bg_status in
    ('not_started','consented','in_progress','clear','consider','pre_adverse','cleared_after_review','denied')),
  bg_consented_at timestamptz,
  bg_vendor text,
  bg_report_ref text,
  bg_completed_at timestamptz,
  monitoring_enrolled boolean not null default false,
  monitoring_alert_open boolean not null default false,
  ins_policy_type text check (char_length(ins_policy_type) <= 80),
  ins_carrier text check (char_length(ins_carrier) <= 120),
  ins_policy_number text check (char_length(ins_policy_number) <= 60),
  ins_per_occurrence numeric(12,2) check (ins_per_occurrence >= 0),
  ins_aggregate numeric(12,2) check (ins_aggregate >= 0),
  ins_effective date,
  ins_expires date,
  ins_coi_path text check (char_length(ins_coi_path) <= 300),
  ins_status text not null default 'missing' check (ins_status in ('missing','submitted','verified','rejected')),
  cert_status text not null default 'applicant' check (cert_status in
    ('applicant','submitted','needs_fix','in_review','certified','suspended','revoked','denied')),
  status_note text check (char_length(status_note) <= 2000),
  submitted_at timestamptz,
  certified_at timestamptz,
  certified_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.doula_onboarding enable row level security;
drop policy if exists "doula_onboarding_read" on public.doula_onboarding;
drop policy if exists "doula_onboarding_insert_own" on public.doula_onboarding;
drop policy if exists "doula_onboarding_update_own" on public.doula_onboarding;
create policy "doula_onboarding_read" on public.doula_onboarding for select to authenticated
  using ((select auth.uid()) = user_id or private.is_mwda_staff());
create policy "doula_onboarding_insert_own" on public.doula_onboarding for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "doula_onboarding_update_own" on public.doula_onboarding for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Doulas may only write their own contact and insurance fields; every status
-- column is changed only by the review functions or the Stripe webhook.
revoke insert, update on public.doula_onboarding from anon, authenticated;
grant insert (user_id) on public.doula_onboarding to authenticated;
grant update (legal_first, legal_middle, legal_last, home_street, home_city, home_state, home_zip, personal_phone,
  ins_policy_type, ins_carrier, ins_policy_number, ins_per_occurrence, ins_aggregate, ins_effective, ins_expires, ins_coi_path)
  on public.doula_onboarding to authenticated;

create or replace function private.onboarding_before_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if current_user = 'authenticated' and (
       new.ins_policy_type is distinct from old.ins_policy_type or new.ins_carrier is distinct from old.ins_carrier
    or new.ins_policy_number is distinct from old.ins_policy_number or new.ins_per_occurrence is distinct from old.ins_per_occurrence
    or new.ins_aggregate is distinct from old.ins_aggregate or new.ins_effective is distinct from old.ins_effective
    or new.ins_expires is distinct from old.ins_expires or new.ins_coi_path is distinct from old.ins_coi_path) then
    new.ins_status := case when new.ins_carrier is not null and new.ins_policy_number is not null and new.ins_expires is not null
                           then 'submitted' else 'missing' end;
  end if;
  return new;
end; $$;
drop trigger if exists doula_onboarding_before_update on public.doula_onboarding;
create trigger doula_onboarding_before_update before update on public.doula_onboarding
  for each row execute function private.onboarding_before_update();

------------------------------------------------------------------------------
-- 5. Review log (staff only)
------------------------------------------------------------------------------
create table if not exists public.doula_review_log (
  id bigint generated always as identity primary key,
  doula_id uuid not null references auth.users(id) on delete cascade,
  actor_email text,
  action text not null,
  detail text check (char_length(detail) <= 4000),
  created_at timestamptz not null default now()
);
alter table public.doula_review_log enable row level security;
drop policy if exists "doula_review_log_staff" on public.doula_review_log;
create policy "doula_review_log_staff" on public.doula_review_log for select to authenticated using (private.is_mwda_staff());

create or replace function private.log_review(p_doula uuid, p_action text, p_detail text)
returns void language sql security definer set search_path = '' as $$
  insert into public.doula_review_log (doula_id, actor_email, action, detail)
  values (p_doula, coalesce((select auth.jwt()) ->> 'email', 'system'), p_action, p_detail);
$$;
revoke execute on function private.log_review(uuid, text, text) from public, anon, authenticated;

------------------------------------------------------------------------------
-- 6. Private documents (insurance certificate, outside certifications)
------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('doula-private', 'doula-private', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = 10485760,
  allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png'];

drop policy if exists "doula_private_insert_own" on storage.objects;
drop policy if exists "doula_private_read_own_or_staff" on storage.objects;
drop policy if exists "doula_private_update_own" on storage.objects;
create policy "doula_private_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'doula-private' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "doula_private_update_own" on storage.objects for update to authenticated
  using (bucket_id = 'doula-private' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "doula_private_read_own_or_staff" on storage.objects for select to authenticated
  using (bucket_id = 'doula-private' and ((storage.foldername(name))[1] = (select auth.uid())::text or private.is_mwda_staff()));

------------------------------------------------------------------------------
-- 7. Courses required for certification (the LLB course is "coming soon")
------------------------------------------------------------------------------
alter table public.lms_courses add column if not exists required_for_certification boolean not null default false;
update public.lms_courses set required_for_certification = true
  where id in ('professional-end-of-life-doula-certification', 'facilitating-legacy-work');
insert into public.lms_courses (id, title, summary, sco_count, members_only, passing_score, certificate_years,
  is_certification, sort, active, required_for_certification)
values ('llb-software-for-doulas', 'Using Life • Legacy • Bereavement with Your Clients',
  'How to set up LLB for clients and families, work inside granted modules, protect sensitive information, and support proxies after a passing.',
  1, true, 80, 1, false, 3, false, true)
on conflict (id) do update set title = excluded.title, summary = excluded.summary, required_for_certification = true;

------------------------------------------------------------------------------
-- 8. Certification rules
------------------------------------------------------------------------------
create or replace function private.certification_checklist(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  o public.doula_onboarding; p public.doula_profiles; v_agreements boolean; v_training jsonb; v_training_ok boolean;
begin
  select * into o from public.doula_onboarding where user_id = p_user;
  select * into p from public.doula_profiles where id = p_user;
  select bool_and(exists (select 1 from public.doula_agreements a where a.user_id = p_user and a.doc_key = d.key and a.doc_version = d.version))
    into v_agreements from public.mwda_documents d;
  select coalesce(jsonb_agg(jsonb_build_object('course', c.id, 'title', c.title, 'available', c.active,
           'done', exists (select 1 from public.lms_certificates x where x.user_id = p_user and x.course_id = c.id
                           and (x.expires_at is null or x.expires_at > now()))) order by c.sort), '[]'::jsonb)
    into v_training from public.lms_courses c where c.required_for_certification;
  select coalesce(bool_and((t ->> 'done')::boolean), true) into v_training_ok from jsonb_array_elements(v_training) t;
  return jsonb_build_object(
    'membership', coalesce(private.doula_plan(p_user) = 'member', false),
    'agreements', coalesce(v_agreements, false),
    'contact', coalesce(o.user_id is not null and coalesce(o.legal_first, '') <> '' and coalesce(o.legal_last, '') <> ''
               and coalesce(o.home_street, '') <> '' and coalesce(o.home_city, '') <> '' and coalesce(o.home_state, '') <> ''
               and coalesce(o.home_zip, '') <> '' and coalesce(o.personal_phone, '') <> ''
               and coalesce(p.public_email, '') <> '' and p.hourly_rate is not null, false),
    'identity', coalesce(o.id_status = 'verified', false),
    'background', coalesce(o.bg_status in ('clear', 'cleared_after_review'), false),
    'insurance', coalesce(o.ins_status = 'verified' and o.ins_expires >= current_date, false),
    'training', v_training_ok,
    'training_detail', v_training
  );
end; $$;
revoke execute on function private.certification_checklist(uuid) from public, anon, authenticated;

create or replace function private.checklist_complete(c jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce((c ->> 'membership')::boolean and (c ->> 'agreements')::boolean and (c ->> 'contact')::boolean
     and (c ->> 'identity')::boolean and (c ->> 'background')::boolean and (c ->> 'insurance')::boolean
     and (c ->> 'training')::boolean, false);
$$;

create or replace function private.is_certified(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.doula_onboarding o
    where o.user_id = p_user and o.cert_status = 'certified' and o.certified_until > now()
      and o.ins_status = 'verified' and o.ins_expires >= current_date
      and o.bg_status in ('clear', 'cleared_after_review')
      and private.doula_plan(p_user) = 'member');
$$;
revoke execute on function private.is_certified(uuid) from public, anon, authenticated;

create or replace function public.my_certification_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); o public.doula_onboarding;
begin
  if v_uid is null then raise exception 'Please sign in.'; end if;
  select * into o from public.doula_onboarding where user_id = v_uid;
  return jsonb_build_object('checklist', private.certification_checklist(v_uid),
    'certified', private.is_certified(v_uid), 'cert_status', coalesce(o.cert_status, 'applicant'),
    'certified_until', o.certified_until, 'status_note', o.status_note);
end; $$;
revoke execute on function public.my_certification_status() from public, anon;
grant execute on function public.my_certification_status() to authenticated;

create or replace function public.mwda_background_consent()
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'Please sign in.'; end if;
  if not exists (select 1 from public.doula_agreements a join public.mwda_documents d on d.key = a.doc_key and d.version = a.doc_version
                 where a.user_id = v_uid and a.doc_key = 'background_disclosure')
     or not exists (select 1 from public.doula_agreements a join public.mwda_documents d on d.key = a.doc_key and d.version = a.doc_version
                 where a.user_id = v_uid and a.doc_key = 'background_authorization') then
    raise exception 'Please read the Background Check Disclosure and sign the Authorization first.';
  end if;
  insert into public.doula_onboarding (user_id) values (v_uid) on conflict (user_id) do nothing;
  update public.doula_onboarding set bg_status = 'consented', bg_consented_at = now()
    where user_id = v_uid and bg_status = 'not_started';
  perform private.log_review(v_uid, 'background_consent', 'Doula signed background disclosure and authorization');
end; $$;
revoke execute on function public.mwda_background_consent() from public, anon;
grant execute on function public.mwda_background_consent() to authenticated;

create or replace function public.mwda_submit_for_review()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); c jsonb;
begin
  if v_uid is null then raise exception 'Please sign in.'; end if;
  c := private.certification_checklist(v_uid);
  if not (c ->> 'membership')::boolean or not (c ->> 'agreements')::boolean or not (c ->> 'contact')::boolean then
    raise exception 'Finish your membership, agreements and contact details before submitting.';
  end if;
  update public.doula_onboarding set cert_status = 'submitted', submitted_at = now(), status_note = null
    where user_id = v_uid and cert_status in ('applicant', 'needs_fix');
  perform private.log_review(v_uid, 'submitted', 'Doula submitted application for review');
  return c;
end; $$;
revoke execute on function public.mwda_submit_for_review() from public, anon;
grant execute on function public.mwda_submit_for_review() to authenticated;

------------------------------------------------------------------------------
-- 9. Reviewer functions (staff only; every action is logged)
------------------------------------------------------------------------------
create or replace function private.require_staff()
returns void language plpgsql stable security definer set search_path = '' as $$
begin if not private.is_mwda_staff() then raise exception 'MWDA reviewers only.'; end if; end; $$;
revoke execute on function private.require_staff() from public, anon;
grant execute on function private.require_staff() to authenticated;

create or replace function public.mwda_admin_list()
returns table (user_id uuid, name text, email text, city text, state text, plan text, cert_status text,
  certified boolean, certified_until timestamptz, id_status text, bg_status text, ins_status text, ins_expires date,
  monitoring_alert_open boolean, submitted_at timestamptz, checklist jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff();
  return query
  select p.id, trim(p.first_name || ' ' || p.last_name), u.email::text, p.city, p.state, private.doula_plan(p.id),
         coalesce(o.cert_status, 'applicant'), private.is_certified(p.id), o.certified_until,
         coalesce(o.id_status, 'not_started'), coalesce(o.bg_status, 'not_started'), coalesce(o.ins_status, 'missing'),
         o.ins_expires, coalesce(o.monitoring_alert_open, false), o.submitted_at, private.certification_checklist(p.id)
  from public.doula_profiles p join auth.users u on u.id = p.id
  left join public.doula_onboarding o on o.user_id = p.id
  order by coalesce(o.monitoring_alert_open, false) desc, o.submitted_at desc nulls last, p.last_name;
end; $$;
revoke execute on function public.mwda_admin_list() from public, anon;
grant execute on function public.mwda_admin_list() to authenticated;

create or replace function public.mwda_admin_detail(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff();
  return jsonb_build_object(
    'email', (select email from auth.users where id = p_user),
    'profile', (select to_jsonb(p) from public.doula_profiles p where p.id = p_user),
    'onboarding', (select to_jsonb(o) from public.doula_onboarding o where o.user_id = p_user),
    'membership', (select to_jsonb(m) - 'stripe_customer_id' from public.doula_memberships m where m.user_id = p_user),
    'agreements', (select coalesce(jsonb_agg(to_jsonb(a) order by a.signed_at), '[]'::jsonb) from public.doula_agreements a where a.user_id = p_user),
    'certificates', (select coalesce(jsonb_agg(jsonb_build_object('course', c.course_title, 'score', c.score, 'issued', c.issued_at,
                      'expires', c.expires_at, 'code', c.verify_code)), '[]'::jsonb) from public.lms_certificates c where c.user_id = p_user),
    'log', (select coalesce(jsonb_agg(to_jsonb(l) order by l.created_at desc), '[]'::jsonb) from public.doula_review_log l where l.doula_id = p_user),
    'checklist', private.certification_checklist(p_user),
    'certified', private.is_certified(p_user)
  );
end; $$;
revoke execute on function public.mwda_admin_detail(uuid) from public, anon;
grant execute on function public.mwda_admin_detail(uuid) to authenticated;

create or replace function public.mwda_admin_set_background(p_user uuid, p_status text, p_vendor text, p_report_ref text, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_staff();
  if p_status not in ('in_progress', 'clear', 'consider', 'pre_adverse', 'cleared_after_review', 'denied') then
    raise exception 'Unknown background status %', p_status;
  end if;
  insert into public.doula_onboarding (user_id) values (p_user) on conflict (user_id) do nothing;
  update public.doula_onboarding set bg_status = p_status, bg_vendor = coalesce(nullif(p_vendor, ''), bg_vendor),
    bg_report_ref = coalesce(nullif(p_report_ref, ''), bg_report_ref),
    bg_completed_at = case when p_status in ('clear', 'consider', 'cleared_after_review', 'denied') then now() else bg_completed_at end
  where user_id = p_user;
  if p_status = 'denied' then
    update public.doula_onboarding set cert_status = 'denied', monitoring_enrolled = false where user_id = p_user;
  end if;
  perform private.log_review(p_user, 'background_' || p_status, concat_ws(' · ', nullif(p_vendor, ''), nullif(p_report_ref, ''), nullif(p_note, '')));
end; $$;
revoke execute on function public.mwda_admin_set_background(uuid, text, text, text, text) from public, anon;
grant execute on function public.mwda_admin_set_background(uuid, text, text, text, text) to authenticated;

create or replace function public.mwda_admin_set_insurance(p_user uuid, p_status text, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_staff();
  if p_status not in ('verified', 'rejected') then raise exception 'Use verified or rejected.'; end if;
  update public.doula_onboarding set ins_status = p_status where user_id = p_user;
  perform private.log_review(p_user, 'insurance_' || p_status, p_note);
end; $$;
revoke execute on function public.mwda_admin_set_insurance(uuid, text, text) from public, anon;
grant execute on function public.mwda_admin_set_insurance(uuid, text, text) to authenticated;

create or replace function public.mwda_admin_monitoring(p_user uuid, p_enrolled boolean, p_alert_open boolean, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_staff();
  insert into public.doula_onboarding (user_id) values (p_user) on conflict (user_id) do nothing;
  update public.doula_onboarding set monitoring_enrolled = coalesce(p_enrolled, monitoring_enrolled),
    monitoring_alert_open = coalesce(p_alert_open, monitoring_alert_open) where user_id = p_user;
  perform private.log_review(p_user, case when p_alert_open then 'monitoring_alert_received'
    when p_alert_open = false then 'monitoring_alert_closed' when p_enrolled then 'monitoring_enrolled' else 'monitoring_stopped' end, p_note);
end; $$;
revoke execute on function public.mwda_admin_monitoring(uuid, boolean, boolean, text) from public, anon;
grant execute on function public.mwda_admin_monitoring(uuid, boolean, boolean, text) to authenticated;

create or replace function public.mwda_admin_decide(p_user uuid, p_decision text, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c jsonb := private.certification_checklist(p_user);
begin
  perform private.require_staff();
  insert into public.doula_onboarding (user_id) values (p_user) on conflict (user_id) do nothing;
  if p_decision = 'certify' then
    if not private.checklist_complete(c) then
      raise exception 'Not every requirement is complete yet: %', c - 'training_detail';
    end if;
    update public.doula_onboarding set cert_status = 'certified', certified_at = now(),
      certified_until = now() + interval '1 year', status_note = null, monitoring_enrolled = true, monitoring_alert_open = false
      where user_id = p_user;
  elsif p_decision = 'in_review' then
    update public.doula_onboarding set cert_status = 'in_review' where user_id = p_user;
  elsif p_decision = 'needs_fix' then
    if coalesce(trim(p_note), '') = '' then raise exception 'Tell the doula what to fix.'; end if;
    update public.doula_onboarding set cert_status = 'needs_fix', status_note = p_note where user_id = p_user;
  elsif p_decision in ('suspend', 'revoke', 'deny') then
    if coalesce(trim(p_note), '') = '' then raise exception 'A reason is required.'; end if;
    update public.doula_onboarding set cert_status = case p_decision when 'suspend' then 'suspended' when 'revoke' then 'revoked' else 'denied' end,
      status_note = p_note, monitoring_enrolled = case when p_decision = 'suspend' then monitoring_enrolled else false end
      where user_id = p_user;
  elsif p_decision = 'reinstate' then
    update public.doula_onboarding set cert_status = 'certified', status_note = null
      where user_id = p_user and certified_until > now();
  else
    raise exception 'Unknown decision %', p_decision;
  end if;
  perform private.log_review(p_user, p_decision, p_note);
  return jsonb_build_object('certified', private.is_certified(p_user));
end; $$;
revoke execute on function public.mwda_admin_decide(uuid, text, text) from public, anon;
grant execute on function public.mwda_admin_decide(uuid, text, text) to authenticated;

------------------------------------------------------------------------------
-- 10. Directory: rate, Certified, Insured and course badges
------------------------------------------------------------------------------
drop function if exists public.search_doulas(text, text);
create function public.search_doulas(p_state text default null, p_query text default null)
returns table (
  id uuid, first_name text, last_name text, credentials text, photo_url text,
  city text, state text, service_radius_miles int, offers_virtual boolean,
  services text[], languages text[], bio text, years_experience int,
  accepting_clients boolean, plan text, mwda_certified boolean, certified_until timestamptz,
  insured boolean, hourly_rate numeric, badges jsonb
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.first_name, p.last_name, p.credentials, p.photo_url,
         p.city, p.state, p.service_radius_miles, p.offers_virtual,
         p.services, p.languages, left(p.bio, 280), p.years_experience,
         p.accepting_clients, private.doula_plan(p.id),
         private.is_certified(p.id),
         case when private.is_certified(p.id) then o.certified_until end,
         coalesce(o.ins_status = 'verified' and o.ins_expires >= current_date, false),
         p.hourly_rate,
         coalesce((select jsonb_agg(c.course_title order by c.issued_at) from public.lms_certificates c
                   where c.user_id = p.id and (c.expires_at is null or c.expires_at > now())), '[]'::jsonb)
  from public.doula_profiles p
  left join public.doula_onboarding o on o.user_id = p.id
  where p.published
    and private.doula_plan(p.id) is not null
    and coalesce(o.cert_status, 'applicant') not in ('suspended', 'revoked', 'denied')
    and (p_state is null or p_state = '' or p.state = upper(p_state))
    and (p_query is null or p_query = '' or
         (p.first_name || ' ' || p.last_name || ' ' || coalesce(p.city, '') || ' ' ||
          array_to_string(p.services, ' ') || ' ' || coalesce(p.bio, '')) ilike '%' || p_query || '%')
  order by private.is_certified(p.id) desc, (private.doula_plan(p.id) = 'member') desc, p.last_name, p.first_name
  limit 100;
$$;
grant execute on function public.search_doulas(text, text) to anon, authenticated;

drop function if exists public.get_doula(uuid);
create function public.get_doula(p_id uuid)
returns table (
  id uuid, first_name text, last_name text, credentials text, photo_url text,
  city text, state text, zip text, service_radius_miles int, offers_virtual boolean,
  services text[], languages text[], bio text, years_experience int, outside_certifications text,
  public_email text, public_phone text, website text, accepting_clients boolean,
  plan text, mwda_certified boolean, certified_until timestamptz, insured boolean, hourly_rate numeric,
  certificates jsonb
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.first_name, p.last_name, p.credentials, p.photo_url,
         p.city, p.state, p.zip, p.service_radius_miles, p.offers_virtual,
         p.services, p.languages, p.bio, p.years_experience, p.outside_certifications,
         p.public_email, p.public_phone, p.website, p.accepting_clients,
         private.doula_plan(p.id),
         private.is_certified(p.id),
         case when private.is_certified(p.id) then o.certified_until end,
         coalesce(o.ins_status = 'verified' and o.ins_expires >= current_date, false),
         p.hourly_rate,
         coalesce((select jsonb_agg(jsonb_build_object('course', c.course_title, 'issued', c.issued_at,
                    'expires', c.expires_at, 'code', c.verify_code) order by c.issued_at)
                   from public.lms_certificates c where c.user_id = p.id
                     and (c.expires_at is null or c.expires_at > now())), '[]'::jsonb)
  from public.doula_profiles p
  left join public.doula_onboarding o on o.user_id = p.id
  where p.id = p_id and p.published and private.doula_plan(p.id) is not null
    and coalesce(o.cert_status, 'applicant') not in ('suspended', 'revoked', 'denied');
$$;
grant execute on function public.get_doula(uuid) to anon, authenticated;
