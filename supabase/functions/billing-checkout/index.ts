// POST /functions/v1/billing-checkout   (signed-in customers only)
// Body: { kind: 'plan', tier: 1-4, interval: 'month' | 'year' }
//    or { kind: 'legacy_forever', quantity: 1-15 }
// Returns { url } for a Stripe Checkout page.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { stripe, pricesByLookup, json, corsHeaders, pickOrigin, PLAN_STATUSES_WITH_ACCESS, MAX_TIER } from '../_shared/stripe.ts';

const env = (k: string) => Deno.env.get(k) ?? '';

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(origin) });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405, origin);

  try {
    const secret = env('STRIPE_SECRET_KEY');
    if (!secret) return json({ error: 'Billing is not configured yet (STRIPE_SECRET_KEY missing).' }, 503, origin);

    // Who is asking? (uses the customer's own login token)
    const userClient = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json({ error: 'Please sign in again.' }, 401, origin);

    const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'));
    const { data: tenant, error } = await admin.from('tenants')
      .select('id, tier, stripe_customer_id, subscription_status, setup_fee_paid').eq('id', user.id).single();
    if (error || !tenant) return json({ error: 'Account not found.' }, 404, origin);

    const site = pickOrigin(origin, Deno.env.get('SITE_URLS'));
    const body = await req.json().catch(() => ({}));

    // One Stripe customer per LLB account
    let customer = tenant.stripe_customer_id;
    if (!customer) {
      const c = await stripe(secret, 'POST', 'customers', { email: user.email, metadata: { tenant_id: user.id } });
      customer = c.id;
      await admin.from('tenants').update({ stripe_customer_id: customer }).eq('id', user.id);
    }

    if (body.kind === 'plan') {
      const tier = Number(body.tier);
      const interval = body.interval === 'year' ? 'year' : 'month';
      if (!(tier >= 1 && tier <= MAX_TIER)) return json({ error: `Choose a plan from Tier 1 to Tier ${MAX_TIER}.` }, 400, origin);
      if (PLAN_STATUSES_WITH_ACCESS.includes(tenant.subscription_status ?? '')) {
        return json({ error: 'You already have a plan. Use Manage Billing to change it.', usePortal: true }, 409, origin);
      }
      const recurringKey = `llb_tier_${tier}_${interval === 'year' ? 'annual' : 'monthly'}`;
      const setupKey = `llb_tier_${tier}_setup`;
      const prices = await pricesByLookup(secret, [recurringKey, setupKey]);
      const line_items = [{ price: prices[recurringKey], quantity: 1 }];
      if (!tenant.setup_fee_paid) line_items.push({ price: prices[setupKey], quantity: 1 });   // setup fee charged once, never on upgrades

      const session = await stripe(secret, 'POST', 'checkout/sessions', {
        mode: 'subscription',
        customer,
        client_reference_id: user.id,
        line_items,
        allow_promotion_codes: 'true',
        metadata: { tenant_id: user.id, kind: 'plan', tier: String(tier) },
        subscription_data: { metadata: { tenant_id: user.id, tier: String(tier) } },
        success_url: `${site}/plans.html?checkout=success`,
        cancel_url: `${site}/plans.html?checkout=cancel`,
      });
      return json({ url: session.url }, 200, origin);
    }

    if (body.kind === 'legacy_forever') {
      const quantity = Math.floor(Number(body.quantity));
      if (!(quantity >= 1 && quantity <= 15)) return json({ error: 'Choose 1 to 15 events.' }, 400, origin);
      if (!(tenant.tier >= 2)) return json({ error: 'Legacy Forever events are available on Tier 2 and above.' }, 403, origin);
      const key = `llb_lf_event_t${Math.min(tenant.tier, MAX_TIER)}`;
      const prices = await pricesByLookup(secret, [key]);
      const session = await stripe(secret, 'POST', 'checkout/sessions', {
        mode: 'payment',
        customer,
        client_reference_id: user.id,
        line_items: [{ price: prices[key], quantity }],
        metadata: { tenant_id: user.id, kind: 'legacy_forever', quantity: String(quantity) },
        success_url: `${site}/plans.html?checkout=success`,
        cancel_url: `${site}/plans.html?checkout=cancel`,
      });
      return json({ url: session.url }, 200, origin);
    }

    return json({ error: 'Unknown purchase type.' }, 400, origin);
  } catch (e) {
    console.error(e);
    return json({ error: 'Something went wrong starting checkout. Please try again.' }, 500, origin);
  }
});
