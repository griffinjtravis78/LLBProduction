// Draws, reloads and saves any LLB module from its definition (js/modules/registry.js).
//
// Field options supported by the engine:
//   type      text | email | tel | number | date | textarea | select | state | checkboxes
//   options   list of strings, or [value, label] pairs (select / checkboxes)
//   width     'full' (default) | 'half' | 'third'
//   showIf    { field: 'other_key', in: ['A', 'B'] } - only shown (and saved) when
//             the other answer matches. Looks in the same row first, then the page.
//   help      small grey hint under the label
// Section options: kind (fields | group | repeat), title, intro, minTier
import { supabase } from './supabase-config.js';
import { STATES, requireSession, el, showMessage } from './core.js';
import { MODULES, findModule, effectiveTier } from './modules/registry.js';

const INPUT = 'w-full px-4 py-2 border border-gray-300 rounded-lg bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none';
const WIDTH = { full: 'md:col-span-6', half: 'md:col-span-3', third: 'md:col-span-2' };
let fieldSeq = 0;

const pairs = options => options.map(o => Array.isArray(o) ? o : [o, o]);

// ---------- drawing ----------

function control(field, value) {
  const id = `f${++fieldSeq}`;
  let input;

  if (field.type === 'checkboxes') {
    const chosen = Array.isArray(value) ? value : [];
    input = el('div', { class: 'grid grid-cols-1 sm:grid-cols-2 gap-2', 'data-key': field.key, 'data-type': 'checkboxes' },
      pairs(field.options).map(([v, t]) => {
        const box = el('input', { type: 'checkbox', value: v, class: 'h-4 w-4' });
        box.checked = chosen.includes(v);
        return el('label', { class: 'flex items-center gap-2 text-sm text-gray-700' }, [box, el('span', { text: t })]);
      }));
  } else {
    const common = { id, class: INPUT, 'data-key': field.key, required: field.required };
    if (field.type === 'textarea') {
      input = el('textarea', { ...common, rows: field.rows || 3, placeholder: field.placeholder });
    } else if (field.type === 'select' || field.type === 'state') {
      const opts = field.type === 'state' ? STATES : pairs(field.options);
      input = el('select', common, [
        el('option', { value: '', text: field.type === 'state' ? 'Select State' : 'Select…' }),
        ...opts.map(([v, t]) => el('option', { value: v, text: t })),
      ]);
      // Keep an answer saved before the list changed, instead of silently losing it.
      if (value && !opts.some(([v]) => v === value)) input.append(el('option', { value, text: `${value} (previous answer)` }));
    } else {
      input = el('input', { ...common, type: field.type, placeholder: field.placeholder,
        pattern: field.pattern, title: field.title, min: field.min, max: field.max, step: field.step });
    }
    input.value = value ?? '';   // BL-11: values always set through .value, never as HTML
  }

  const wrap = el('div', { class: `col-span-6 ${WIDTH[field.width || 'full']}`, 'data-field': field.key }, [
    el('label', { for: field.type === 'checkboxes' ? undefined : id, class: 'block text-sm font-medium text-gray-700 mb-1',
      text: field.label + (field.required ? ' *' : '') }),
    field.help ? el('p', { class: 'text-xs text-gray-500 mb-1', text: field.help }) : null,
    input,
  ]);
  if (field.showIf) wrap.dataset.showIf = JSON.stringify(field.showIf);
  return wrap;
}

const fieldGrid = (fields, values = {}) =>
  el('div', { class: 'grid grid-cols-6 gap-4' }, fields.map(f => control(f, values[f.key])));

function repeatRow(section, values, list) {
  const row = el('div', { class: 'p-4 bg-gray-50 rounded-lg border border-gray-200 space-y-4', 'data-row': section.key });
  const remove = el('button', { type: 'button', class: 'text-xs text-red-600 hover:underline', text: 'Remove',
    onclick: () => { row.remove(); renumber(section, list); } });
  row.append(el('div', { class: 'flex justify-between items-center' }, [el('h4', { class: 'text-sm font-semibold text-gray-700' }), remove]),
    fieldGrid(section.fields, values));
  return row;
}

function renumber(section, list) {
  const rows = [...list.querySelectorAll(`:scope > [data-row="${section.key}"]`)];
  rows.forEach((r, i) => {
    r.querySelector('h4').textContent = `${section.itemLabel} ${i + 1}`;
    r.querySelector('button').hidden = rows.length === 1;   // always keep one row
  });
}

function lockedPanel(section) {
  return el('div', { class: 'p-4 rounded-lg bg-gray-50 border border-dashed border-gray-300 text-sm text-gray-600' }, [
    el('p', { class: 'font-medium text-gray-800', text: `🔒 ${section.title}` }),
    el('p', { text: `Included with Tier ${section.minTier} and above. Anything you saved here before is kept.` }),
    el('a', { href: 'plans.html', class: 'text-blue-900 underline', text: 'See plans' }),
  ]);
}

function drawSection(section, payload, tier) {
  const wrap = el('section', { class: 'border-t border-gray-200 pt-4 first:border-0 first:pt-0' });
  if (section.minTier && tier < section.minTier) { wrap.dataset.locked = '1'; wrap.append(lockedPanel(section)); return wrap; }

  if (section.kind === 'repeat') {
    const list = el('div', { class: 'space-y-4' });
    const limit = section.maxRows?.[tier] ?? Infinity;          // Tier row caps (roadmap matrix)
    const limitNote = el('p', { class: 'text-xs text-gray-500 mt-2', hidden: true,
      text: `Your plan includes up to ${limit} here. Upgrade for unlimited entries.` });
    const add = el('button', { type: 'button', class: 'text-sm bg-gray-100 hover:bg-gray-200 text-gray-800 font-medium px-3 py-1.5 rounded-lg border border-gray-300 disabled:opacity-50',
      text: section.addLabel, onclick: () => { list.append(repeatRow(section, {}, list)); renumber(section, list); checkLimit(); applyConditions(wrap.closest('form')); } });
    const checkLimit = () => {
      const full = list.querySelectorAll(`:scope > [data-row="${section.key}"]`).length >= limit;
      add.disabled = full; limitNote.hidden = !full;
    };
    list.addEventListener('click', e => { if (e.target.textContent === 'Remove') setTimeout(checkLimit); });
    wrap.append(el('div', { class: 'flex justify-between items-center mb-3' }, [
      el('h3', { class: 'text-lg font-medium text-gray-800', text: section.title }), add]));
    if (section.intro) wrap.append(el('p', { class: 'text-sm text-gray-600 mb-3', text: section.intro }));
    const saved = Array.isArray(payload[section.key]) && payload[section.key].length ? payload[section.key] : [{}];
    saved.forEach(v => list.append(repeatRow(section, v, list)));
    renumber(section, list);
    wrap.append(list, limitNote);
    checkLimit();
  } else {
    if (section.title) wrap.append(el('h3', { class: 'text-lg font-medium text-gray-800 mb-3', text: section.title }));
    if (section.intro) wrap.append(el('p', { class: 'text-sm text-gray-600 mb-3', text: section.intro }));
    wrap.append(fieldGrid(section.fields, section.kind === 'group' ? (payload[section.key] || {}) : payload));
  }
  return wrap;
}

// ---------- conditional questions ----------

// The question a condition depends on: same row first, then anywhere on the page.
function findController(wrapper, key, form) {
  const row = wrapper.closest('[data-row]');
  return (row && row.querySelector(`[data-field="${key}"]`)) || form.querySelector(`[data-field="${key}"]`);
}

function applyConditions(form) {
  if (!form) return;
  // Repeat a few times so chains (A shows B, B shows C) settle.
  for (let pass = 0; pass < 3; pass++) {
    form.querySelectorAll('[data-show-if]').forEach(w => {
      const rule = JSON.parse(w.dataset.showIf);
      const controller = findController(w, rule.field, form);
      const value = controller ? controller.querySelector(`[data-key="${rule.field}"]`).value : '';
      const show = !!controller && !controller.hidden && rule.in.includes(value);
      w.hidden = !show;
      w.querySelectorAll('input, select, textarea').forEach(i => { i.disabled = !show; });
    });
  }
}

// ---------- collecting answers ----------

function readFields(scope, fields) {
  const out = {};
  for (const f of fields) {
    const wrap = scope.querySelector(`[data-field="${f.key}"]`);
    if (!wrap || wrap.hidden) continue;                       // hidden questions aren't saved
    const input = wrap.querySelector(`[data-key="${f.key}"]`);
    if (f.type === 'checkboxes') out[f.key] = [...input.querySelectorAll('input:checked')].map(b => b.value);
    else out[f.key] = (f.type === 'select' || f.type === 'state') ? input.value : input.value.trim();
  }
  return out;
}

const isBlank = item => Object.values(item).every(v => v === '' || (Array.isArray(v) && !v.length));

export function sectionKeys(section) {
  return section.kind === 'fields' ? section.fields.map(f => f.key) : [section.key];
}

function collect(def, form, original) {
  // Start from what was saved, drop everything this module's questions own,
  // then add the current answers. Keys from older versions are kept; answers
  // to questions that are now hidden are cleared; locked sections are kept as-is.
  const payload = { ...original };
  const sectionEls = form.querySelectorAll(':scope > section');
  def.sections.forEach((section, i) => {
    const scope = sectionEls[i];
    if (scope.dataset.locked) return;
    sectionKeys(section).forEach(k => delete payload[k]);
    if (section.kind === 'repeat') {
      payload[section.key] = [...scope.querySelectorAll(`[data-row="${section.key}"]`)]
        .map(row => readFields(row, section.fields)).filter(item => !isBlank(item));
    } else if (section.kind === 'group') {
      payload[section.key] = readFields(scope, section.fields);
    } else {
      Object.assign(payload, readFields(scope, section.fields));
    }
  });
  payload.updated_at = new Date().toISOString();
  return payload;
}

// Required questions inside a list row only apply once that row has any answer.
function validate(def, form) {
  const blankRows = [];
  def.sections.filter(sec => sec.kind === 'repeat').forEach(sec =>
    form.querySelectorAll(`[data-row="${sec.key}"]`).forEach(row => {
      if (isBlank(readFields(row, sec.fields))) blankRows.push(row);
    }));
  blankRows.forEach(row => row.querySelectorAll('input, select, textarea').forEach(i => { i.disabled = true; }));
  const ok = form.reportValidity();
  blankRows.forEach(row => row.querySelectorAll('input, select, textarea').forEach(i => { i.disabled = false; }));
  applyConditions(form);
  return ok;
}

// ---------- page ----------

function navBar(def) {
  const i = MODULES.indexOf(def);
  const prev = MODULES[i - 1], next = MODULES[i + 1];
  const link = (href, text, primary) => el('a', { href, text, class: primary
    ? 'text-sm bg-blue-900 hover:bg-blue-800 text-white font-medium px-4 py-2 rounded-lg'
    : 'text-sm bg-gray-100 hover:bg-gray-200 text-gray-800 font-medium px-4 py-2 rounded-lg border border-gray-300' });
  return el('nav', { class: 'mt-6 pt-4 border-t border-gray-200 flex justify-between items-center' }, [
    prev ? link(`module.html?m=${prev.code}`, `← Module ${prev.code}`) : link('index.html', '← Dashboard'),
    next ? link(`module.html?m=${next.code}`, `Next: Module ${next.code} →`, true) : link('index.html', 'Dashboard →', true),
  ]);
}

async function main() {
  const root = document.getElementById('module-root');
  const def = findModule(new URLSearchParams(location.search).get('m'));
  if (!def) { root.append(el('p', { class: 'text-red-600', text: 'Module not found.' }), el('a', { href: 'index.html', class: 'text-blue-900 underline', text: 'Back to Dashboard' })); return; }

  document.title = `Module ${def.code}: ${def.title} - Life • Legacy • Bereavement`;
  const session = await requireSession();
  if (!session) return;

  root.append(
    el('h2', { class: 'text-2xl font-semibold mb-2 text-gray-800', text: `Module ${def.code}: ${def.title}` }),
    el('p', { class: 'text-gray-600 mb-6', text: def.intro }),
  );
  if (def.notice) root.append(el('p', { class: 'mb-6 p-3 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900', text: def.notice }));

  const [{ data: tenant }, { data: saved, error: loadError }] = await Promise.all([
    supabase.from('tenants').select('tier, first_name, last_name, city, state').eq('id', session.user.id).maybeSingle(),
    supabase.from('modules_data').select('payload').eq('tenant_id', session.user.id).eq('module_number', def.number).maybeSingle(),
  ]);
  const tier = effectiveTier(tenant?.tier);

  const message = el('div', { class: 'mt-4 text-sm font-medium', role: 'status' });
  if (tier < def.minTier) {
    root.append(el('div', { class: 'p-4 rounded-lg bg-gray-50 border text-gray-700 space-y-2' }, [
      el('p', { text: tier === 0
        ? '🔒 Choose a plan to start building your legacy.'
        : `🔒 This module is included with Tier ${def.minTier} and above.` }),
      el('a', { href: 'plans.html', class: 'inline-block text-sm bg-blue-900 text-white font-medium px-4 py-2 rounded-lg', text: tier === 0 ? 'Choose a plan' : 'See plans' }),
    ]), navBar(def));
    return;
  }
  if (loadError) showMessage(message, 'Could not load your saved answers. Please refresh before editing.', 'error');

  // First visit: start from what the customer already told us at sign-up.
  const original = saved?.payload || (def.prefill && tenant ? def.prefill(tenant) : {});
  if (new URLSearchParams(location.search).get('welcome') === '1') {
    root.append(el('p', { class: 'mb-6 p-3 rounded-lg bg-green-50 border border-green-200 text-sm text-green-900',
      text: 'Step 3 of 3: Welcome! We filled in what you gave us at sign-up. Add what you know now; you can come back and finish any time.' }));
  }
  const form = el('form', { class: 'space-y-6' }, def.sections.map(s => drawSection(s, original, tier)));
  const saveBtn = el('button', { type: 'submit', class: 'w-full bg-blue-900 text-white font-medium py-2 rounded-lg hover:bg-blue-800 disabled:opacity-60', text: `Save Module ${def.code}` });
  form.append(saveBtn);
  form.addEventListener('change', () => applyConditions(form));
  form.addEventListener('input', () => applyConditions(form));

  let lastSaved = original;
  form.noValidate = true;   // we validate ourselves so blank optional rows don't block saving
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!validate(def, form)) return;
    saveBtn.disabled = true; saveBtn.textContent = 'Saving…';
    const payload = collect(def, form, lastSaved);
    const { error } = await supabase.from('modules_data').upsert({
      tenant_id: session.user.id,
      module_number: def.number,
      payload,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'tenant_id,module_number' });
    saveBtn.disabled = false; saveBtn.textContent = `Save Module ${def.code}`;
    if (error) showMessage(message, 'Your answers were not saved: ' + error.message, 'error');
    else { lastSaved = payload; showMessage(message, `Module ${def.code} saved.`, 'ok'); }
  });

  root.append(form, message, navBar(def));
  applyConditions(form);
}

main();
