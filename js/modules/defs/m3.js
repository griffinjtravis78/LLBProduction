import { address, FIDUCIARY_ROLES } from '../options.js';

export default {
  number: 3.0,
  code: '3.0',
  title: 'Legal & Fiduciary Representation',
  summary: 'Executors, POA designations, and legal counsel contact details',
  intro: 'Designate legal representatives, executors, powers of attorney (POA), and primary legal counsel.',
  minTier: 1,
  sections: [
    { kind: 'repeat', key: 'fiduciary_representatives', title: 'Fiduciary & Legal Designations', itemLabel: 'Representative', addLabel: '+ Add Representative',
      maxRows: { 1: 3 },
      fields: [
        { key: 'name', label: 'Full Name / Firm', type: 'text', width: 'half', placeholder: 'Representative name or law firm' },
        { key: 'role', label: 'Fiduciary Role', type: 'select', width: 'half', options: FIDUCIARY_ROLES },
        { key: 'phone', label: 'Phone Number', type: 'tel', width: 'half', placeholder: '(555) 000-0000' },
        { key: 'email', label: 'Email Address', type: 'email', width: 'half' },
        ...address(),
      ]},
  ],
};
