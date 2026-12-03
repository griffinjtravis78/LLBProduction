// POST /functions/v1/mwda-identity   (signed-in doulas only)
// Starts a Stripe Identity check of the doula's driver's license (or state ID)
// with a matching selfie, and returns the Stripe-hosted verification URL.
// The result arrives through the Stripe webhook. MWDA never stores the
// license number or images — only verified / not verified and the date.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { stripe, json, corsHeaders, pickOrigin } from '../_shared/stripe.ts';

const env = (k: string) => Deno.env.get(k) ?? '';

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(origin) });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405, origin);
  try {
    const secret = env('STRIPE_SECRET_KEY');
    if (!secret) return json({ error: 'Identity verification is not configured yet.' }, 503, origin);
    const userClient = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json({ error: 'Please sign in again.' }, 401, origin);

    const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'));
    const { data: o } = await admin.from('doula_onboarding').select('id_status, legal_last').eq('user_id', user.id).maybeSingle();
    if (o?.id_status === 'verified') return json({ error: 'Your identity is already verified.' }, 409, origin);
    if (!o?.legal_last) return json({ error: 'Please save your legal name in Contact details first.' }, 400, origin);

    const site = pickOrigin(origin, Deno.env.get('SITE_URLS'));
    const session = await stripe(secret, 'POST', 'identity/verification_sessions', {
      type: 'document',
      options: { document: { allowed_types: ['driving_license', 'id_card'], require_matching_selfie: 'true', require_live_capture: 'true' } },
      metadata: { app: 'mwda', user_id: user.id },
      return_url: `${site}/mwda/onboarding.html?identity=returned`,
    });
    const { error } = await admin.from('doula_onboarding').upsert({ user_id: user.id, id_status: 'pending', id_session_id: session.id });
    if (error) throw error;
    return json({ url: session.url }, 200, origin);
  } catch (e) {
    console.error(e);
    return json({ error: 'Could not start identity verification. Please try again.' }, 500, origin);
  }
});
