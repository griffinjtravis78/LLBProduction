-- Family intake: people looking for a doula (or asking for a specific one).
-- Anyone can submit (signed in or not) through public.submit_care_request.
-- Only MWDA reviewers see requests; a requested doula sees a request only if
-- the family agreed to share it with that doula.

create table if not exists public.care_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  requester_user_id uuid references auth.users(id) on delete set null,
  -- contact
  first_name text not null check (char_length(first_name) between 1 and 80),
  last_name text not null check (char_length(last_name) between 1 and 80),
  street text check (char_length(street) <= 160),
  city text not null check (char_length(city) between 1 and 80),
  state text not null check (char_length(state) = 2),
  zip text not null check (char_length(zip) between 5 and 10),
  phone text not null check (char_length(phone) between 7 and 40),
  email text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 200),
  preferred_contact text not null default 'phone' check (preferred_contact in ('phone', 'text', 'email')),
  best_time text check (char_length(best_time) <= 80),
  -- who needs support
  request_for text not null check (request_for in ('myself', 'loved_one')),
  person_name text check (char_length(person_name) <= 120),
  person_relationship text check (char_length(person_relationship) <= 60),
  person_city text check (char_length(person_city) <= 80),
  person_state text check (char_length(person_state) <= 2),
  care_setting text check (care_setting in ('home', 'family_home', 'hospital', 'hospice_house', 'nursing_facility', 'assisted_living', 'other', 'unsure')),
  on_hospice text check (on_hospice in ('yes', 'no', 'unsure')),
  timeframe text not null check (timeframe in ('now', 'weeks', 'months', 'planning_ahead', 'after_a_death')),
  -- what they need
  needs text[] not null default '{}' check (cardinality(needs) between 1 and 20),
  llb_account text not null check (llb_account in ('yes', 'no', 'not_sure')),
  llb_interest boolean not null default false,
  languages text check (char_length(languages) <= 120),
  cultural_spiritual text check (char_length(cultural_spiritual) <= 500),
  virtual_ok boolean not null default false,
  budget text check (budget in ('under_40', '40_to_60', '60_to_80', 'over_80', 'not_sure', 'need_low_cost')),
  doula_preferences text check (char_length(doula_preferences) <= 500),
  how_heard text check (char_length(how_heard) <= 120),
  notes text check (char_length(notes) <= 3000),
  requested_doula_id uuid references auth.users(id) on delete set null,
  -- consent
  disclosure_version text not null,
  consent_share_with_doula boolean not null default false,
  consent_contact boolean not null check (consent_contact),
  -- handling
  status text not null default 'new' check (status in ('new', 'contacted', 'matched', 'closed')),
  assigned_doula_id uuid references auth.users(id) on delete set null,
  staff_notes text check (char_length(staff_notes) <= 4000),
  updated_at timestamptz not null default now()
);
alter table public.care_requests enable row level security;
-- No direct table access for anyone; everything goes through the functions below.

create or replace function public.submit_care_request(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_doula uuid;
begin
  if coalesce(p ->> 'website', '') <> '' then return gen_random_uuid(); end if;   -- spam trap (hidden field)
  v_doula := nullif(p ->> 'requested_doula_id', '')::uuid;
  if v_doula is not null and not exists (select 1 from public.doula_profiles d where d.id = v_doula and d.published) then
    v_doula := null;
  end if;
  insert into public.care_requests (requester_user_id, first_name, last_name, street, city, state, zip, phone, email,
    preferred_contact, best_time, request_for, person_name, person_relationship, person_city, person_state,
    care_setting, on_hospice, timeframe, needs, llb_account, llb_interest, languages, cultural_spiritual,
    virtual_ok, budget, doula_preferences, how_heard, notes, requested_doula_id, disclosure_version,
    consent_share_with_doula, consent_contact)
  values ((select auth.uid()), trim(p ->> 'first_name'), trim(p ->> 'last_name'), nullif(trim(p ->> 'street'), ''),
    trim(p ->> 'city'), upper(p ->> 'state'), trim(p ->> 'zip'), trim(p ->> 'phone'), lower(trim(p ->> 'email')),
    coalesce(nullif(p ->> 'preferred_contact', ''), 'phone'), nullif(p ->> 'best_time', ''), p ->> 'request_for',
    nullif(trim(p ->> 'person_name'), ''), nullif(p ->> 'person_relationship', ''), nullif(trim(p ->> 'person_city'), ''),
    nullif(upper(p ->> 'person_state'), ''), nullif(p ->> 'care_setting', ''), nullif(p ->> 'on_hospice', ''),
    p ->> 'timeframe', array(select jsonb_array_elements_text(coalesce(p -> 'needs', '[]'::jsonb))),
    p ->> 'llb_account', coalesce((p ->> 'llb_interest')::boolean, false), nullif(p ->> 'languages', ''),
    nullif(p ->> 'cultural_spiritual', ''), coalesce((p ->> 'virtual_ok')::boolean, false), nullif(p ->> 'budget', ''),
    nullif(p ->> 'doula_preferences', ''), nullif(p ->> 'how_heard', ''), nullif(p ->> 'notes', ''), v_doula,
    coalesce(p ->> 'disclosure_version', ''), coalesce((p ->> 'consent_share_with_doula')::boolean, false),
    coalesce((p ->> 'consent_contact')::boolean, false))
  returning id into v_id;
  return v_id;
end; $$;
grant execute on function public.submit_care_request(jsonb) to anon, authenticated;

-- Reviewers: list and update
create or replace function public.mwda_admin_care_requests()
returns setof public.care_requests language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff();
  return query select * from public.care_requests order by (status = 'new') desc, created_at desc limit 500;
end; $$;
revoke execute on function public.mwda_admin_care_requests() from public, anon;
grant execute on function public.mwda_admin_care_requests() to authenticated;

create or replace function public.mwda_admin_update_care_request(p_id uuid, p_status text, p_assigned uuid, p_notes text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_staff();
  if p_status not in ('new', 'contacted', 'matched', 'closed') then raise exception 'Unknown status'; end if;
  update public.care_requests set status = p_status, assigned_doula_id = p_assigned,
    staff_notes = p_notes, updated_at = now() where id = p_id;
end; $$;
revoke execute on function public.mwda_admin_update_care_request(uuid, text, uuid, text) from public, anon;
grant execute on function public.mwda_admin_update_care_request(uuid, text, uuid, text) to authenticated;

-- A doula sees requests addressed or assigned to them, only where the family agreed to share.
create or replace function public.my_care_requests()
returns table (id uuid, created_at timestamptz, first_name text, last_name text, city text, state text, phone text,
  email text, preferred_contact text, best_time text, request_for text, person_relationship text, care_setting text,
  on_hospice text, timeframe text, needs text[], llb_account text, languages text, virtual_ok boolean, notes text, status text)
language sql stable security definer set search_path = '' as $$
  select r.id, r.created_at, r.first_name, r.last_name, r.city, r.state, r.phone, r.email, r.preferred_contact, r.best_time,
         r.request_for, r.person_relationship, r.care_setting, r.on_hospice, r.timeframe, r.needs, r.llb_account,
         r.languages, r.virtual_ok, r.notes, r.status
  from public.care_requests r
  where r.consent_share_with_doula
    and (r.requested_doula_id = (select auth.uid()) or r.assigned_doula_id = (select auth.uid()))
  order by r.created_at desc;
$$;
revoke execute on function public.my_care_requests() from public, anon;
grant execute on function public.my_care_requests() to authenticated;
