import { STORY_CATEGORIES, COUNTRIES, AUDIENCES } from '../options.js';

// BL-24 (Part A: text). Photo uploads arrive in Wave 5 (Tier 4).
export default {
  number: 5.0,
  code: '5.0',
  title: 'Legacy Stories & Life Lessons',
  summary: 'The stories, events, and lessons you want your family to keep',
  intro: 'Record the moments that shaped you and the lessons you want passed on. Write as much or as little as you like.',
  minTier: 2,
  sections: [
    { kind: 'repeat', key: 'legacy_entries', title: 'Stories & Life Events', itemLabel: 'Story', addLabel: '+ Add Story',
      fields: [
        { key: 'title', label: 'Story Title', type: 'text', width: 'half', placeholder: 'e.g., The summer we built the barn' },
        { key: 'category', label: 'Category', type: 'select', width: 'half', options: STORY_CATEGORIES },
        { key: 'event_date', label: 'Date (approximate is fine)', type: 'date', width: 'third' },
        { key: 'country', label: 'Country', type: 'select', width: 'third', options: COUNTRIES },
        { key: 'state', label: 'State', type: 'state', width: 'third', showIf: { field: 'country', in: ['United States'] } },
        { key: 'city', label: 'City / Place', type: 'text', width: 'half' },
        { key: 'people', label: 'People Involved', type: 'text', width: 'half', placeholder: 'Names, separated by commas' },
        { key: 'story', label: 'The Story', type: 'textarea', rows: 8 },
        { key: 'lesson', label: 'What I Learned / What I Want You to Take From This', type: 'textarea', rows: 3 },
        { key: 'audience', label: 'Who Should Receive This Story?', type: 'select', width: 'half', options: AUDIENCES },
        { key: 'audience_names', label: 'Specific People', type: 'text', width: 'half', showIf: { field: 'audience', in: ['Specific people'] } },
      ]},
  ],
};
