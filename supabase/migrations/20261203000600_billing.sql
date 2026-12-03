-- LLB Wave 4 (BL-28): Stripe billing.
-- Billing columns on tenants are written ONLY by the stripe-webhook Edge
-- Function (service role). Customers can read them but not change them —
-- the column-level grant from migration 100 still allows only name/location.
-- Safe on live data and safe to run twice.

alter table public.tenants
  add column if not exists stripe_customer_id      text unique,
  add column if not exists stripe_subscription_id  text,
  add column if not exists subscription_status     text,          -- active, trialing, past_due, canceled, ...
  add column if not exists billing_interval        text,          -- month | year
  add column if not exists current_period_end      timestamptz,
  add column if not exists cancel_at_period_end    boolean not null default false,
  add column if not exists setup_fee_paid          boolean not null default false,
  add column if not exists storage_quota_bytes     bigint  not null default 0,
  add column if not exists legacy_forever_credits  integer not null default 0 check (legacy_forever_credits >= 0),
  add column if not exists comp_credits_granted_for_tier integer not null default 0;

-- Every Legacy Forever credit added or used, for an audit trail.
create table if not exists public.legacy_forever_ledger (
  id                bigint generated always as identity primary key,
  tenant_id         uuid not null references public.tenants(id) on delete cascade,
  change            integer not null,                 -- +N purchased/complimentary, -1 used
  reason            text not null,                    -- purchase | complimentary_tier_4 | complimentary_tier_5 | scheduled
  stripe_session_id text unique,
  amount_cents      integer,
  created_at        timestamptz not null default now()
);
create index if not exists legacy_forever_ledger_tenant_idx on public.legacy_forever_ledger (tenant_id);
alter table public.legacy_forever_ledger enable row level security;
drop policy if exists "lf_ledger_select_own" on public.legacy_forever_ledger;
create policy "lf_ledger_select_own" on public.legacy_forever_ledger
  for select to authenticated using ((select auth.uid()) = tenant_id);
revoke insert, update, delete, truncate on public.legacy_forever_ledger from anon, authenticated;

-- Stripe sends some events more than once; remember which ones we've handled.
create table if not exists public.stripe_events (
  id          text primary key,
  type        text not null,
  received_at timestamptz not null default now()
);
alter table public.stripe_events enable row level security;   -- no policies: server only
revoke all on public.stripe_events from anon, authenticated;

-- Tier check: the temporary "tier 0 counts as Tier 1" rule ends now that
-- customers choose a plan through Stripe. Tier 0 = no plan yet.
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

-- Add or use Legacy Forever credits atomically, with a ledger row.
-- Returns false (and changes nothing) if this Stripe session was already counted.
-- Only the server (service role) may call these.
create or replace function public.add_legacy_forever_credits(
  p_tenant uuid, p_change integer, p_reason text, p_session text default null, p_amount_cents integer default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.legacy_forever_ledger (tenant_id, change, reason, stripe_session_id, amount_cents)
  values (p_tenant, p_change, p_reason, p_session, p_amount_cents)
  on conflict (stripe_session_id) do nothing;
  if not found then return false; end if;
  update public.tenants set legacy_forever_credits = legacy_forever_credits + p_change where id = p_tenant;
  return true;
end;
$$;

-- Tier 4 includes 1 complimentary credit, Tier 5 includes 3 (roadmap).
-- Grants only the difference not yet granted, so upgrades 4 -> 5 add 2 and
-- repeated or out-of-order webhook events never double-grant.
create or replace function public.grant_complimentary_credits(p_tenant uuid, p_tier integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  comp constant integer[] := array[0, 0, 0, 1, 3];   -- index = tier (1..5)
  already integer;
  delta integer;
begin
  if p_tier < 4 then return 0; end if;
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

revoke execute on function public.add_legacy_forever_credits(uuid, integer, text, text, integer) from public, anon, authenticated;
revoke execute on function public.grant_complimentary_credits(uuid, integer) from public, anon, authenticated;
