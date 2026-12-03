# Stripe test-mode setup (one time, ~10 minutes)

Everything in Stripe and Supabase is already built and deployed. Two secret
values have to be pasted in by a person, because they are passwords for your
billing system and should never be typed into chat, code or GitHub.

All of this is **test mode**: no real money moves.

## 1. Copy your Stripe test secret key
1. Go to https://dashboard.stripe.com/test/apikeys (make sure the **Test mode** toggle is on).
2. Under **Standard keys → Secret key**, click **Reveal test key** and copy it. It starts with `sk_test_`.

## 2. Create the webhook (how Stripe tells LLB a payment happened)
1. Go to https://dashboard.stripe.com/test/webhooks → **Add endpoint** (or **Add destination**).
2. Endpoint URL:
   `https://fcinvuixymytouzgvzzi.supabase.co/functions/v1/stripe-webhook`
3. Select these events:
   - `checkout.session.completed`
   - `checkout.session.async_payment_succeeded`
   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
4. Save, then click **Reveal** under **Signing secret** and copy it. It starts with `whsec_`.

## 3. Paste both into Supabase
1. Go to https://supabase.com/dashboard/project/fcinvuixymytouzgvzzi/functions/secrets
   (Project → Edge Functions → **Secrets**).
2. Add:
   | Name | Value |
   |---|---|
   | `STRIPE_SECRET_KEY` | the `sk_test_...` key |
   | `STRIPE_WEBHOOK_SECRET` | the `whsec_...` secret |
   | `SITE_URLS` | your site address(es), comma-separated, e.g. `https://yoursite.netlify.app,http://localhost:8000` |
3. Save. No redeploy needed.

## 4. Test the whole journey
1. Sign in → **Plans & Billing** → choose a tier.
2. Pay with card `4242 4242 4242 4242`, any future date, any CVC, any ZIP.
3. You return to Plans & Billing; within a few seconds it shows your tier, and
   the matching modules unlock on the dashboard.
4. **Manage Billing** opens Stripe's portal: upgrade, downgrade, switch
   monthly/annual, update card, cancel.
5. On Tier 2+, buy Legacy Forever events; the count updates on Plans & Billing.

Other useful test cards: `4000 0000 0000 9995` (declined, insufficient funds),
`4000 0025 0000 3155` (asks for 3-D Secure authentication).

## Going live later
Repeat with live-mode keys (`sk_live_`, a live webhook), recreate the products
and prices in live mode (same lookup keys), and set `STRIPE_TEST_MODE = false`
in `js/plans-page.js` to hide the test banner.
