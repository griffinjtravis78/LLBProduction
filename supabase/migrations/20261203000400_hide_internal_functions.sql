-- LLB Wave 1: keep internal functions out of the public API.
-- 1. handle_new_user only runs from the sign-up trigger; nobody should call it directly.
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- 2. Move the tier check into a schema the API does not expose.
create schema if not exists private;
grant usage on schema private to authenticated;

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
      and c.min_tier <= t.tier
  );
$$;

revoke execute on function private.can_write_module(numeric) from public, anon;
grant execute on function private.can_write_module(numeric) to authenticated;

drop policy if exists "modules_data_insert_own_tier" on public.modules_data;
drop policy if exists "modules_data_update_own_tier" on public.modules_data;

create policy "modules_data_insert_own_tier" on public.modules_data
  for insert to authenticated
  with check ((select auth.uid()) = tenant_id and private.can_write_module(module_number));

create policy "modules_data_update_own_tier" on public.modules_data
  for update to authenticated
  using ((select auth.uid()) = tenant_id)
  with check ((select auth.uid()) = tenant_id and private.can_write_module(module_number));

drop function if exists public.can_write_module(numeric);
