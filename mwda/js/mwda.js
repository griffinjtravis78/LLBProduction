// Shared helpers for the MWDA site and learning platform.
// Same Supabase project and login as LLB: one account works everywhere.
import { supabase } from '../../js/supabase-config.js';
export { supabase };

export const STATES = [['AL','Alabama'],['AK','Alaska'],['AZ','Arizona'],['AR','Arkansas'],['CA','California'],['CO','Colorado'],['CT','Connecticut'],['DE','Delaware'],['DC','District of Columbia'],['FL','Florida'],['GA','Georgia'],['HI','Hawaii'],['ID','Idaho'],['IL','Illinois'],['IN','Indiana'],['IA','Iowa'],['KS','Kansas'],['KY','Kentucky'],['LA','Louisiana'],['ME','Maine'],['MD','Maryland'],['MA','Massachusetts'],['MI','Michigan'],['MN','Minnesota'],['MS','Mississippi'],['MO','Missouri'],['MT','Montana'],['NE','Nebraska'],['NV','Nevada'],['NH','New Hampshire'],['NJ','New Jersey'],['NM','New Mexico'],['NY','New York'],['NC','North Carolina'],['ND','North Dakota'],['OH','Ohio'],['OK','Oklahoma'],['OR','Oregon'],['PA','Pennsylvania'],['RI','Rhode Island'],['SC','South Carolina'],['SD','South Dakota'],['TN','Tennessee'],['TX','Texas'],['UT','Utah'],['VT','Vermont'],['VA','Virginia'],['WA','Washington'],['WV','West Virginia'],['WI','Wisconsin'],['WY','Wyoming']];
export const stateName = code => (STATES.find(s => s[0] === code) || [code, code || ''])[1];

export const SERVICES = [
  'Companionship & presence', 'Vigil planning & sitting', 'Legacy projects', 'Advance care planning support',
  'Comfort care techniques', 'Caregiver respite', 'Family meetings & communication', 'Funeral & memorial planning',
  'Home funeral guidance', 'Grief & bereavement support', 'Spiritual & cultural rituals', 'Pediatric & perinatal loss',
  'Digital legacy & paperwork', 'Virtual support',
];

export const PLANS = {
  member: { name: 'MWDA Membership', price: '$199.99 / year', badge: 'MWDA Member',
    points: ['Listed in the MWDA doula directory', 'Free access to all MWDA training courses', 'Certificates and the MWDA Certified badge', 'Member badge on your profile'] },
  listing: { name: 'Listing Only', price: '$299.99 / year', badge: 'Listed Doula',
    points: ['Listed in the MWDA doula directory', 'For doulas trained elsewhere', 'Show your outside certifications', 'MWDA training not included'] },
};

// Small DOM builder: text is always set as text, never HTML (safe for user content).
export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of [].concat(children)) if (c !== null && c !== undefined && c !== false) node.append(c);
  return node;
}

export function message(target, text, kind = 'info') {
  const color = { info: 'text-slate-700', ok: 'text-green-700', error: 'text-red-700' }[kind];
  target.textContent = text;
  target.className = `mt-3 text-sm font-medium ${color}`;
}

// Base path of the site: works at /LLBProduction/mwda/... (GitHub Pages) and at /mwda/... locally.
export const MWDA_BASE = location.pathname.replace(/\/mwda\/.*$/, '/mwda/');

export async function currentSession() {
  const { data: { session } } = await supabase.auth.getSession();
  return session;
}

export async function requireDoulaSession() {
  const session = await currentSession();
  if (!session) { location.replace(MWDA_BASE + 'join.html?signin=1&next=' + encodeURIComponent(location.pathname + location.search)); return null; }
  return session;
}

// Active plan for the signed-in user: { plan, status, current_period_end, ... } or null
export async function loadMembership(userId) {
  const { data } = await supabase.from('doula_memberships').select('*').eq('user_id', userId).maybeSingle();
  return data;
}
export const isActive = m => !!m && ['active', 'trialing', 'past_due'].includes(m.status) &&
  (!m.current_period_end || new Date(m.current_period_end) > new Date());

export const fmtDate = d => d ? new Date(d).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : '';

// Shared header: logo, nav, and sign-in state.
export async function renderHeader(active) {
  const host = document.getElementById('site-header');
  if (!host) return;
  const session = await currentSession();
  const link = (href, text, key) => el('a', { href: MWDA_BASE + href, text,
    class: `px-3 py-2 rounded-md text-sm font-medium ${active === key ? 'bg-mwda-slate text-white' : 'text-mwda-ink hover:bg-mwda-cream'}` });
  const nav = el('nav', { class: 'flex flex-wrap items-center gap-1' }, [
    link('index.html#find', 'Find a Doula', 'find'),
    link('join.html', 'For Doulas', 'join'),
    link('learn/index.html', 'Training', 'learn'),
    session ? link('account.html', 'My Account', 'account') : link('join.html?signin=1', 'Sign In', 'signin'),
  ]);
  if (session) nav.append(el('button', { type: 'button', text: 'Sign out', class: 'px-3 py-2 text-sm text-slate-500 hover:text-mwda-ink',
    onclick: async () => { await supabase.auth.signOut(); location.href = MWDA_BASE + 'index.html'; } }));
  host.replaceChildren(el('div', { class: 'max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3' }, [
    el('a', { href: MWDA_BASE + 'index.html', class: 'flex items-center gap-3' }, [
      el('img', { src: MWDA_BASE + 'assets/mwda-mark.png', alt: '', class: 'h-9 w-auto' }),
      el('span', { class: 'leading-tight' }, [
        el('span', { class: 'block text-lg font-semibold text-mwda-ink', text: 'Midwestern Doula Association' }),
        el('span', { class: 'block text-xs tracking-wide text-mwda-slate', text: 'End-of-life doulas · Training · Directory' }),
      ]),
    ]),
    nav,
  ]));
}

export function testBanner() {
  return el('div', { class: 'bg-amber-50 border-b border-amber-200 text-amber-900 text-sm text-center px-4 py-2' }, [
    el('strong', { text: 'Test mode. ' }),
    'No real charges. Pay with card 4242 4242 4242 4242, any future date, any 3-digit CVC, any ZIP.',
  ]);
}

export async function callBilling(body) {
  const { data, error } = await supabase.functions.invoke('mwda-billing', { body });
  if (error) {
    let msg = 'Something went wrong. Please try again.';
    try { const j = await error.context.json(); if (j?.error) msg = j.error; } catch { /* keep default */ }
    throw new Error(msg);
  }
  return data;
}
