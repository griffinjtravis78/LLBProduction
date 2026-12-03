// LLB plans, from the "LLB Pricing Structure" doc. Display only — the real
// prices live in Stripe (looked up by lookup_key on the server).
export const PLANS = [
  { tier: 1, name: 'Foundation', setup: 9, monthly: 4.99, annual: 49, storage: 'Text only',
    features: ['Modules 1.0–4.0: profile, family, contacts, assets, accounts, fiduciaries, directives', 'Module 6.0 Military Service Record', 'Starter limits: 5 family/assets/accounts, 3 contacts/fiduciaries, 1 venue'],
    legacyForever: null },
  { tier: 2, name: 'Complete Blueprint', setup: 15, monthly: 9.99, annual: 99, storage: 'Text + PDF',
    features: ['Everything in Foundation, with unlimited entries', 'Module 5.0 Legacy Stories & Life Lessons', 'Module 7.0 Personal Messages (0–30 days after passing)', 'Module 8.0 Blueprint Summary & PDF export'],
    legacyForever: 19 },
  { tier: 3, name: 'Legacy Vault', setup: 29, monthly: 19.99, annual: 199, storage: '5 GB',
    features: ['Everything in Complete Blueprint', 'Document vault: vital records, deeds, titles, wills, POAs, DD-214', 'Tagged photos and video messages', 'Extended Military Stories & Oral History', '1 free Legacy Forever event'],
    legacyForever: 15 },
  { tier: 4, name: 'Concierge & Legacy Delivery', setup: 49, monthly: 39.99, annual: 399, storage: '25 GB',
    features: ['Everything in Legacy Vault', 'Module 9.0 check-ins: we confirm you\u2019re okay on a schedule you choose', 'Verified delivery of your blueprint and personal messages to your family', '3 free Legacy Forever events'],
    legacyForever: 2.99 },
];

export const money = n => `$${Number(n).toFixed(n % 1 ? 2 : 0)}`;
