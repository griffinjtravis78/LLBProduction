export default {
  number: 2.2,
  code: '2.2',
  title: 'Digital & Financial Vault',
  summary: 'Bank accounts, investments, digital credentials, and beneficiary linkages',
  intro: 'Catalog financial accounts, investment portfolios, digital accounts, and designated beneficiaries.',
  notice: 'For your security, never enter full account numbers or passwords here. Record the last 4 digits and where the login is kept (for example, "in my password manager").',
  minTier: 1,
  sections: [
    { kind: 'repeat', key: 'digital_financial_accounts', title: 'Financial Accounts & Digital Assets', itemLabel: 'Account / Asset', addLabel: '+ Add Account / Asset',
      maxRows: { 1: 5 },
      fields: [
        { key: 'institution', label: 'Institution / Platform Name', type: 'text', width: 'half', placeholder: 'e.g., Chase Bank, Fidelity, Google' },
        { key: 'type', label: 'Account / Asset Type', type: 'select', width: 'half', options: ['Checking / Savings', 'Investment / Brokerage', 'Retirement (IRA/401k)', 'Credit Card / Line of Credit', 'Digital Credential / Domain', 'Subscription / Membership'] },
        { key: 'identifier', label: 'Last 4 Digits or Username', type: 'text', width: 'half', placeholder: 'e.g., ••••4417 or jsmith' },
        { key: 'beneficiary', label: 'Designated Beneficiary', type: 'text', width: 'half', placeholder: 'Name of Beneficiary' },
        { key: 'notes', label: 'Access Notes / Instructions', type: 'textarea', rows: 2, placeholder: 'Where the login is kept, who to contact... (no passwords)' },
      ]},
  ],
};
