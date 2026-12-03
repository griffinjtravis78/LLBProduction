import { address, DISPOSITIONS, BURIAL, CREMATION, BURIAL_RESTING_PLACES, CREMATION_RESTING_PLACES,
  ORGAN_DONATION, ORGAN_YES, HONORS_REQUEST, HONORS_ELEMENTS, BRANCHES, RELATIONSHIPS, SERVICE_TYPES } from '../options.js';

const PLACED = [...BURIAL, ...CREMATION];

export default {
  number: 4.0,
  code: '4.0',
  title: 'Directive & Memorial Planning',
  summary: 'Final disposition, resting place, organ donation, military honors, and memorial services',
  intro: 'Establish your final disposition preferences, resting place, donation wishes, honors, and memorial service plans.',
  minTier: 1,
  sections: [
    // BL-21: disposition + dynamic resting place / entombment details
    { kind: 'fields', title: 'Final Disposition & Resting Place', fields: [
      { key: 'disposition_type', label: 'Final Disposition Preference', type: 'select', required: true, options: DISPOSITIONS },
      { key: 'burial_resting_place', label: 'Resting Place / Entombment', type: 'select', width: 'half', options: BURIAL_RESTING_PLACES,
        showIf: { field: 'disposition_type', in: BURIAL } },
      { key: 'cremation_resting_place', label: 'Final Placement of Remains', type: 'select', width: 'half', options: CREMATION_RESTING_PLACES,
        showIf: { field: 'disposition_type', in: CREMATION } },
      { key: 'body_donation_program', label: 'Body Donation Program / Institution', type: 'text',
        placeholder: 'e.g., KU School of Medicine Willed Body Program', showIf: { field: 'disposition_type', in: ['Donation for Medical Science'] } },
      { key: 'cemetery_name', label: 'Cemetery / Facility Name', type: 'text', width: 'half', showIf: { field: 'disposition_type', in: PLACED } },
      { key: 'plot_details', label: 'Section / Lot / Plot / Niche', type: 'text', width: 'half', placeholder: 'e.g., Section B, Lot 14, Space 2',
        showIf: { field: 'disposition_type', in: PLACED } },
      ...address('rest_').map(f => ({ ...f, showIf: { field: 'disposition_type', in: PLACED } })),
      { key: 'preneed_details', label: 'Preneed Funeral Contract / Provider Details', type: 'text', placeholder: 'Funeral home, preneed contract number, or policy info' },
    ]},
    // BL-22: organ, eye & tissue donation
    { kind: 'fields', title: 'Organ, Eye & Tissue Donation', fields: [
      { key: 'organ_donation', label: 'Do you wish to be a donor?', type: 'select', options: ORGAN_DONATION },
      { key: 'donor_registry', label: 'Donor Registry / Registration', type: 'text', placeholder: 'e.g., Registered on Missouri driver’s license',
        showIf: { field: 'organ_donation', in: ORGAN_YES } },
      { key: 'organs_specified', label: 'Organs / Tissues You Wish to Donate', type: 'textarea', rows: 2,
        showIf: { field: 'organ_donation', in: [ORGAN_YES[1]] } },
      { key: 'donation_notes', label: 'Donation Notes', type: 'textarea', rows: 2, showIf: { field: 'organ_donation', in: ORGAN_YES } },
    ]},
    // BL-26: military funeral honors
    { kind: 'fields', title: 'Military Funeral Honors', fields: [
      { key: 'military_honors_requested', label: 'Military Funeral Honors Requested?', type: 'select', options: HONORS_REQUEST },
      { key: 'honors_branch', label: 'Branch of Service', type: 'select', width: 'half', options: BRANCHES,
        showIf: { field: 'military_honors_requested', in: ['Yes'] } },
      { key: 'honors_elements', label: 'Honors Elements Requested', type: 'checkboxes', options: HONORS_ELEMENTS,
        showIf: { field: 'military_honors_requested', in: ['Yes'] } },
      { key: 'flag_recipient_name', label: 'Flag Recipient', type: 'text', width: 'half', showIf: { field: 'military_honors_requested', in: ['Yes'] } },
      { key: 'flag_recipient_relationship', label: 'Recipient’s Relationship', type: 'select', width: 'half', options: RELATIONSHIPS,
        showIf: { field: 'military_honors_requested', in: ['Yes'] } },
      { key: 'honors_notes', label: 'Honors Notes', type: 'textarea', rows: 2, help: 'A DD-214 is normally required to schedule honors; store it in Module 6.0.',
        showIf: { field: 'military_honors_requested', in: ['Yes'] } },
    ]},
    // BL-23: repeatable venues with service type + point of contact
    { kind: 'repeat', key: 'memorial_venues', title: 'Memorial Services & Venues', itemLabel: 'Service', addLabel: '+ Add Service / Venue',
      maxRows: { 1: 1 },
      fields: [
        { key: 'service_type', label: 'Service Type', type: 'select', width: 'half', options: SERVICE_TYPES },
        { key: 'venue_name', label: 'Venue / Facility Name', type: 'text', width: 'half', placeholder: 'e.g., First Community Church' },
        ...address(),
        { key: 'poc_name', label: 'Venue Point of Contact', type: 'text', width: 'third' },
        { key: 'poc_phone', label: 'Contact Phone', type: 'tel', width: 'third' },
        { key: 'poc_email', label: 'Contact Email', type: 'email', width: 'third' },
      ]},
    { kind: 'fields', fields: [
      { key: 'memorial_wishes', label: 'Special Instructions & Memorial Wishes', type: 'textarea', rows: 4, placeholder: 'Music, readings, speakers, or specific charitable donations...' },
    ]},
  ],
};
