import { supabase, el, STATES, stateName, PLANS, renderHeader } from './mwda.js';

renderHeader('find');

const stateSel = document.getElementById('state');
for (const [code, name] of STATES) stateSel.append(el('option', { value: code, text: name }));

const params = new URLSearchParams(location.search);
document.getElementById('q').value = params.get('q') ?? '';
stateSel.value = params.get('state') ?? '';

export function doulaCard(d) {
  const initials = `${d.first_name?.[0] ?? ''}${d.last_name?.[0] ?? ''}`.toUpperCase();
  const photo = d.photo_url
    ? el('img', { src: d.photo_url, alt: '', class: 'h-16 w-16 rounded-full object-cover border border-slate-200' })
    : el('div', { class: 'h-16 w-16 rounded-full bg-mwda-cream text-mwda-slate flex items-center justify-center text-xl font-semibold', text: initials || '?' });
  const badges = el('div', { class: 'flex flex-wrap gap-1 mt-1' }, [
    d.plan === 'member' ? el('span', { class: 'text-xs px-2 py-0.5 rounded-full bg-mwda-slate text-white', text: 'MWDA Member' })
                        : el('span', { class: 'text-xs px-2 py-0.5 rounded-full bg-slate-200 text-slate-700', text: 'Listed Doula' }),
    d.mwda_certified ? el('span', { class: 'text-xs px-2 py-0.5 rounded-full bg-mwda-gold text-white', text: '★ MWDA Certified' }) : null,
    d.insured ? el('span', { class: 'text-xs px-2 py-0.5 rounded-full bg-sky-50 text-sky-800', text: '🛡 Insured' }) : null,
    d.badges?.length ? el('span', { class: 'text-xs px-2 py-0.5 rounded-full border border-mwda-gold', title: d.badges.map(b => b.course).join(', '),
      text: `🎓 ${d.badges.length} MWDA course${d.badges.length === 1 ? '' : 's'}` }) : null,
    d.hourly_rate != null ? el('span', { class: 'text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-700', text: `$${Number(d.hourly_rate).toFixed(0)}/hr` }) : null,
    d.offers_virtual ? el('span', { class: 'text-xs px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800', text: 'Virtual' }) : null,
    d.accepting_clients ? null : el('span', { class: 'text-xs px-2 py-0.5 rounded-full bg-amber-50 text-amber-800', text: 'Not accepting new clients' }),
  ]);
  return el('a', { href: `doula.html?id=${encodeURIComponent(d.id)}`,
    class: 'block border border-slate-200 rounded-xl p-5 hover:shadow-md hover:border-mwda-slate transition bg-white' }, [
    el('div', { class: 'flex gap-4 items-center' }, [photo, el('div', {}, [
      el('div', { class: 'font-semibold text-lg', text: `${d.first_name} ${d.last_name}${d.credentials ? ', ' + d.credentials : ''}` }),
      el('div', { class: 'text-sm text-slate-600', text: [d.city, stateName(d.state)].filter(Boolean).join(', ') }),
      badges,
    ])]),
    d.bio ? el('p', { class: 'mt-3 text-sm text-slate-600 line-clamp-3', text: d.bio }) : null,
    d.services?.length ? el('p', { class: 'mt-3 text-xs text-mwda-slate', text: d.services.slice(0, 4).join(' · ') }) : null,
  ]);
}

async function search() {
  const q = document.getElementById('q').value.trim();
  const state = stateSel.value;
  const out = document.getElementById('results');
  const count = document.getElementById('result-count');
  count.textContent = 'Searching…';
  const { data, error } = await supabase.rpc('search_doulas', { p_state: state || null, p_query: q || null });
  if (error) { count.textContent = 'Could not load the directory. Please try again.'; return; }
  out.replaceChildren(...data.map(doulaCard));
  count.textContent = data.length
    ? `${data.length} doula${data.length === 1 ? '' : 's'}${state ? ' in ' + stateName(state) : ''}`
    : 'No doulas match yet. Try another state, or clear the search.';
}

document.getElementById('search-form').addEventListener('submit', e => {
  e.preventDefault();
  const u = new URL(location.href);
  u.searchParams.set('q', document.getElementById('q').value.trim());
  u.searchParams.set('state', stateSel.value);
  history.replaceState(null, '', u);
  search();
});
search();

const cards = document.getElementById('plan-cards');
for (const [key, p] of Object.entries(PLANS)) {
  cards.append(el('div', { class: 'bg-white rounded-xl border border-slate-200 p-6 flex flex-col' }, [
    el('div', { class: 'text-sm font-semibold text-mwda-gold uppercase tracking-wide', text: key === 'member' ? 'Recommended' : 'Already trained elsewhere' }),
    el('h3', { class: 'mt-1 text-xl font-semibold', text: p.name }),
    el('div', { class: 'mt-1 text-2xl font-semibold text-mwda-slate', text: p.price }),
    el('ul', { class: 'mt-4 space-y-1 text-sm text-slate-700 flex-1' }, p.points.map(t => el('li', { text: '✓ ' + t }))),
    el('a', { href: `join.html?plan=${key}`, class: 'mt-5 text-center px-4 py-2 rounded-md bg-mwda-slate text-white font-medium hover:bg-mwda-ink', text: `Join — ${p.name}` }),
  ]));
}
