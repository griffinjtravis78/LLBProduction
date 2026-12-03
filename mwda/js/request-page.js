import { supabase, el, STATES, renderHeader, testBanner, message, loadDoc } from './mwda.js';

renderHeader('request');
document.getElementById('test-banner').append(testBanner());
const $ = id => document.getElementById(id);
const form = $('req-form');
const f = form.elements;
export const FAMILY_DISCLOSURE_VERSION = '2026-12-03';

export const NEEDS = [
  'End-of-life companionship and presence', 'Vigil planning and bedside vigil sitting', 'Legacy projects (letters, recordings, life review)',
  'End-of-life research and understanding options', 'Advance directive and care-wishes conversations', 'Comfort techniques (touch, music, environment)',
  'Respite for family caregivers', 'Family meetings and difficult conversations', 'Funeral, memorial or celebration-of-life planning',
  'Home funeral or after-death care guidance', 'Grief and bereavement support', 'Anticipatory grief support',
  'Spiritual, cultural or ritual support', 'Pediatric or perinatal loss', 'Pet loss',
  'Organizing documents and after-death tasks', 'Setting up or using LLB with the family', 'Something else (tell us below)',
];

for (const [code, name] of STATES) {
  f.state.append(el('option', { value: code, text: name }));
  f.person_state.append(el('option', { value: code, text: name }));
}
$('needs').replaceChildren(...NEEDS.map(n => el('label', { class: 'flex gap-2 text-sm' }, [el('input', { type: 'checkbox', name: 'needs', value: n, class: 'mt-1' }), n])));
loadDoc('family_disclosure', $('family-doc'));

for (const r of form.querySelectorAll('input[name="request_for"]')) r.addEventListener('change', () =>
  $('loved-one').classList.toggle('hidden', f.request_for.value !== 'loved_one'));
for (const r of form.querySelectorAll('input[name="llb_account"]')) r.addEventListener('change', () =>
  $('llb-interest-wrap').classList.toggle('hidden', f.llb_account.value === 'yes'));

// Optional: the family came from a doula's profile ("Request this doula").
const doulaId = new URLSearchParams(location.search).get('doula');
let requestedDoula = null;
if (doulaId && /^[0-9a-z-]{1,64}$/i.test(doulaId)) {
  const { data } = await supabase.rpc('get_doula', { p_id: doulaId });
  const d = Array.isArray(data) ? data[0] : data;
  if (d) {
    requestedDoula = d;
    $('doula-card').classList.remove('hidden');
    $('doula-card').replaceChildren(
      el('div', { class: 'text-sm text-slate-500', text: 'You are requesting' }),
      el('div', { class: 'text-lg font-semibold', text: `${d.first_name} ${d.last_name}`.trim() }),
      el('div', { class: 'text-sm text-slate-600', text: [d.city, d.state].filter(Boolean).join(', ') }),
      el('p', { class: 'mt-2 text-sm text-slate-600', text: 'MWDA will pass your request to this doula if you check the sharing box below, and help you find someone else if they are not available.' }),
    );
    f.consent_share_with_doula.checked = true;
  }
}

form.addEventListener('submit', async e => {
  e.preventDefault();
  const out = $('req-msg');
  const needs = [...form.querySelectorAll('input[name="needs"]:checked')].map(i => i.value);
  if (!form.checkValidity()) { form.reportValidity(); return message(out, 'Please fill in the required fields (marked *).', 'error'); }
  if (!needs.length) return message(out, 'Please check at least one thing you would like help with.', 'error');
  const v = n => f[n].value.trim();
  const payload = {
    first_name: v('first_name'), last_name: v('last_name'), street: v('street'), city: v('city'), state: f.state.value, zip: v('zip'),
    phone: v('phone'), email: v('email'), preferred_contact: f.preferred_contact.value, best_time: v('best_time'),
    request_for: f.request_for.value, person_name: v('person_name'), person_relationship: f.person_relationship.value,
    person_city: v('person_city'), person_state: f.person_state.value, care_setting: f.care_setting.value, on_hospice: f.on_hospice.value,
    timeframe: f.timeframe.value, needs, llb_account: f.llb_account.value, llb_interest: f.llb_interest.checked,
    languages: v('languages'), cultural_spiritual: v('cultural_spiritual'), virtual_ok: f.virtual_ok.checked, budget: f.budget.value,
    doula_preferences: v('doula_preferences'), how_heard: v('how_heard'), notes: v('notes'), website: v('website'),
    requested_doula_id: requestedDoula?.id ?? '', disclosure_version: FAMILY_DISCLOSURE_VERSION,
    consent_share_with_doula: f.consent_share_with_doula.checked, consent_contact: f.consent_contact.checked,
  };
  message(out, 'Sending…');
  const { error } = await supabase.rpc('submit_care_request', { p: payload });
  if (error) return message(out, 'We could not send your request. Please check your entries and try again.', 'error');
  form.classList.add('hidden');
  $('doula-card').classList.add('hidden');
  $('thanks').classList.remove('hidden');
  $('thanks').scrollIntoView();
});
