import { address, RELATIONSHIPS, PROFESSIONAL_ROLES } from '../options.js';

export default {
  number: 1.0,
  code: '1.0',
  title: 'Personal & Estate Foundation',
  summary: 'Core profile, primary residence, family roster, and professional contacts',
  intro: 'Establish your core profile, primary residence, family roster, and professional contacts to initialize your legacy blueprint.',
  minTier: 1,
  // Carry sign-up answers forward so nothing is typed twice.
  prefill: t => {
    const real = v => (v && !['New', 'User', 'Pending'].includes(v) ? v : '');
    return {
      legal_name: [real(t.first_name), real(t.last_name)].filter(Boolean).join(' '),
      residence: { street: '', city: real(t.city), state: real(t.city) ? t.state : '', zip: '' },
    };
  },
  sections: [
    { kind: 'fields', fields: [
      { key: 'legal_name', label: 'Primary Legal Name', type: 'text', required: true, placeholder: 'Full Legal Name' },
    ]},
    { kind: 'group', key: 'residence', title: 'Primary Residence Address', fields: address('', { required: true }) },
    { kind: 'repeat', key: 'family_members', title: 'Immediate Family Members', itemLabel: 'Family Member', addLabel: '+ Add Family Member',
      maxRows: { 1: 5 },
      fields: [
        { key: 'name', label: 'Full Name', type: 'text', width: 'half' },
        { key: 'relationship', label: 'Relationship', type: 'select', width: 'half', options: RELATIONSHIPS },          // BL-13
        { key: 'phone', label: 'Phone Number', type: 'tel', width: 'third', placeholder: '(555) 000-0000' },          // BL-15
        { key: 'alt_phone', label: 'Alternate Phone', type: 'tel', width: 'third', placeholder: '(555) 000-0000' },   // BL-15
        { key: 'email', label: 'Email Address', type: 'email', width: 'third' },                                      // BL-15
        ...address(),
      ]},
    { kind: 'repeat', key: 'professional_contacts', title: 'Professional & Fiduciary Contacts', itemLabel: 'Professional Contact', addLabel: '+ Add Professional',
      maxRows: { 1: 3 },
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
};
