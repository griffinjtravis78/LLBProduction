-- MWDA (Midwestern Doula Association): doula profiles, directory, memberships,
-- and the learning platform (courses, SCORM progress, certificates).
-- One Supabase login works across LLB, the MWDA site and the LMS.
--
-- Plans (Stripe test mode, annual):
--   member  ($199.99) – listed in the directory AND free access to MWDA training
--   listing ($299.99) – listed in the directory only (doula trained elsewhere)

------------------------------------------------------------------------------
-- 1. Doula profiles (each doula edits only their own row)
------------------------------------------------------------------------------
create table if not exists public.doula_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  first_name text not null default '' check (char_length(first_name) <= 80),
  last_name text not null default '' check (char_length(last_name) <= 80),
  credentials text check (char_length(credentials) <= 120),
  photo_url text check (char_length(photo_url) <= 500),
  city text check (char_length(city) <= 80),
  state text check (char_length(state) <= 2),
  zip text check (char_length(zip) <= 10),
  service_radius_miles int check (service_radius_miles between 0 and 500),
  offers_virtual boolean not null default false,
  services text[] not null default '{}',
  languages text[] not null default '{English}',
  bio text check (char_length(bio) <= 4000),
  years_experience int check (years_experience between 0 and 80),
  outside_certifications text check (char_length(outside_certifications) <= 1000),
  public_email text check (char_length(public_email) <= 200),
  public_phone text check (char_length(public_phone) <= 40),
  website text check (char_length(website) <= 300),
  accepting_clients boolean not null default true,
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.doula_profiles enable row level security;

drop policy if exists "doula_profiles_select_own" on public.doula_profiles;
drop policy if exists "doula_profiles_insert_own" on public.doula_profiles;
drop policy if exists "doula_profiles_update_own" on public.doula_profiles;
create policy "doula_profiles_select_own" on public.doula_profiles
  for select to authenticated using ((select auth.uid()) = id);
create policy "doula_profiles_insert_own" on public.doula_profiles
  for insert to authenticated with check ((select auth.uid()) = id);
create policy "doula_profiles_update_own" on public.doula_profiles
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create or replace function private.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end; $$;

drop trigger if exists doula_profiles_touch on public.doula_profiles;
create trigger doula_profiles_touch before update on public.doula_profiles
  for each row execute function private.touch_updated_at();

------------------------------------------------------------------------------
-- 2. Memberships (written ONLY by the Stripe webhook / service role)
------------------------------------------------------------------------------
create table if not exists public.doula_memberships (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null check (plan in ('member', 'listing')),
  status text not null default 'incomplete',
  stripe_customer_id text unique,
  stripe_subscription_id text,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.doula_memberships enable row level security;
drop policy if exists "doula_memberships_select_own" on public.doula_memberships;
create policy "doula_memberships_select_own" on public.doula_memberships
  for select to authenticated using ((select auth.uid()) = user_id);
-- No insert/update/delete policies: customers can never change their own plan.

-- Active plan for a user ('member', 'listing' or null)
create or replace function private.doula_plan(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select m.plan from public.doula_memberships m
  where m.user_id = p_user
    and m.status in ('active', 'trialing', 'past_due')
    and (m.current_period_end is null or m.current_period_end > now());
$$;
revoke execute on function private.doula_plan(uuid) from public, anon;
grant execute on function private.doula_plan(uuid) to authenticated;

------------------------------------------------------------------------------
-- 3. Learning platform
------------------------------------------------------------------------------
create table if not exists public.lms_courses (
  id text primary key,                       -- slug, also the folder under mwda/learn/courses/
  title text not null,
  summary text,
  sco_count int not null check (sco_count > 0),
  members_only boolean not null default true,
  passing_score int not null default 80 check (passing_score between 0 and 100),
  certificate_years int not null default 2,
  is_certification boolean not null default false,   -- shows "MWDA Certified" in the directory
  sort int not null default 0,
  active boolean not null default true
);
alter table public.lms_courses enable row level security;
drop policy if exists "lms_courses_read" on public.lms_courses;
create policy "lms_courses_read" on public.lms_courses for select to anon, authenticated using (active);

insert into public.lms_courses (id, title, summary, sco_count, is_certification, sort) values
  ('professional-end-of-life-doula-certification',
   'Professional End-of-Life Doula Certification',
   'The MWDA core certification: scope and ethics, comfort and presence, vigil planning, legacy work, digital estate and fiduciary coordination, and bereavement support.',
   31, true, 1),
  ('facilitating-legacy-work',
   'Facilitating Legacy Work at the End of Life',
   'Dignity therapy, life review and ethical wills: how to guide clients and families through meaningful legacy projects.',
   15, false, 2)
on conflict (id) do update set title = excluded.title, summary = excluded.summary,
  sco_count = excluded.sco_count, is_certification = excluded.is_certification, sort = excluded.sort;

-- Per-lesson (SCO) progress, written by the SCORM player through the SCORM 1.2 API.
create table if not exists public.lms_sco_progress (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id text not null references public.lms_courses(id),
  sco_id text not null check (char_length(sco_id) <= 200),
  lesson_status text check (lesson_status in ('not attempted','incomplete','completed','passed','failed','browsed')),
  score_raw numeric check (score_raw between 0 and 100),
  lesson_location text check (char_length(lesson_location) <= 255),
  suspend_data text check (char_length(suspend_data) <= 65536),
  total_time text check (char_length(total_time) <= 20),
  cmi jsonb not null default '{}' check (pg_column_size(cmi) <= 131072),
  updated_at timestamptz not null default now(),
  primary key (user_id, course_id, sco_id)
);
alter table public.lms_sco_progress enable row level security;

create or replace function private.can_take_course(p_course text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.lms_courses c
    where c.id = p_course and c.active
      and (not c.members_only or private.doula_plan((select auth.uid())) = 'member')
  );
$$;
revoke execute on function private.can_take_course(text) from public, anon;
grant execute on function private.can_take_course(text) to authenticated;

drop policy if exists "lms_progress_select_own" on public.lms_sco_progress;
drop policy if exists "lms_progress_insert_member" on public.lms_sco_progress;
drop policy if exists "lms_progress_update_member" on public.lms_sco_progress;
create policy "lms_progress_select_own" on public.lms_sco_progress
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "lms_progress_insert_member" on public.lms_sco_progress
  for insert to authenticated
  with check ((select auth.uid()) = user_id and private.can_take_course(course_id));
create policy "lms_progress_update_member" on public.lms_sco_progress
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and private.can_take_course(course_id));

drop trigger if exists lms_progress_touch on public.lms_sco_progress;
create trigger lms_progress_touch before update on public.lms_sco_progress
  for each row execute function private.touch_updated_at();

-- Certificates: issued only by public.lms_issue_certificate (below).
create table if not exists public.lms_certificates (
  id uuid primary key default gen_random_uuid(),
  verify_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
  user_id uuid not null references auth.users(id) on delete cascade,
  course_id text not null references public.lms_courses(id),
  learner_name text not null,
  course_title text not null,
  score numeric,
  issued_at timestamptz not null default now(),
  expires_at timestamptz,
  unique (user_id, course_id)
);
alter table public.lms_certificates enable row level security;
drop policy if exists "lms_certificates_select_own" on public.lms_certificates;
create policy "lms_certificates_select_own" on public.lms_certificates
  for select to authenticated using ((select auth.uid()) = user_id);

-- Checks the learner's lesson results and issues (or re-issues) the certificate.
-- Rule: every lesson completed or passed, and the average of scored lessons
-- (quizzes) is at least the course passing score.
create or replace function public.lms_issue_certificate(p_course text)
returns public.lms_certificates
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  c public.lms_courses;
  v_done int; v_failed int; v_avg numeric; v_name text; v_cert public.lms_certificates;
begin
  if v_uid is null then raise exception 'Please sign in.'; end if;
  select * into c from public.lms_courses where id = p_course and active;
  if not found then raise exception 'Course not found.'; end if;
  if c.members_only and coalesce(private.doula_plan(v_uid), '') <> 'member' then
    raise exception 'MWDA membership required.';
  end if;

  select count(*) filter (where lesson_status in ('completed', 'passed')),
         count(*) filter (where lesson_status = 'failed'),
         avg(score_raw) filter (where score_raw is not null)
    into v_done, v_failed, v_avg
    from public.lms_sco_progress where user_id = v_uid and course_id = p_course;

  if v_done < c.sco_count or v_failed > 0 then
    raise exception 'Not finished yet: % of % lessons complete.', v_done, c.sco_count;
  end if;
  if v_avg is not null and v_avg < c.passing_score then
    raise exception 'Average quiz score % is below the passing score of %.', round(v_avg), c.passing_score;
  end if;

  select nullif(trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), '')
    into v_name from public.doula_profiles p where p.id = v_uid;
  if v_name is null then
    select nullif(trim(t.first_name || ' ' || t.last_name), '') into v_name from public.tenants t where t.id = v_uid;
  end if;

  insert into public.lms_certificates (user_id, course_id, learner_name, course_title, score, issued_at, expires_at)
  values (v_uid, p_course, coalesce(v_name, 'MWDA Learner'), c.title, round(v_avg), now(),
          now() + make_interval(years => c.certificate_years))
  on conflict (user_id, course_id) do update
    set learner_name = excluded.learner_name, score = excluded.score
  returning * into v_cert;
  return v_cert;
end; $$;
revoke execute on function public.lms_issue_certificate(text) from public, anon;
grant execute on function public.lms_issue_certificate(text) to authenticated;

-- Public certificate check (anyone with the code): no email or user id exposed.
create or replace function public.verify_certificate(p_code text)
returns table (learner_name text, course_title text, issued_at timestamptz, expires_at timestamptz, valid boolean)
language sql stable security definer set search_path = '' as $$
  select c.learner_name, c.course_title, c.issued_at, c.expires_at,
         (c.expires_at is null or c.expires_at > now())
  from public.lms_certificates c where c.verify_code = upper(trim(p_code));
$$;
grant execute on function public.verify_certificate(text) to anon, authenticated;

------------------------------------------------------------------------------
-- 4. Public directory (only published profiles with an active plan)
------------------------------------------------------------------------------
create or replace function public.search_doulas(p_state text default null, p_query text default null)
returns table (
  id uuid, first_name text, last_name text, credentials text, photo_url text,
  city text, state text, service_radius_miles int, offers_virtual boolean,
  services text[], languages text[], bio text, years_experience int,
  accepting_clients boolean, plan text, mwda_certified boolean
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.first_name, p.last_name, p.credentials, p.photo_url,
         p.city, p.state, p.service_radius_miles, p.offers_virtual,
         p.services, p.languages, left(p.bio, 280), p.years_experience,
         p.accepting_clients, private.doula_plan(p.id),
         exists (select 1 from public.lms_certificates c join public.lms_courses k on k.id = c.course_id
                 where c.user_id = p.id and k.is_certification and (c.expires_at is null or c.expires_at > now()))
  from public.doula_profiles p
  where p.published
    and private.doula_plan(p.id) is not null
    and (p_state is null or p_state = '' or p.state = upper(p_state))
    and (p_query is null or p_query = '' or
         (p.first_name || ' ' || p.last_name || ' ' || coalesce(p.city, '') || ' ' ||
          array_to_string(p.services, ' ') || ' ' || coalesce(p.bio, '')) ilike '%' || p_query || '%')
  order by (private.doula_plan(p.id) = 'member') desc, p.last_name, p.first_name
  limit 100;
$$;
grant execute on function public.search_doulas(text, text) to anon, authenticated;

create or replace function public.get_doula(p_id uuid)
returns table (
  id uuid, first_name text, last_name text, credentials text, photo_url text,
  city text, state text, zip text, service_radius_miles int, offers_virtual boolean,
  services text[], languages text[], bio text, years_experience int, outside_certifications text,
  public_email text, public_phone text, website text, accepting_clients boolean,
  plan text, mwda_certified boolean, certificates jsonb
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.first_name, p.last_name, p.credentials, p.photo_url,
         p.city, p.state, p.zip, p.service_radius_miles, p.offers_virtual,
         p.services, p.languages, p.bio, p.years_experience, p.outside_certifications,
         p.public_email, p.public_phone, p.website, p.accepting_clients,
         private.doula_plan(p.id),
         exists (select 1 from public.lms_certificates c join public.lms_courses k on k.id = c.course_id
                 where c.user_id = p.id and k.is_certification and (c.expires_at is null or c.expires_at > now())),
         coalesce((select jsonb_agg(jsonb_build_object('course', c.course_title, 'issued', c.issued_at,
                    'expires', c.expires_at, 'code', c.verify_code) order by c.issued_at)
                   from public.lms_certificates c where c.user_id = p.id
                     and (c.expires_at is null or c.expires_at > now())), '[]'::jsonb)
  from public.doula_profiles p
  where p.id = p_id and p.published and private.doula_plan(p.id) is not null;
$$;
grant execute on function public.get_doula(uuid) to anon, authenticated;

------------------------------------------------------------------------------
-- 5. Profile photos (public read; each doula writes only their own folder)
------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('doula-photos', 'doula-photos', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = 2097152,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "doula_photos_insert_own" on storage.objects;
drop policy if exists "doula_photos_update_own" on storage.objects;
drop policy if exists "doula_photos_delete_own" on storage.objects;
create policy "doula_photos_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'doula-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "doula_photos_update_own" on storage.objects for update to authenticated
  using (bucket_id = 'doula-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "doula_photos_delete_own" on storage.objects for delete to authenticated
  using (bucket_id = 'doula-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

------------------------------------------------------------------------------
-- 6. Sign-up: doulas who join through the MWDA site get a starter profile.
--    (Everyone still gets an LLB account row, so one login works everywhere.)
------------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  insert into public.tenants (id, first_name, last_name, city, state, role, tier)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'first_name', 'New'),
    coalesce(new.raw_user_meta_data ->> 'last_name', 'User'),
    coalesce(new.raw_user_meta_data ->> 'city', 'Pending'),
    coalesce(new.raw_user_meta_data ->> 'state', 'MO'),
    case when new.raw_user_meta_data ->> 'app' = 'mwda' then 'doula' else 'customer' end,
    0
  );
  if new.raw_user_meta_data ->> 'app' = 'mwda' then
    insert into public.doula_profiles (id, first_name, last_name, city, state)
    values (
      new.id,
      coalesce(new.raw_user_meta_data ->> 'first_name', ''),
      coalesce(new.raw_user_meta_data ->> 'last_name', ''),
      new.raw_user_meta_data ->> 'city',
      left(new.raw_user_meta_data ->> 'state', 2)
    ) on conflict (id) do nothing;
  end if;
  return new;
end; $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
