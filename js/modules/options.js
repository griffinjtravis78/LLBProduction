// Shared answer lists and field helpers for module definitions.
// ⚑ = draft list written by Claude from the roadmap; review with Jesse.

// Street / City / State / ZIP, with an optional key prefix (e.g. 'venue_').
export const address = (prefix = '', { required = false, streetLabel = 'Street Address' } = {}) => [
  { key: `${prefix}street`, label: streetLabel, type: 'text', required },
  { key: `${prefix}city`, label: 'City', type: 'text', width: 'third', required },
  { key: `${prefix}state`, label: 'State', type: 'state', width: 'third', required },
  { key: `${prefix}zip`, label: 'ZIP Code', type: 'text', width: 'third', required, pattern: '\\d{5}(-\\d{4})?', title: '5-digit ZIP, e.g. 64801' },
];

// ⚑ BL-13: 13 predefined relationships
export const RELATIONSHIPS = [
  'Spouse', 'Domestic Partner', 'Child', 'Stepchild', 'Grandchild', 'Parent', 'Stepparent',
  'Sibling', 'Grandparent', 'Aunt / Uncle', 'Niece / Nephew', 'Cousin', 'Other Relative / Friend',
];

export const PROFESSIONAL_ROLES = ['Primary Physician', 'Attorney / Legal Counsel', 'CPA / Financial Advisor', 'Insurance Agent', 'Clergy / Spiritual Leader'];
export const FIDUCIARY_ROLES = ['Executor / Personal Representative', 'Durable Power of Attorney (Financial)', 'Healthcare Power of Attorney', 'Successor Trustee', 'Retained Attorney / Legal Counsel'];

// ---- Module 4.0 (BL-21, BL-22, BL-26, BL-23) ----
export const BURIAL = ['Traditional Burial', 'Green / Natural Burial'];
export const CREMATION = ['Cremation', 'Hydro Cremation'];
export const DISPOSITIONS = ['Traditional Burial', 'Cremation', 'Hydro Cremation', 'Green / Natural Burial', 'Donation for Medical Science'];
// ⚑
export const BURIAL_RESTING_PLACES = ['Cemetery Plot (In-Ground)', 'Mausoleum Crypt (Entombment)', 'Lawn Crypt', 'Natural Burial Ground', 'Family / Private Land', 'National / State Veterans Cemetery'];
export const CREMATION_RESTING_PLACES = ['Columbarium Niche', 'Cremation Plot / Urn Garden', 'Kept by Family', 'Scattering', 'Divided Among Family', 'National / State Veterans Cemetery'];
export const ORGAN_DONATION = ['Yes — any needed organs and tissues', 'Yes — only the organs/tissues I list', 'No', 'Undecided'];
export const ORGAN_YES = ORGAN_DONATION.slice(0, 2);
export const HONORS_REQUEST = ['Yes', 'No', 'Not applicable (not a veteran)'];
export const HONORS_ELEMENTS = ['Flag folding & presentation', 'Taps', 'Rifle volley / firing party', 'Color guard', 'Military pallbearers', 'Flyover (request)'];
// ⚑
export const SERVICE_TYPES = ['Visitation / Wake', 'Funeral Service', 'Memorial Service', 'Celebration of Life', 'Graveside / Committal', 'Religious or Cultural Rite', 'Reception / Repast'];

// ---- Module 6.0 (BL-25) ----
export const ARMY_STYLE = ['Army', 'Army National Guard', 'Army Reserve', 'Marine Corps', 'Marine Corps Reserve'];
export const NAVY_STYLE = ['Navy', 'Navy Reserve', 'Coast Guard', 'Coast Guard Reserve'];
export const AIR_STYLE = ['Air Force', 'Air National Guard', 'Air Force Reserve', 'Space Force'];
export const BRANCHES = [...ARMY_STYLE, ...NAVY_STYLE, ...AIR_STYLE];
export const SERVICE_STATUS = ['Veteran (separated)', 'Retired', 'Currently Serving', 'Medically Retired / Separated'];
export const DISCHARGE = ['Honorable', 'General (Under Honorable Conditions)', 'Other Than Honorable', 'Bad Conduct', 'Dishonorable', 'Uncharacterized / Entry-Level', 'Not yet separated'];
export const PAY_GRADES = [
  ...Array.from({ length: 9 }, (_, i) => `E-${i + 1}`),
  ...Array.from({ length: 5 }, (_, i) => `W-${i + 1}`),
  ...Array.from({ length: 10 }, (_, i) => `O-${i + 1}`),
];
// ⚑
export const CONFLICTS = ['World War II', 'Korea', 'Vietnam', 'Cold War', 'Gulf War (Desert Shield/Storm)', 'Bosnia / Kosovo', 'Afghanistan (OEF)', 'Iraq (OIF / OND)', 'Operation Inherent Resolve', 'Other'];
// ⚑
export const AWARDS = [
  'Medal of Honor', 'Distinguished Service Cross / Navy Cross / Air Force Cross', 'Silver Star', 'Bronze Star Medal',
  'Purple Heart', 'Meritorious Service Medal', 'Air Medal', 'Commendation Medal', 'Achievement Medal',
  'Combat Action Ribbon / Badge', 'Combat Infantryman Badge', 'Good Conduct Medal', 'National Defense Service Medal',
  'Global War on Terrorism Service Medal', 'Vietnam Service Medal', 'Southwest Asia Service Medal',
  'Afghanistan Campaign Medal', 'Iraq Campaign Medal', 'Other',
];

// ---- Module 5.0 (BL-24) ----
// ⚑
export const STORY_CATEGORIES = ['Childhood', 'Family', 'Love & Relationships', 'Education', 'Career & Work', 'Military Service', 'Faith & Values', 'Heritage & Traditions', 'Travel & Adventure', 'Hardship & Resilience', 'Achievement', 'Life Lesson', 'Other'];
export const COUNTRIES = ['United States', 'Canada', 'Mexico', 'United Kingdom', 'Ireland', 'Germany', 'France', 'Italy', 'Spain', 'Philippines', 'Japan', 'South Korea', 'China', 'India', 'Vietnam', 'Australia', 'Brazil', 'Puerto Rico', 'Guam', 'Other'];
export const AUDIENCES = ['Everyone', 'Family only', 'Specific people'];

// ---- Module 7.0 (BL-27) ----
export const DELIVERY_DAYS = [
  ['0', 'As soon as my passing is verified'],
  ...Array.from({ length: 30 }, (_, i) => [String(i + 1), `${i + 1} day${i ? 's' : ''} after my passing`]),
];
// ⚑
export const MILESTONES = ['Birthday', 'Graduation', 'Wedding', 'Wedding Anniversary', 'Birth of a Child', 'Holiday', 'Anniversary of My Passing', 'Other'];
export const YEARS_AFTER = Array.from({ length: 15 }, (_, i) => [String(i + 1), `${i + 1} year${i ? 's' : ''} after my passing`]);
