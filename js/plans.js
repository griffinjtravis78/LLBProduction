// LLB plans, from the "LLB Pricing Structure" doc. Display only — the real
// prices live in Stripe (looked up by lookup_key on the server).
export const PLANS = [
  { tier: 1, name: 'Foundation', setup: 9, monthly: 4.99, annual: 49, storage: 'Text only',
    features: ['Modules 1.0–4.0: profile, family, contacts, assets, accounts, fiduciaries, directives', 'Module 6.0 Military Service Record', 'Starter limits: 5 family/assets/accounts, 3 contacts/fiduciaries, 1 venue'],
    legacyForever: null },
  { tier: 2, name: 'Complete Blueprint', setup: 15, monthly: 9.99, annual: 99, storage: 'Text + PDF',
    features: ['Everything in Foundation, with unlimited entries', 'Module 5.0 Legacy Stories & Life Lessons', 'Module 7.0 Personal Messages (0–30 days after passing)', 'Module 8.0 Blueprint Summary & PDF export'],
    legacyForever: 19 },
  { tier: 3, name: 'Document Vault', setup: 25, monthly: 14.99, annual: 149, storage: '500 MB',
    features: ['Everything in Complete Blueprint', 'Document vault: vital records, deeds, titles, wills, POAs, DD-214', 'Extended Military Stories & Oral History'],
    legacyForever: 4.99 },
  { tier: 4, name: 'Media & Legacy Archive', setup: 35, monthly: 24.99, annual: 249, storage: '5 GB',
    features: ['Everything in Document Vault', 'Tagged photo uploads (stories & service)', 'Photo & video personal messages', '1 free Legacy Forever event'],
    legacyForever: 15 },
  { tier: 5, name: 'Concierge & Release', setup: 49, monthly: 39.99, annual: 399, storage: '25 GB',
    features: ['Everything in Media & Legacy Archive', 'Module 9.0 automated check-ins & release', 'Automated delivery of personal messages', '3 free Legacy Forever events'],
    legacyForever: 2.99 },
];

export const money = n => `$${Number(n).toFixed(n % 1 ? 2 : 0)}`;
