-- LLB Wave 1: lock down account and module data.
-- Safe on live data: drops no tables, deletes no rows.
-- Sign-up already creates the tenants row (trigger on_auth_user_created -> handle_new_user).

-- Old rule let a signed-in customer change their own tier and role from the
-- browser console (a free upgrade). Replace it with read-own + edit-own-profile.
drop policy if exists "Users can CRUD own tenant data" on public.tenants;
drop policy if exists "tenants_select_own" on public.tenants;
drop policy if exists "tenants_update_own_profile" on public.tenants;

create policy "tenants_select_own" on public.tenants
  for select to authenticated
  using ((select auth.uid()) = id);

create policy "tenants_update_own_profile" on public.tenants
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Customers may edit only name and location. tier and role are changed only
-- by server code (the Stripe webhook, Wave 4).
revoke insert, update, delete, truncate on public.tenants from anon, authenticated;
grant update (first_name, middle_name, last_name, city, state) on public.tenants to authenticated;

-- Signed-out visitors get no access to saved answers at all.
revoke all on public.modules_data from anon;
