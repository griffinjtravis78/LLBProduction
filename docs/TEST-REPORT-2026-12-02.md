# Test report: December 2, 2026

**Result: all automated tests pass (89 checks).** Live environment: Supabase project `fcinvuixymytouzgvzzi`, Stripe test mode (sandbox), site `https://griffinjtravis78.github.io/LLBProduction/`.

## 1. Automated end-to-end browser tests: 64 / 64 pass
`tests/run.py`, headless Chromium, Supabase replaced by a stand-in (no live data touched).

| Area | What was checked |
|---|---|
| Registration | Sign-up collects name, city, state once; 8-character password and disclaimer required; lands on Choose Plan (step 2); confirmation-email link returns to step 2 |
| Plan to first module | After payment, step 3 shows "Start Module 1.0" and continues automatically; Module 1.0 is pre-filled with the sign-up name and city/state |
| Sign-in routing | Wrong password gets a friendly message; no-plan accounts go straight to Choose Plan; paid accounts see the dashboard with their name |
| Tier locks | No plan: all 8 modules locked; Tier 1: Modules 5.0 and 7.0 locked, Military 6.0 open |
| Plans & Billing | Test-mode banner; 4 tiers; annual prices; correct checkout and billing-portal requests; Legacy Forever purchase; current plan and renewal date |
| Modules 1.0–7.0 | Safe reload of quotes and code-like text; row limits per tier; conditional questions; checkboxes; hidden answers not saved; locked sections keep saved data; required fields only on started rows |
| Old links | `modules/module-3.html` still works |

## 2. Stripe helper unit tests: 12 / 12 pass
`tests/stripe-helpers.test.ts`: webhook signature verification (valid, tampered, wrong secret, expired, missing), form encoding, safe return addresses, tier detection, retired Tier 5 rejected.

## 3. System integration tests (live)

### 3a. Database security, live Supabase: 13 / 13 pass
Run as a real signed-in account inside a transaction that was rolled back (no changes kept).

| # | Check | Result |
|---|---|---|
| T1 | Signed-out visitor cannot read saved answers | PASS |
| T2 | Module catalog readable (8 modules) | PASS |
| T3 | Account with no plan cannot save modules | PASS |
| T4 | Customer cannot raise their own tier | PASS |
| T5 | Customer can edit their own name | PASS |
| T6a | Tier 1 can save Module 6.0 | PASS |
| T6b | Tier 1 blocked from Tier 2 Module 5.0 | PASS |
| T7 | Tier 3 can save Module 7.0 | PASS |
| T8 | Cannot write into another account | PASS |
| T9 | Customer cannot add Legacy Forever credits | PASS |
| T10 | Stripe event log hidden from customers | PASS |
| T11 | Tier 5 rejected (4 tiers only) | PASS |
| T12 | Free Legacy Forever events: 1 at Tier 3, 3 total after upgrading to Tier 4 | PASS |

### 3b. Stripe → webhook → database, live: all pass
| Step | Expected | Result |
|---|---|---|
| Webhook signature (after secrets fixed) | 200 | PASS |
| Create Tier 1 subscription (test card) | Account becomes Tier 1, active, monthly, renewal date set | PASS |
| Upgrade to Tier 3 in Stripe | Tier 3, 5 GB storage, 1 free Legacy Forever event in ledger | PASS |
| Cancel subscription | Tier 0, storage 0, saved modules kept (3 of 3) | PASS |
| Server errors during run | None (all webhook calls returned 200) | PASS |

The test account was reset afterwards. Two labeled test customers remain in the Stripe sandbox ("SIT integration test", "Webhook connection test").

## Not yet covered by automation
- Checkout and billing-portal pages themselves (Stripe-hosted; covered by manual scenarios S2, S7–S12)
- Email confirmation delivery (depends on Supabase email settings)
- Features not built yet: couples package, doula access, MWDA, uploads, Module 8.0 PDF, Module 9.0

## Finding to act on
- Supabase's built-in email sender allows only a few sign-up emails per hour. For testing many accounts, either turn off **Confirm email** (Authentication → Sign In / Providers → Email) during testing, or connect a real email sender (SMTP) before launch.
