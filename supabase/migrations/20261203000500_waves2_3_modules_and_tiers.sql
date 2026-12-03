-- LLB Waves 2–3: new modules in the catalog, roadmap tier levels, and
-- Module 4.0 venue data moved into the new repeatable venue list (BL-23).
-- Safe on live data and safe to run twice.

-- 1. Roadmap tier levels (Technical Functional Roadmap tier matrix).
insert into public.module_catalog (module_number, code, title, min_tier, sort_order) values
  (5.0, '5.0', 'Legacy Stories & Life Lessons',     2, 60),
  (6.0, '6.0', 'Military Service Record',           1, 70),
  (7.0, '7.0', 'Personal Messages & Legacy Forever', 2, 80)
on conflict (module_number) do update
  set code = excluded.code, title = excluded.title, min_tier = excluded.min_tier, sort_order = excluded.sort_order;

update public.module_catalog set min_tier = 1 where module_number in (1.0, 2.0, 2.2, 3.0, 4.0);
update public.module_catalog set title = 'Directive & Memorial Planning' where module_number = 4.0;

-- 2. Tier check. TEMPORARY until Wave 4 plan selection: accounts without a
--    paid plan (tier 0) are treated as Tier 1 (same rule as effectiveTier()
--    in js/modules/registry.js — change both together).
create or replace function private.can_write_module(p_module_number numeric)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.module_catalog c
    join public.tenants t on t.id = (select auth.uid())
    where c.module_number = p_module_number
      and c.active
      and c.min_tier <= greatest(t.tier, 1)
  );
$$;

-- 3. BL-23: Module 4.0 single venue (venue_* keys) -> memorial_venues list.
update public.modules_data
set payload = (payload - 'venue_name' - 'venue_street' - 'venue_city' - 'venue_state' - 'venue_zip')
  || jsonb_build_object('memorial_venues', jsonb_build_array(jsonb_build_object(
       'service_type', '',
       'venue_name', coalesce(payload ->> 'venue_name', ''),
       'street',     coalesce(payload ->> 'venue_street', ''),
       'city',       coalesce(payload ->> 'venue_city', ''),
       'state',      coalesce(payload ->> 'venue_state', ''),
       'zip',        coalesce(payload ->> 'venue_zip', ''),
       'poc_name', '', 'poc_phone', '', 'poc_email', '')))
where module_number = 4.0
  and not payload ? 'memorial_venues'
  and (payload ? 'venue_name' or payload ? 'venue_street' or payload ? 'venue_city');

update public.modules_data
set payload = (payload - 'venue_name' - 'venue_street' - 'venue_city' - 'venue_state' - 'venue_zip')
where module_number = 4.0 and payload ? 'memorial_venues';
