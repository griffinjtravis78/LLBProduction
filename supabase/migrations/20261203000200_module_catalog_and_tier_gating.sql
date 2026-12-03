-- LLB Wave 1: module catalog + tier gating enforced by the database.
-- A customer can only save a module that exists in the catalog and that
-- their tier includes. They can always read and delete their own saved answers.

create table if not exists public.module_catalog (
  module_number numeric(4,1) primary key,
  code          text not null unique,   -- number shown to customers, e.g. '2.1'
  title         text not null,
  min_tier      integer not null default 0 check (min_tier >= 0),
  sort_order    integer not null,
  active        boolean not null default true
);

alter table public.module_catalog enable row level security;

drop policy if exists "module_catalog_read" on public.module_catalog;
create policy "module_catalog_read" on public.module_catalog
  for select to anon, authenticated
  using (true);

revoke insert, update, delete, truncate on public.module_catalog from anon, authenticated;

insert into public.module_catalog (module_number, code, title, min_tier, sort_order) values
  (1.0, '1.0', 'Personal & Estate Foundation',     0, 10),
  (2.0, '2.1', 'Physical Asset Register',          0, 20),
  (2.2, '2.2', 'Digital & Financial Vault',        0, 30),
  (3.0, '3.0', 'Legal & Fiduciary Representation', 0, 40),
  (4.0, '4.0', 'Directive & Memorial Planning',    0, 50)
on conflict (module_number) do nothing;

-- True when the signed-in customer's tier includes this module.
create or replace function public.can_write_module(p_module_number numeric)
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
      and c.min_tier <= t.tier
  );
$$;

revoke execute on function public.can_write_module(numeric) from public, anon;
grant execute on function public.can_write_module(numeric) to authenticated;

drop policy if exists "Users can CRUD own module data" on public.modules_data;
drop policy if exists "modules_data_select_own" on public.modules_data;
drop policy if exists "modules_data_delete_own" on public.modules_data;
drop policy if exists "modules_data_insert_own_tier" on public.modules_data;
drop policy if exists "modules_data_update_own_tier" on public.modules_data;

create policy "modules_data_select_own" on public.modules_data
  for select to authenticated
  using ((select auth.uid()) = tenant_id);

create policy "modules_data_delete_own" on public.modules_data
  for delete to authenticated
  using ((select auth.uid()) = tenant_id);

create policy "modules_data_insert_own_tier" on public.modules_data
  for insert to authenticated
  with check ((select auth.uid()) = tenant_id and public.can_write_module(module_number));

create policy "modules_data_update_own_tier" on public.modules_data
  for update to authenticated
  using ((select auth.uid()) = tenant_id)
  with check ((select auth.uid()) = tenant_id and public.can_write_module(module_number));
