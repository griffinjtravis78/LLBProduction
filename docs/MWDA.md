# MWDA site and learning platform

Same website, same Supabase project and same login as LLB.

| Page | Address (after merge) | Who |
|---|---|---|
| MWDA home + doula directory | `/LLBProduction/mwda/` | Anyone |
| Public doula profile | `/mwda/doula.html?id=…` | Anyone |
| Join (create account → choose plan → pay) | `/mwda/join.html` | Doulas |
| My account (plan, billing, profile editor, certificates) | `/mwda/account.html` | Signed-in doulas |
| Training catalog | `/mwda/learn/` | Members (others see what's included) |
| Course player (SCORM 1.2) | `/mwda/learn/player.html?course=…` | MWDA members |
| Certificate + public verification | `/mwda/learn/certificate.html?code=…` | Anyone with the code |

## Plans (Stripe test mode, annual)
- **MWDA Membership — $199.99/yr** (`mwda_membership_annual`): directory listing + free access to all MWDA training.
- **Listing Only — $299.99/yr** (`mwda_listing_only_annual`): directory listing only, for doulas trained elsewhere.

Checkout and the billing portal go through the `mwda-billing` Edge Function. The Stripe webhook is the only code
that turns a plan on or off (`doula_memberships`). A profile shows in the directory only when it is
**published** and the doula has an **active** plan; it drops out automatically when the plan ends.

## Data (migration `20261203000800`)
- `doula_profiles` — each doula reads/edits only their own row. Public reads go through `search_doulas()` and
  `get_doula()`, which return only directory fields for published, active doulas.
- `doula_memberships` — read-only to the doula; written by the webhook.
- `lms_courses`, `lms_sco_progress` (per lesson, members only), `lms_certificates` (issued only by
  `lms_issue_certificate()`; public check via `verify_certificate()`).
- Storage bucket `doula-photos` (public read, 2 MB, JPG/PNG/WebP, each doula writes only their own folder).

Supabase's advisor flags `search_doulas`, `get_doula` and `verify_certificate` as callable without signing in.
That is intentional: they power the public directory and certificate check and return no private data.

## Courses
SCORM packages live in `mwda/learn/courses/<course-id>/`. After adding or replacing a package run
`python3 mwda/learn/build_course_index.py` (writes `course.json`) and set `sco_count` in `lms_courses`.

Certificate rule (defaults, change in `lms_courses`): every lesson completed or passed, average quiz score ≥ 80%,
valid 2 years. The course player publishes the 80% as `cmi.student_data.mastery_score`.

Limitation: as in any SCORM LMS, lesson results are reported by the browser, so a technical user could fake
progress. Fine for the prototype; before certification goes live, add a server-graded final exam.

## Tests
- `tests/mwda-rls-checks.sql` — 21 database security checks; always rolls back.
- `tests/run_mwda.py` — 43 browser checks with a Supabase stand-in, including the real SCORM courses.

## Certification, onboarding and family intake (Dec 2026)

**Doula path:** create account → screening questions + refund terms (before any payment; `submit_doula_screening`, enforced again in `mwda-billing` via `can_purchase_mwda_plan`) → choose plan → `onboarding.html` checklist.

The checklist covers:
- signed documents (`mwda/legal/*.html`, versions in `mwda_documents`)
- private contact info, public email and hourly rate
- Stripe Identity driver's license check (`mwda-identity`, result through `stripe-webhook`)
- background check consent
- required courses (the LLB course is listed as "coming soon")
- insurance details and certificate upload (private `doula-private` bucket)
- submit for review

**Reviewer console** (`mwda/admin/`), for people in `mwda_staff`:
- doula queue and private detail, with screening answers
- background results (entered by hand until a screening company is chosen)
- FCRA pre-adverse/adverse notice templates (`mwda/legal/templates/`)
- insurance verification, monitoring alerts
- decisions: certify for 1 year, needs fix, suspend, revoke, deny, reinstate
- family-request inbox
- reviewer management (admins only)

**Families:** `request.html` intake (optionally `?doula=<id>` from "Request this doula"). The family acknowledges the family disclosure. A request reaches a doula only if the family consented to sharing it.

**Public:** directory and profile pages show Certified-through date, Insured, hourly rate and course badges.

All legal text is a DRAFT for attorney review.

**Tests:** `python3 tests/run_mwda.py` (browser, mocked backend).
