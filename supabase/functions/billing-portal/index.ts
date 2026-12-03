// POST /functions/v1/billing-portal   (signed-in customers only)
// Returns { url } for the Stripe customer portal: change plan, update card,
// see invoices, cancel.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { stripe, json, corsHeaders, pickOrigin } from '../_shared/stripe.ts';

const env = (k: string) => Deno.env.get(k) ?? '';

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
    const { data: tenant } = await admin.from('tenants').select('stripe_customer_id').eq('id', user.id).single();
    if (!tenant?.stripe_customer_id) return json({ error: 'Choose a plan first.' }, 400, origin);

    const site = pickOrigin(origin, Deno.env.get('SITE_URLS'));
    const session = await stripe(secret, 'POST', 'billing_portal/sessions', {
      customer: tenant.stripe_customer_id,
      return_url: `${site}/plans.html`,
    });
    return json({ url: session.url }, 200, origin);
  } catch (e) {
    console.error(e);
    return json({ error: 'Could not open billing. Please try again.' }, 500, origin);
  }
});
