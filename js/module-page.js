// Draws, reloads and saves any LLB module from its definition in registry.js.
import { supabase } from './supabase-config.js';
import { STATES, requireSession, el, showMessage } from './core.js';
import { MODULES, findModule } from './modules/registry.js';

const INPUT = 'w-full px-4 py-2 border border-gray-300 rounded-lg bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none';
const WIDTH = { full: 'md:col-span-6', half: 'md:col-span-3', third: 'md:col-span-2' };
let fieldSeq = 0;

// ---------- drawing ----------

function control(field, value) {
  const id = `f${++fieldSeq}`;
  const common = { id, class: INPUT, 'data-key': field.key, required: field.required };
  let input;
  if (field.type === 'textarea') {
    input = el('textarea', { ...common, rows: field.rows || 3, placeholder: field.placeholder });
  } else if (field.type === 'select' || field.type === 'state') {
    const opts = field.type === 'state'
      ? STATES.map(([v, t]) => [v, t])
      : field.options.map(o => [o, o]);
    input = el('select', common, [
      el('option', { value: '', text: field.type === 'state' ? 'Select State' : 'Select…' }),
      ...opts.map(([v, t]) => el('option', { value: v, text: t })),
    ]);
  } else {
    input = el('input', { ...common, type: field.type, placeholder: field.placeholder,
      pattern: field.pattern, title: field.title, min: field.min, step: field.step });
  }
  input.value = value ?? '';   // BL-11: values always set through .value
  return el('div', { class: `col-span-6 ${WIDTH[field.width || 'full']}` }, [
    el('label', { for: id, class: 'block text-sm font-medium text-gray-700 mb-1', text: field.label + (field.required ? ' *' : '') }),
    input,
  ]);
}

function fieldGrid(fields, values = {}) {
  return el('div', { class: 'grid grid-cols-6 gap-4' }, fields.map(f => control(f, values[f.key])));
}

function repeatRow(section, values, index, container) {
  const row = el('div', { class: 'p-4 bg-gray-50 rounded-lg border border-gray-200 space-y-4', 'data-row': section.key });
  const heading = el('h4', { class: 'text-sm font-semibold text-gray-700' });
  const remove = el('button', { type: 'button', class: 'text-xs text-red-600 hover:underline', text: 'Remove',
    onclick: () => { row.remove(); renumber(section, container); } });
  row.append(el('div', { class: 'flex justify-between items-center' }, [heading, remove]), fieldGrid(section.fields, values));
  return row;
}

function renumber(section, container) {
  const rows = [...container.querySelectorAll(`[data-row="${section.key}"]`)];
  rows.forEach((r, i) => {
    r.querySelector('h4').textContent = `${section.itemLabel} ${i + 1}`;
    r.querySelector('button').hidden = rows.length === 1;   // always keep one row
  });
}

function drawSection(section, payload) {
  const wrap = el('section', { class: 'border-t border-gray-200 pt-4 first:border-0 first:pt-0', 'data-section': section.kind });
  if (section.kind === 'repeat') {
    const list = el('div', { class: 'space-y-4' });
    const add = el('button', { type: 'button', class: 'text-sm bg-gray-100 hover:bg-gray-200 text-gray-800 font-medium px-3 py-1.5 rounded-lg border border-gray-300',
      text: section.addLabel, onclick: () => { list.append(repeatRow(section, {}, 0, list)); renumber(section, list); } });
    wrap.append(el('div', { class: 'flex justify-between items-center mb-3' }, [
      el('h3', { class: 'text-lg font-medium text-gray-800', text: section.title }), add]));
    const saved = Array.isArray(payload[section.key]) && payload[section.key].length ? payload[section.key] : [{}];
    saved.forEach(v => list.append(repeatRow(section, v, 0, list)));
    renumber(section, list);
    wrap.append(list);
  } else {
    if (section.title) wrap.append(el('h3', { class: 'text-lg font-medium text-gray-800 mb-3', text: section.title }));
    const values = section.kind === 'group' ? (payload[section.key] || {}) : payload;
    wrap.append(fieldGrid(section.fields, values));
  }
  wrap.dataset.key = section.key || '';
  return wrap;
}

// ---------- collecting answers ----------

function readFields(scope, fields) {
  const out = {};
  for (const f of fields) {
    const input = scope.querySelector(`[data-key="${f.key}"]`);
    out[f.key] = f.type === 'select' || f.type === 'state' ? input.value : input.value.trim();
  }
  return out;
}

function collect(def, form) {
  const payload = {};
  const sectionEls = form.querySelectorAll('section');
  def.sections.forEach((section, i) => {
    const scope = sectionEls[i];
    if (section.kind === 'repeat') {
      payload[section.key] = [...scope.querySelectorAll(`[data-row="${section.key}"]`)]
        .map(row => readFields(row, section.fields))
        .filter(item => Object.values(item).some(v => v !== ''));   // skip blank rows
    } else if (section.kind === 'group') {
      payload[section.key] = readFields(scope, section.fields);
    } else {
      Object.assign(payload, readFields(scope, section.fields));
    }
  });
  payload.updated_at = new Date().toISOString();
  return payload;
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

  document.title = `Module ${def.code}: ${def.title} - Life's Legacy Blueprint`;
  const session = await requireSession();
  if (!session) return;

  root.append(
    el('h2', { class: 'text-2xl font-semibold mb-2 text-gray-800', text: `Module ${def.code}: ${def.title}` }),
    el('p', { class: 'text-gray-600 mb-6', text: def.intro }),
  );
  if (def.notice) root.append(el('p', { class: 'mb-6 p-3 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900', text: def.notice }));

  const [{ data: tenant }, { data: saved, error: loadError }] = await Promise.all([
    supabase.from('tenants').select('tier').eq('id', session.user.id).maybeSingle(),
    supabase.from('modules_data').select('payload').eq('tenant_id', session.user.id).eq('module_number', def.number).maybeSingle(),
  ]);

  const message = el('div', { class: 'mt-4 text-sm font-medium', role: 'status' });
  if ((tenant?.tier ?? 0) < def.minTier) {
    root.append(el('p', { class: 'p-4 rounded-lg bg-gray-50 border text-gray-700', text: 'This module is included in a higher plan. Upgrade to unlock it.' }), navBar(def));
    return;
  }
  if (loadError) showMessage(message, 'Could not load your saved answers. Please refresh before editing.', 'error');

  const payload = saved?.payload || {};
  const form = el('form', { class: 'space-y-6', novalidate: false }, def.sections.map(s => drawSection(s, payload)));
  const saveBtn = el('button', { type: 'submit', class: 'w-full bg-blue-900 text-white font-medium py-2 rounded-lg hover:bg-blue-800 disabled:opacity-60', text: `Save Module ${def.code}` });
  form.append(saveBtn);

  form.addEventListener('submit', async e => {
    e.preventDefault();
    saveBtn.disabled = true; saveBtn.textContent = 'Saving…';
    const { error } = await supabase.from('modules_data').upsert({
      tenant_id: session.user.id,
      module_number: def.number,
      payload: collect(def, form),
      updated_at: new Date().toISOString(),
    }, { onConflict: 'tenant_id,module_number' });
    saveBtn.disabled = false; saveBtn.textContent = `Save Module ${def.code}`;
    if (error) showMessage(message, 'Your answers were not saved: ' + error.message, 'error');
    else showMessage(message, `Module ${def.code} saved.`, 'ok');
  });

  root.append(form, message, navBar(def));
}

main();
