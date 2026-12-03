# Product decisions (source of truth)

Code, Stripe, the database and the test plan must match this file. When a
decision changes, update this file in the same pull request as the code.

Last updated: December 2, 2026.

## Names
| Item | Decision |
|---|---|
| Parent company | Simmons & Griffin Ventures, Inc. (SGV), an R&D lab with divisions |
| LLB | **Life • Legacy • Bereavement** (LLB). Legacy and estate preparation software |
| MWDA | Midwestern Doula Association: end-of-life doula training, certification (CEOLD-DLS) and directory |
| Website | One site and one repo; LLB at the root, MWDA under `/mwda/`, MWDA data in its own `mwda` schema |

## LLB customer tiers (Stripe test mode)
| Tier | Name | Setup | Monthly | Annual | Storage | Includes |
|---|---|---|---|---|---|---|
| 1 | Foundation | $9 | $4.99 | $49 | text only | Modules 1.0–4.0, 6.0; limits: 5 family/assets/accounts, 3 contacts/fiduciaries, 1 venue |
| 2 | Complete Blueprint | $15 | $9.99 | $99 | text + PDF | + unlimited rows, 5.0 Stories, 7.0 Messages (5), 8.0 Summary & PDF |
| 3 | Legacy Vault | $29 | $19.99 | $199 | 5 GB | + documents, photos, video, extended military stories, 1 free Legacy Forever event |
| 4 | Concierge & Legacy Delivery | $49 | $39.99 | $399 | 25 GB | + 9.0 check-ins and verified delivery to family, 3 free Legacy Forever events |

Prices are drafts until confirmed. Setup fee is charged once, never on upgrades.

- **Couples package:** 1.5× the tier price (setup, monthly and annual). The spouse or partner is added to the same account. When one passes, the survivor becomes the account owner and proxy.
- **Who pays:** the family / primary account holder pays their own tier.
- **Legacy Forever event:** $19 (Tier 2), $15 (Tier 3), $2.99 (Tier 4). Messages 1–15 years after passing.

## After a passing
| Item | Decision |
|---|---|
| Verification | Two of: primary proxy, executor, doula, or an uploaded death certificate |
| Proxy access | 60 days; the proxy can download everything the account's tier included |
| Extension | 30 days for $5.99, repeatable up to 3 times |
| After the window | Archived for 5 years, then deleted |

## Doulas on LLB
| Item | Decision |
|---|---|
| Tiers | 2 tiers, identical for now. Tier 2 becomes **Doula Supervisor** (doulas working under them) later. Draft prices $14.99/mo and $29.99/mo |
| Access | Only what the client grants: a **My Doula** page links a doula; each module has a toggle, **per registered person** (primary and associate member) |
| Redacted from doulas | Account numbers, routing numbers, personal health information, SSN, driver's license numbers, passport numbers, tribal roll numbers |
| Membership ends | The doula's access is removed automatically; the primary and associate members are notified |
| Edits | Every doula edit is logged and visible to the family |

## MWDA
| Item | Decision |
|---|---|
| Membership | $199.99/yr: directory listing + all MWDA training at no extra cost + certificate + digital badge |
| Listing only | $299.99/yr: directory listing, no training |
| Courses | Own SCORM 1.2 player (no TalentLMS); first two courses received |
| Certificate | PDF with unique ID, public verification page, Open Badges digital badge |

## Open questions
- Confirm LLB tier and doula tier prices
- MWDA member discount on the LLB doula subscription (20% proposed)
- Certificate passing score (80% proposed) and renewal (every 2 years proposed)
- Course access before Missouri proprietary-school approval or exemption
- Doula profile fields (start from "Doula Profile & Registry v1")
- Review draft dropdown lists (⚑ in `js/modules/options.js`)
