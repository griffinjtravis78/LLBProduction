// POST /functions/v1/mwda-billing   (signed-in doulas only)
// Body: { action: 'checkout', plan: 'member' | 'listing' }  -> { url } Stripe Checkout
//    or { action: 'portal' }                               -> { url } Stripe billing portal
// MWDA plans are annual:
//   member  = mwda_membership_annual  ($199.99) – directory listing + free MWDA training
//   listing = mwda_listing_only_annual ($299.99) – directory listing only
// The Stripe webhook is the only code that turns a plan on or off.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { stripe, pricesByLookup, json, corsHeaders, pickOrigin, PLAN_STATUSES_WITH_ACCESS } from '../_shared/stripe.ts';

const env = (k: string) => Deno.env.get(k) ?? '';
const PRICE_KEYS: Record<string, string> = { member: 'mwda_membership_annual', listing: 'mwda_listing_only_annual' };

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(origin) });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405, origin);

  try {
    const secret = env('STRIPE_SECRET_KEY');
    if (!secret) return json({ error: 'Billing is not configured yet.' }, 503, origin);

    const userClient = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json({ error: 'Please sign in again.' }, 401, origin);

    const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'));
    const { data: m } = await admin.from('doula_memberships').select('*').eq('user_id', user.id).maybeSingle();
    const site = pickOrigin(origin, Deno.env.get('SITE_URLS'));
    const body = await req.json().catch(() => ({}));

    if (body.action === 'portal') {
      if (!m?.stripe_customer_id) return json({ error: 'Choose a membership first.' }, 400, origin);
      const session = await stripe(secret, 'POST', 'billing_portal/sessions', {
        customer: m.stripe_customer_id, return_url: `${site}/mwda/account.html`,
      });
      return json({ url: session.url }, 200, origin);
    }

    if (body.action === 'checkout') {
      const plan = body.plan === 'listing' ? 'listing' : body.plan === 'member' ? 'member' : null;
      if (!plan) return json({ error: 'Choose MWDA Membership or Listing Only.' }, 400, origin);
      // Screening questions must be answered (and eligible) before we take any payment.
      const { data: canBuy, error: scrErr } = await admin.rpc('can_purchase_mwda_plan', { p_user: user.id });
      if (scrErr) throw scrErr;
      if (!canBuy) return json({ error: 'Please complete the MWDA screening questions before choosing a plan.', needsScreening: true }, 403, origin);
      if (m && PLAN_STATUSES_WITH_ACCESS.includes(m.status) &&
          (!m.current_period_end || new Date(m.current_period_end) > new Date())) {
        return json({ error: 'You already have an active plan. Use Manage Billing to change or cancel it.', usePortal: true }, 409, origin);
      }

      let customer = m?.stripe_customer_id as string | undefined;
      if (!customer) {
        const c = await stripe(secret, 'POST', 'customers', { email: user.email, metadata: { user_id: user.id, app: 'mwda' } });
        customer = c.id;
      }
      // Remember the Stripe customer; status stays "incomplete" until the webhook confirms payment.
      const { error: upErr } = await admin.from('doula_memberships').upsert({
        user_id: user.id, plan, stripe_customer_id: customer, status: m?.status ?? 'incomplete', updated_at: new Date().toISOString(),
      });
      if (upErr) throw upErr;

      const prices = await pricesByLookup(secret, [PRICE_KEYS[plan]]);
      const session = await stripe(secret, 'POST', 'checkout/sessions', {
        mode: 'subscription',
        customer,
        client_reference_id: user.id,
        line_items: [{ price: prices[PRICE_KEYS[plan]], quantity: 1 }],
        allow_promotion_codes: 'true',
        metadata: { app: 'mwda', user_id: user.id, plan },
        subscription_data: { metadata: { app: 'mwda', user_id: user.id, plan } },
        success_url: `${site}/mwda/account.html?checkout=success`,
        cancel_url: `${site}/mwda/join.html?checkout=cancel`,
      });
      return json({ url: session.url }, 200, origin);
    }

    return json({ error: 'Unknown request.' }, 400, origin);
  } catch (e) {
    console.error(e);
    return json({ error: 'Something went wrong with billing. Please try again.' }, 500, origin);
  }
});
