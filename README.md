# LLBProduction — Life • Legacy • Bereavement

Legacy and estate-preparation web app. A division of Simmons & Griffin Ventures.

**Stack:** plain HTML + JavaScript (no build step) · Tailwind CSS · Supabase (Postgres, login, storage) · Netlify hosting · Stripe (Wave 4)

## How the code is organized

```
index.html                 Sign in / create account, then the module dashboard
module.html                ONE page that shows any module: module.html?m=1.0
js/
  supabase-config.js       Supabase URL + public (publishable) key — safe to commit
  core.js                  Shared helpers: state list, signed-out guard, safe DOM builder
  module-page.js           Draws, reloads and saves a module from its definition
  modules/registry.js      ★ Every module's questions live here
modules/module-*.html      Old addresses, now just redirect to module.html
database/schema.sql        Original tables — DROPS DATA, new empty databases only
supabase/migrations/       Every change to the database, in order
netlify.toml               Hosting settings and security headers
```

## Adding or changing a module

Edit `js/modules/registry.js`. Each module is a short description: its number,
title, which tier unlocks it, and its questions. `module.html` builds the page
from that, so a new module is about 30 lines, not a new 300-line page.

Two rules:
1. **Never rename** a module's `number` or a question's `key` after customers have
   saved data. Those are the names stored in the database. Labels can change freely.
2. When you add a module, also add it to `public.module_catalog` with a new
   migration. The database refuses to save answers for modules that aren't in the
   catalog, or that the customer's tier doesn't include (`min_tier`).

## Billing (Stripe)

`plans.html` lets customers choose a tier, buy Legacy Forever events and open
Stripe's billing portal. Server code lives in `supabase/functions/`:

- `billing-checkout` creates Stripe Checkout pages (plans and Legacy Forever events)
- `billing-portal` opens the Stripe customer portal
- `stripe-webhook` is the **only** code that changes a customer's tier, storage
  quota and Legacy Forever credits, after verifying Stripe's signature

Prices are found by `lookup_key` (`llb_tier_2_monthly`, `llb_tier_2_setup`,
`llb_lf_event_t3`, …), so prices can change in Stripe without code changes.
First-time setup: see `docs/STRIPE-SETUP.md`. Product decisions: `docs/DECISIONS.md`.

## Changing the database

Never change tables by hand in the Supabase dashboard. Add a new file to
`supabase/migrations/` named `YYYYMMDDHHMMSS_what_it_does.sql`, test it, and
apply it. Write each migration so it is safe to run twice.

To build a brand-new empty database: run `database/schema.sql`, then every file
in `supabase/migrations/` in name order.

## Security rules already in place

- Customers can read and change only their own data (row-level security).
- Customers can edit their name and location but **not** their `tier` or `role`.
  Those change only from server code (the Stripe webhook in Wave 4).
- Saving a module is checked against `module_catalog.min_tier` in the database,
  not just hidden in the page.
- Saved answers are always shown as plain text, never run as code.
- Module pages send signed-out visitors back to sign in.
- **Never commit** a Supabase service-role / secret key or a Stripe `sk_` key.
  Only the publishable key belongs in `js/supabase-config.js`.
- Module 2.2 asks for the last 4 digits only. Never collect full account
  numbers or passwords.

## Running it locally

Any static web server works, e.g. `python3 -m http.server 8000`, then open
http://localhost:8000. (Opening the files directly with `file://` won't work,
because the scripts are JavaScript modules.)

## Moving to AWS later

The app is written so the move is mostly swapping services, not rewriting:

| Today (Supabase / Netlify) | On AWS | Effort |
|---|---|---|
| Postgres database, tables, migrations | **Amazon RDS / Aurora PostgreSQL** — same SQL, `pg_dump` → `pg_restore` | Low |
| Row-level security policies | Keep them in Postgres; they use `auth.uid()`, which you re-create to read the Cognito user from the request | Medium |
| Supabase Auth (login) | **Amazon Cognito**. Users must reset passwords or be migrated with a Cognito migration Lambda | Medium |
| Supabase auto-generated API (`supabase.from(...)`) | **API Gateway + Lambda** (or AppSync). All database calls go through `js/module-page.js` and `index.html`, so only those change | Medium–High |
| Supabase Storage (vault files, Wave 5) | **S3** with pre-signed URLs | Low–Medium |
| Edge Functions (Stripe webhook) | **Lambda** behind API Gateway | Low |
| Netlify hosting | **S3 + CloudFront** (or Amplify Hosting) | Low |

Keep it portable in the meantime: put business rules in SQL migrations
(standard Postgres), keep every database call inside `js/module-page.js` and
`index.html`, and avoid Supabase-only features (Realtime, `pg_graphql`) unless
there's a strong reason.
