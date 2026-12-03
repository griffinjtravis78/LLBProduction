-- LLB: move to 4 customer tiers (decided Dec 2, 2026).
--   1 Foundation · 2 Complete Blueprint · 3 Legacy Vault (docs + photos + video, 5 GB)
--   4 Concierge & Legacy Delivery (check-ins + delivery, 25 GB)
-- Complimentary Legacy Forever events: Tier 3 = 1, Tier 4 = 3.
-- Safe to run twice.

-- Anyone left on a retired Tier 5 becomes Tier 4.
update public.tenants set tier = 4 where tier > 4;
alter table public.tenants drop constraint if exists tenants_tier_range;
alter table public.tenants add constraint tenants_tier_range check (tier between 0 and 4);

create or replace function public.grant_complimentary_credits(p_tenant uuid, p_tier integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  comp constant integer[] := array[0, 0, 1, 3];   -- index = tier (1..4)
  already integer;
  delta integer;
begin
  if p_tier < 3 or p_tier > 4 then return 0; end if;
  update public.tenants
     set comp_credits_granted_for_tier = p_tier
   where id = p_tenant and comp_credits_granted_for_tier < p_tier;
  if not found then return 0; end if;   -- this tier (or higher) was already granted
  select coalesce(sum(change), 0) into already from public.legacy_forever_ledger
   where tenant_id = p_tenant and reason like 'complimentary%';
  delta := comp[p_tier] - already;
  if delta > 0 then
    insert into public.legacy_forever_ledger (tenant_id, change, reason) values (p_tenant, delta, 'complimentary_tier_' || p_tier);
    update public.tenants set legacy_forever_credits = legacy_forever_credits + delta where id = p_tenant;
  end if;
  return greatest(delta, 0);
end;
$$;

revoke execute on function public.grant_complimentary_credits(uuid, integer) from public, anon, authenticated;
