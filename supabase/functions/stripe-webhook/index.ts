// POST /functions/v1/stripe-webhook   (called by Stripe, not by customers)
// The ONLY place that changes a customer's tier, storage quota and
// Legacy Forever credits. Every request's signature is verified.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { stripe, verifyStripeSignature, tierFromSubscription, QUOTA_BYTES, PLAN_STATUSES_WITH_ACCESS } from '../_shared/stripe.ts';

const env = (k: string) => Deno.env.get(k) ?? '';
const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'));
const ok = (msg = 'ok') => new Response(msg, { status: 200 });

async function findTenant(metaTenantId: string | undefined, customerId: string | undefined) {
  if (metaTenantId) {
    const { data } = await admin.from('tenants').select('id, stripe_subscription_id').eq('id', metaTenantId).maybeSingle();
    if (data) return data;
  }
  if (customerId) {
    const { data } = await admin.from('tenants').select('id, stripe_subscription_id').eq('stripe_customer_id', customerId).maybeSingle();
    if (data) return data;
  }
  return null;
}

// MWDA doula plans (member / listing). Identified by metadata.app = 'mwda'
// on the subscription, or by the price's metadata.division = 'mwda'.
const isMwda = (obj: any) =>
  obj?.metadata?.app === 'mwda' || obj?.items?.data?.[0]?.price?.metadata?.division === 'mwda';

async function handleMwdaSubscription(sub: any, deleted: boolean) {
  let userId = sub.metadata?.user_id as string | undefined;
  if (!userId) {
    const { data } = await admin.from('doula_memberships').select('user_id').eq('stripe_customer_id', sub.customer).maybeSingle();
    userId = data?.user_id;
  }
  if (!userId) { console.warn('No doula for subscription', sub.id); return; }
  const { data: current } = await admin.from('doula_memberships').select('stripe_subscription_id').eq('user_id', userId).maybeSingle();
  // Ignore a late "deleted" event for an older subscription that has been replaced.
  if (deleted && current?.stripe_subscription_id && current.stripe_subscription_id !== sub.id) return;

  const item = sub.items?.data?.[0];
  const lookup = item?.price?.lookup_key ?? '';
  const plan = sub.metadata?.plan === 'listing' || lookup === 'mwda_listing_only_annual' ? 'listing' : 'member';
  const periodEnd = item?.current_period_end ?? sub.current_period_end;
  const { error } = await admin.from('doula_memberships').upsert({
    user_id: userId,
    plan,
    status: deleted ? 'canceled' : sub.status,
    stripe_customer_id: sub.customer,
    stripe_subscription_id: sub.id,
    current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
    cancel_at_period_end: !!sub.cancel_at_period_end,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
}

// Stripe Identity (doula driver's license check). Stores only the outcome and
// whether the verified last name matches the legal name the doula gave us.
async function handleIdentity(vs: any, type: string) {
  const userId = vs.metadata?.user_id;
  if (vs.metadata?.app !== 'mwda' || !userId) return;
  const status = type.endsWith('.verified') ? 'verified' : type.endsWith('.requires_input') ? 'requires_input'
    : type.endsWith('.canceled') ? 'canceled' : 'pending';
  const update: Record<string, unknown> = { id_status: status, id_session_id: vs.id };
  if (status === 'verified') {
    update.id_verified_at = new Date().toISOString();
    try {
      const full = await stripe(env('STRIPE_SECRET_KEY'), 'GET', `identity/verification_sessions/${vs.id}`, { expand: ['verified_outputs'] });
      const { data: o } = await admin.from('doula_onboarding').select('legal_last').eq('user_id', userId).maybeSingle();
      const norm = (x: string) => (x ?? '').toLowerCase().replace(/[^a-z]/g, '');
      const lastOk = !!o?.legal_last && norm(full?.verified_outputs?.last_name) === norm(o.legal_last);
      update.id_name_match = lastOk;
    } catch (e) { console.warn('Could not compare verified name', e); update.id_name_match = null; }
  }
  const { error } = await admin.from('doula_onboarding').upsert({ user_id: userId, ...update });
  if (error) throw error;
  await admin.from('doula_review_log').insert({ doula_id: userId, actor_email: 'stripe-identity', action: 'identity_' + status,
    detail: status === 'verified' ? `Name match: ${update.id_name_match === null ? 'unknown' : update.id_name_match ? 'yes' : 'NO'}` : (vs.last_error?.code ?? null) });
}

async function handleCheckoutCompleted(s: any) {
  if (s.metadata?.app === 'mwda') return;   // MWDA plans are handled from the subscription events
  const tenantId = s.client_reference_id ?? s.metadata?.tenant_id;
  if (!tenantId) return;
  if (s.metadata?.kind === 'plan') {
    if (s.payment_status === 'paid' || s.payment_status === 'no_payment_required') {
      await admin.from('tenants').update({ setup_fee_paid: true, stripe_customer_id: s.customer }).eq('id', tenantId);
    }
  } else if (s.metadata?.kind === 'legacy_forever' && s.payment_status === 'paid') {
    const qty = Number(s.metadata.quantity) || 0;
    if (qty > 0) {
      const { error } = await admin.rpc('add_legacy_forever_credits', {
        p_tenant: tenantId, p_change: qty, p_reason: 'purchase', p_session: s.id, p_amount_cents: s.amount_total,
      });
      if (error) throw error;
    }
  }
}

async function handleSubscription(sub: any, deleted: boolean) {
  if (isMwda(sub)) return handleMwdaSubscription(sub, deleted);
  const tenant = await findTenant(sub.metadata?.tenant_id, sub.customer);
  if (!tenant) { console.warn('No tenant for subscription', sub.id); return; }
  // Ignore late events about an older subscription the customer has since replaced.
  if (tenant.stripe_subscription_id && tenant.stripe_subscription_id !== sub.id && deleted) return;

  const hasAccess = !deleted && PLAN_STATUSES_WITH_ACCESS.includes(sub.status);
  const tier = hasAccess ? tierFromSubscription(sub) : 0;
  const item = sub.items?.data?.[0];
  const periodEnd = item?.current_period_end ?? sub.current_period_end;

  const { error } = await admin.from('tenants').update({
    tier,
    stripe_subscription_id: sub.id,
    subscription_status: deleted ? 'canceled' : sub.status,
    billing_interval: item?.price?.recurring?.interval ?? null,
    current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
    cancel_at_period_end: !!sub.cancel_at_period_end,
    storage_quota_bytes: QUOTA_BYTES[tier] ?? 0,
  }).eq('id', tenant.id);
  if (error) throw error;

  if (tier >= 3) {   // Tier 3 includes 1 free Legacy Forever event, Tier 4 includes 3
    const { error: e2 } = await admin.rpc('grant_complimentary_credits', { p_tenant: tenant.id, p_tier: tier });
    if (e2) throw e2;
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const payload = await req.text();
  const secret = env('STRIPE_WEBHOOK_SECRET').trim();   // ignore stray spaces/newlines from pasting
  const valid = await verifyStripeSignature(payload, req.headers.get('Stripe-Signature'), secret);
  if (!valid) {
    // Diagnostics only: never logs the secret itself.
    console.warn('Stripe signature check failed', JSON.stringify({
      secretSet: secret.length > 0, startsWithWhsec: secret.startsWith('whsec_'), secretLength: secret.length,
      hasSignatureHeader: !!req.headers.get('Stripe-Signature'),
    }));
    return new Response('Invalid signature', { status: 400 });
  }

  const event = JSON.parse(payload);
  const { data: seen } = await admin.from('stripe_events').select('id').eq('id', event.id).maybeSingle();
  if (seen) return ok('duplicate');

  try {
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded':
        await handleCheckoutCompleted(event.data.object); break;
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
        await handleSubscription(event.data.object, false); break;
      case 'customer.subscription.deleted':
        await handleSubscription(event.data.object, true); break;
      case 'identity.verification_session.verified':
      case 'identity.verification_session.requires_input':
      case 'identity.verification_session.canceled':
      case 'identity.verification_session.processing':
        await handleIdentity(event.data.object, event.type); break;
      default:
        return ok('ignored');
    }
  } catch (e) {
    console.error('Webhook failed', event.type, e);
    return new Response('Webhook handler error', { status: 500 });   // Stripe will retry
  }
  await admin.from('stripe_events').insert({ id: event.id, type: event.type });
  return ok();
});
