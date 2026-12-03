// Every LLB module, in the order the customer walks through them.
// To add a module: write its definition below (or in its own file) and add it
// to MODULES. No new HTML page is needed.
//
// IMPORTANT: `number` is the module_number saved in the database and the
// field `key`s are the names saved in payload. Never rename either once
// customers have saved data. Change labels freely.
//
// Field types: text, email, tel, number, textarea, select, state
// Field width: 'full' (default), 'half', 'third'
// Section kinds:
//   fields - answers saved at the top level of payload
//   group  - answers saved inside one object, payload[key] = { ... }
//   repeat - a list the customer can add rows to, payload[key] = [ { ... } ]

// Street / City / State / ZIP, with an optional key prefix (e.g. 'venue_').
const address = (prefix = '') => [
  { key: `${prefix}street`, label: 'Street Address', type: 'text' },
  { key: `${prefix}city`, label: 'City', type: 'text', width: 'third' },
  { key: `${prefix}state`, label: 'State', type: 'state', width: 'third' },
  { key: `${prefix}zip`, label: 'ZIP Code', type: 'text', width: 'third', pattern: '\\d{5}(-\\d{4})?', title: '5-digit ZIP, e.g. 64801' },
];

const PROFESSIONAL_ROLES = ['Primary Physician', 'Attorney / Legal Counsel', 'CPA / Financial Advisor', 'Insurance Agent', 'Clergy / Spiritual Leader'];
const FIDUCIARY_ROLES = ['Executor / Personal Representative', 'Durable Power of Attorney (Financial)', 'Healthcare Power of Attorney', 'Successor Trustee', 'Retained Attorney / Legal Counsel'];

export const MODULES = [
  {
    number: 1.0,
    code: '1.0',
    title: 'Personal & Estate Foundation',
    summary: 'Core profile, primary residence, family roster, and professional contacts',
    intro: 'Establish your core profile, primary residence, family roster, and professional contacts to initialize your legacy blueprint.',
    minTier: 0,
    sections: [
      { kind: 'fields', fields: [
        { key: 'legal_name', label: 'Primary Legal Name', type: 'text', required: true, placeholder: 'Full Legal Name' },
      ]},
      { kind: 'group', key: 'residence', title: 'Primary Residence Address',
        fields: address().map(f => ({ ...f, required: true })) },
      { kind: 'repeat', key: 'family_members', title: 'Immediate Family Members', itemLabel: 'Family Member', addLabel: '+ Add Family Member',
        fields: [
          { key: 'name', label: 'Full Name', type: 'text', width: 'half' },
          { key: 'relationship', label: 'Relationship', type: 'text', width: 'half', placeholder: 'e.g., Spouse, Child' },
          ...address(),
        ]},
      { kind: 'repeat', key: 'professional_contacts', title: 'Professional & Fiduciary Contacts', itemLabel: 'Professional Contact', addLabel: '+ Add Professional',
        fields: [
          { key: 'name', label: 'Professional / Firm Name', type: 'text', width: 'half' },
          { key: 'role', label: 'Role / Specialization', type: 'select', width: 'half', options: PROFESSIONAL_ROLES },
          { key: 'phone', label: 'Phone Number', type: 'tel', width: 'half', placeholder: '(555) 000-0000' },
          { key: 'email', label: 'Email Address', type: 'email', width: 'half' },
          ...address(),
        ]},
      { kind: 'fields', fields: [
        { key: 'estate_objectives', label: 'Current Estate Objectives', type: 'textarea', rows: 3, placeholder: 'Describe your primary estate goals...' },
      ]},
    ],
  },
  {
    number: 2.0, // BL-08: Module 2.1 is saved as 2.0. Keep it — existing data uses it.
    code: '2.1',
    title: 'Physical Asset Register',
    summary: 'Real estate, vehicles, valuables, and jurisdictional location addresses',
    intro: 'Catalog real estate properties, vehicles, collectibles, and valuable physical assets along with their jurisdictional locations.',
    minTier: 0,
    sections: [
      { kind: 'repeat', key: 'physical_assets', title: 'Physical Assets & Real Estate', itemLabel: 'Asset', addLabel: '+ Add Asset',
        fields: [
          { key: 'desc', label: 'Asset Description', type: 'text', width: 'half', placeholder: 'e.g., Primary Residence, 2024 Buick Encore' },
          { key: 'category', label: 'Asset Category', type: 'select', width: 'half', options: ['Real Estate', 'Vehicle', 'Valuable Collectible / Jewelry', 'Other Tangible Asset'] },
          { key: 'value', label: 'Estimated Value ($)', type: 'number', width: 'half', placeholder: '0.00', min: 0, step: '0.01' },
          { key: 'custodian', label: 'Custodian / Storage Location', type: 'text', width: 'half', placeholder: 'e.g., Home Safe, Bank Vault' },
          ...address().map(f => f.key === 'street' ? { ...f, label: 'Jurisdictional Street Address' } : f),
        ]},
    ],
  },
  {
    number: 2.2,
    code: '2.2',
    title: 'Digital & Financial Vault',
    summary: 'Bank accounts, investments, digital credentials, and beneficiary linkages',
    intro: 'Catalog financial accounts, investment portfolios, digital accounts, and designated beneficiaries.',
    notice: 'For your security, never enter full account numbers or passwords here. Record the last 4 digits and where the login is kept (for example, "in my password manager").',
    minTier: 0,
    sections: [
      { kind: 'repeat', key: 'digital_financial_accounts', title: 'Financial Accounts & Digital Assets', itemLabel: 'Account / Asset', addLabel: '+ Add Account / Asset',
        fields: [
          { key: 'institution', label: 'Institution / Platform Name', type: 'text', width: 'half', placeholder: 'e.g., Chase Bank, Fidelity, Google' },
          { key: 'type', label: 'Account / Asset Type', type: 'select', width: 'half', options: ['Checking / Savings', 'Investment / Brokerage', 'Retirement (IRA/401k)', 'Credit Card / Line of Credit', 'Digital Credential / Domain', 'Subscription / Membership'] },
          { key: 'identifier', label: 'Last 4 Digits or Username', type: 'text', width: 'half', placeholder: 'e.g., ••••4417 or jsmith' },
          { key: 'beneficiary', label: 'Designated Beneficiary', type: 'text', width: 'half', placeholder: 'Name of Beneficiary' },
          { key: 'notes', label: 'Access Notes / Instructions', type: 'textarea', rows: 2, placeholder: 'Where the login is kept, who to contact... (no passwords)' },
        ]},
    ],
  },
  {
    number: 3.0,
    code: '3.0',
    title: 'Legal & Fiduciary Representation',
    summary: 'Executors, POA designations, and legal counsel contact details',
    intro: 'Designate legal representatives, executors, powers of attorney (POA), and primary legal counsel.',
    minTier: 0,
    sections: [
      { kind: 'repeat', key: 'fiduciary_representatives', title: 'Fiduciary & Legal Designations', itemLabel: 'Representative', addLabel: '+ Add Representative',
        fields: [
          { key: 'name', label: 'Full Name / Firm', type: 'text', width: 'half', placeholder: 'Representative name or law firm' },
          { key: 'role', label: 'Fiduciary Role', type: 'select', width: 'half', options: FIDUCIARY_ROLES },
          { key: 'phone', label: 'Phone Number', type: 'tel', width: 'half', placeholder: '(555) 000-0000' },
          { key: 'email', label: 'Email Address', type: 'email', width: 'half' },
          ...address(),
        ]},
    ],
  },
  {
    number: 4.0,
    code: '4.0',
    title: 'Directive & Memorial Planning',
    summary: 'Final disposition preferences, preneed contracts, and memorial venues',
    intro: 'Establish your final disposition preferences, preneed contracts, and memorial ceremony location instructions.',
    minTier: 0,
    sections: [
      { kind: 'fields', fields: [
        { key: 'disposition_type', label: 'Final Disposition Preference', type: 'select', required: true, options: ['Traditional Burial', 'Cremation', 'Green / Natural Burial', 'Donation for Medical Science'] },
        { key: 'preneed_details', label: 'Preneed Funeral Contract / Provider Details', type: 'text', placeholder: 'Funeral home, preneed contract number, or policy info' },
      ]},
      { kind: 'fields', title: 'Memorial Service Venue Location', fields: [
        { key: 'venue_name', label: 'Venue / Facility Name', type: 'text', placeholder: 'e.g., First Community Church or Memorial Park' },
        ...address('venue_'),
      ]},
      { kind: 'fields', fields: [
        { key: 'memorial_wishes', label: 'Special Instructions & Memorial Wishes', type: 'textarea', rows: 4, placeholder: 'Music, readings, speakers, or specific charitable donations...' },
      ]},
    ],
  },
];

export const findModule = code => MODULES.find(m => m.code === code);
