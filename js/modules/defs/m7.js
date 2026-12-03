import { RELATIONSHIPS, DELIVERY_DAYS, MILESTONES, YEARS_AFTER } from '../options.js';

// BL-27 Part A (text + scheduling choices). Photo/video uploads arrive in Wave 5;
// actual delivery and Legacy Forever billing arrive in Wave 6.
export default {
  number: 7.0,
  code: '7.0',
  title: 'Personal Messages & Legacy Forever',
  summary: 'Messages delivered to loved ones after your passing, and milestone messages for years to come',
  intro: 'Write messages to be delivered to the people you love after your passing. Messages are kept private until your passing is verified.',
  minTier: 2,
  sections: [
    { kind: 'repeat', key: 'personal_messages', title: 'Personal Messages (Delivered 0–30 Days After Passing)', itemLabel: 'Message', addLabel: '+ Add Message',
      maxRows: { 2: 5, 3: 15 },
      fields: [
        { key: 'recipient_name', label: 'Recipient', type: 'text', width: 'half', required: true },
        { key: 'relationship', label: 'Relationship', type: 'select', width: 'half', options: RELATIONSHIPS },
        { key: 'recipient_email', label: 'Recipient Email', type: 'email', width: 'half', required: true, help: 'Where the message will be delivered.' },
        { key: 'recipient_phone', label: 'Recipient Phone', type: 'tel', width: 'half' },
        { key: 'delivery_day', label: 'When to Deliver', type: 'select', options: DELIVERY_DAYS },
        { key: 'subject', label: 'Subject', type: 'text' },
        { key: 'message', label: 'Your Message', type: 'textarea', rows: 8, required: true },
      ]},
    { kind: 'repeat', key: 'legacy_forever', title: 'Legacy Forever Milestone Messages (1–15 Years After Passing)', itemLabel: 'Milestone Message', addLabel: '+ Add Milestone Message',
      intro: 'Each milestone message is a Legacy Forever event, purchased separately (Tier 4 includes 1 free event, Tier 5 includes 3). You can write them now; purchasing is completed from your Plans & Billing page.',
      fields: [
        { key: 'recipient_name', label: 'Recipient', type: 'text', width: 'half', required: true },
        { key: 'recipient_email', label: 'Recipient Email', type: 'email', width: 'half', required: true },
        { key: 'milestone', label: 'Milestone', type: 'select', width: 'half', options: MILESTONES },
        { key: 'milestone_detail', label: 'Milestone Details', type: 'text', width: 'half', placeholder: 'e.g., AJ’s 21st birthday, June 3' },
        { key: 'years_after', label: 'Deliver', type: 'select', options: YEARS_AFTER },
        { key: 'message', label: 'Your Message', type: 'textarea', rows: 8, required: true },
      ]},
  ],
};
