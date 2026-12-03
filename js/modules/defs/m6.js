import { BRANCHES, ARMY_STYLE, NAVY_STYLE, AIR_STYLE, SERVICE_STATUS, DISCHARGE, PAY_GRADES, CONFLICTS, AWARDS, COUNTRIES } from '../options.js';

const branchIs = list => ({ field: 'branch', in: list });

// BL-25 (Part A: text). Included in every tier; Extended Military Stories need Tier 3.
// Document/photo uploads (DD-214, orders, service photos) arrive in Wave 5.
export default {
  number: 6.0,
  code: '6.0',
  title: 'Military Service Record',
  summary: 'Branch, service dates, units, duty stations, awards, and service stories',
  intro: 'Thank you for your service. Record your service history so your family and funeral home can honor it accurately.',
  minTier: 1,
  sections: [
    { kind: 'fields', title: 'Service Summary', fields: [
      { key: 'branch', label: 'Branch of Service', type: 'select', width: 'half', required: true, options: BRANCHES },
      { key: 'service_status', label: 'Service Status', type: 'select', width: 'half', options: SERVICE_STATUS },
      { key: 'entry_date', label: 'Date Entered Service', type: 'date', width: 'third' },
      { key: 'separation_date', label: 'Date Separated / Retired', type: 'date', width: 'third' },
      { key: 'discharge_type', label: 'Character of Discharge', type: 'select', width: 'third', options: DISCHARGE },
      { key: 'highest_rank', label: 'Highest Rank Held', type: 'text', width: 'third', placeholder: 'e.g., Staff Sergeant' },
      { key: 'pay_grade', label: 'Pay Grade', type: 'select', width: 'third', options: PAY_GRADES },
      { key: 'primary_specialty', label: 'Primary Specialty', type: 'text', width: 'third', help: 'MOS, Rating, or AFSC',
        placeholder: 'e.g., 11B Infantryman' },
      { key: 'conflicts', label: 'Conflicts / Eras Served', type: 'checkboxes', options: CONFLICTS },
      { key: 'dd214_location', label: 'Where Is Your DD-214 Kept?', type: 'text', help: 'Funeral homes and the VA need it for honors and burial benefits.',
        placeholder: 'e.g., Fire safe in hall closet; copy with county recorder' },
    ]},
    { kind: 'repeat', key: 'duty_stations', title: 'Units & Duty Stations', itemLabel: 'Assignment', addLabel: '+ Add Assignment',
      intro: 'Unit fields change to match the branch you chose above.',
      fields: [
        { key: 'station', label: 'Installation / Duty Station', type: 'text', width: 'half', placeholder: 'e.g., Fort Leonard Wood' },
        { key: 'country', label: 'Country', type: 'select', width: 'half', options: COUNTRIES },
        { key: 'city', label: 'City', type: 'text', width: 'half' },
        { key: 'state', label: 'State', type: 'state', width: 'half', showIf: { field: 'country', in: ['United States'] } },
        { key: 'start_date', label: 'From', type: 'date', width: 'half' },
        { key: 'end_date', label: 'To', type: 'date', width: 'half' },
        // Army & Marine Corps echelons
        { key: 'division', label: 'Division', type: 'text', width: 'half', showIf: branchIs(ARMY_STYLE) },
        { key: 'brigade_regiment', label: 'Brigade / Regiment', type: 'text', width: 'half', showIf: branchIs(ARMY_STYLE) },
        { key: 'battalion', label: 'Battalion', type: 'text', width: 'half', showIf: branchIs(ARMY_STYLE) },
        { key: 'company', label: 'Company / Battery / Troop', type: 'text', width: 'half', showIf: branchIs(ARMY_STYLE) },
        // Navy & Coast Guard echelons
        { key: 'fleet_command', label: 'Fleet / Command / District', type: 'text', width: 'half', showIf: branchIs(NAVY_STYLE) },
        { key: 'ship_or_unit', label: 'Ship / Cutter / Squadron / Unit', type: 'text', width: 'half', showIf: branchIs(NAVY_STYLE) },
        { key: 'department', label: 'Department / Division', type: 'text', width: 'half', showIf: branchIs(NAVY_STYLE) },
        // Air Force & Space Force echelons
        { key: 'major_command', label: 'Major Command / Field Command', type: 'text', width: 'half', showIf: branchIs(AIR_STYLE) },
        { key: 'wing_delta', label: 'Wing / Delta', type: 'text', width: 'half', showIf: branchIs(AIR_STYLE) },
        { key: 'group', label: 'Group', type: 'text', width: 'half', showIf: branchIs(AIR_STYLE) },
        { key: 'squadron', label: 'Squadron', type: 'text', width: 'half', showIf: branchIs(AIR_STYLE) },
        { key: 'duties', label: 'Duties / Position', type: 'textarea', rows: 2 },
      ]},
    { kind: 'repeat', key: 'awards', title: 'Awards, Medals & Decorations', itemLabel: 'Award', addLabel: '+ Add Award',
      fields: [
        { key: 'award', label: 'Award / Decoration', type: 'select', width: 'half', options: AWARDS },
        { key: 'award_other', label: 'Award Name', type: 'text', width: 'half', showIf: { field: 'award', in: ['Other'] } },
        { key: 'device', label: 'Devices (Valor, Oak Leaf Clusters, Stars)', type: 'text', width: 'half', placeholder: 'e.g., with "V" device' },
        { key: 'date', label: 'Date Awarded', type: 'date', width: 'half' },
        { key: 'citation', label: 'Citation / Reason', type: 'textarea', rows: 2 },
      ]},
    { kind: 'repeat', key: 'military_stories', title: 'Extended Military Stories & Oral History', itemLabel: 'Story', addLabel: '+ Add Story',
      minTier: 3,
      fields: [
        { key: 'title', label: 'Story Title', type: 'text' },
        { key: 'story', label: 'Your Story', type: 'textarea', rows: 8 },
      ]},
  ],
};
