// Sign in / create account, then the module dashboard.
// New accounts go straight on to choosing a plan (plans.html?welcome=1),
// so registration is one continuous path: account -> plan -> Module 1.0.
import { supabase } from './supabase-config.js';
import { el, showMessage, STATES } from './core.js';
import { MODULES, effectiveTier } from './modules/registry.js';

const $ = id => document.getElementById(id);
const message = $('message');
const params = new URLSearchParams(location.search);

// ---------- tabs ----------
function setMode(mode) {
  const signup = mode === 'signup';
  $('login-form').hidden = signup;
  $('signup-form').hidden = !signup;
  const on = 'flex-1 py-2 text-center font-medium text-blue-900 border-b-2 border-blue-900';
  const off = 'flex-1 py-2 text-center font-medium text-gray-500 hover:text-gray-700';
  $('tab-signup').className = signup ? on : off;
  $('tab-login').className = signup ? off : on;
  $('tab-signup').setAttribute('aria-selected', String(signup));
  $('tab-login').setAttribute('aria-selected', String(!signup));
  message.textContent = '';
}
$('tab-login').onclick = () => setMode('login');
$('tab-signup').onclick = () => setMode('signup');
$('su-state').append(el('option', { value: '', text: 'Select State' }), ...STATES.map(([v, t]) => el('option', { value: v, text: t })));
setMode(params.get('mode') === 'signup' ? 'signup' : 'login');

if (params.get('signin') === 'required') showMessage(message, 'Please sign in to open your Legacy Modules.', 'info');

// ---------- after sign-in ----------
const plansUrl = () => new URL('plans.html?welcome=1', location.href).href;

async function loadTenant(userId) {
  const { data } = await supabase.from('tenants').select('tier, first_name, last_name').eq('id', userId).maybeSingle();
  return data;
}

function displayName(tenant, session) {
  const name = [tenant?.first_name, tenant?.last_name].filter(n => n && n !== 'New' && n !== 'User').join(' ');
  return name || session.user.email;
}

async function showDashboard(session) {
  const tenant = await loadTenant(session.user.id);
  const tier = effectiveTier(tenant?.tier);
  $('auth-status').textContent = `Signed in: ${displayName(tenant, session)}`;
  $('auth-container').hidden = true;
  $('nav-modules').classList.remove('hidden');
  $('plan-banner').replaceChildren(tier === 0
    ? el('div', { class: 'mb-4 p-4 rounded-lg bg-blue-50 border border-blue-200 text-sm text-blue-900 flex flex-wrap justify-between items-center gap-3' }, [
        el('span', { text: 'One more step: choose a plan to unlock your Legacy Modules.' }),
        el('a', { href: 'plans.html?welcome=1', class: 'bg-blue-900 text-white font-medium px-4 py-2 rounded-lg', text: 'Choose a plan' }),
      ])
    : '');
  $('module-list').replaceChildren(...MODULES.map(m => {
    const locked = tier < m.minTier;
    return el('li', {}, el('a', { href: `module.html?m=${m.code}`, 'data-module': m.code,
      class: 'text-blue-900 hover:text-blue-700 font-medium flex items-center justify-between p-4 bg-gray-50 rounded-lg border border-gray-200 hover:border-blue-300 shadow-sm' + (locked ? ' opacity-70' : '') }, [
      el('div', {}, [
        el('span', { class: 'block font-semibold', text: `Module ${m.code}: ${m.title}` }),
        el('span', { class: 'text-xs text-gray-500', text: locked ? `Included with Tier ${m.minTier}+ · ${m.summary}` : m.summary }),
      ]),
      el('span', { class: 'text-blue-900 font-bold', text: locked ? '🔒' : '→' }),
    ]));
  }));
  return tier;
}

// Signed-in customers without a plan go straight to choosing one.
async function afterSignIn(session) {
  const tenant = await loadTenant(session.user.id);
  if (effectiveTier(tenant?.tier) === 0) { location.assign('plans.html?welcome=1'); return; }
  await showDashboard(session);
}

// ---------- forms ----------
$('login-form').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = e.submitter; btn.disabled = true; btn.textContent = 'Signing in…';
  const { data, error } = await supabase.auth.signInWithPassword({ email: $('login-email').value.trim(), password: $('login-password').value });
  btn.disabled = false; btn.textContent = 'Sign In';
  if (error) {
    const unconfirmed = /confirm/i.test(error.message);
    showMessage(message, unconfirmed ? 'Please confirm your email first: open the link we sent you, then sign in.' : 'That email and password don’t match. Try again or create an account.', 'error');
    return;
  }
  await afterSignIn(data.session);
});

$('signup-form').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = e.submitter; btn.disabled = true; btn.textContent = 'Creating your account…';
  const email = $('su-email').value.trim();
  const { data, error } = await supabase.auth.signUp({
    email,
    password: $('su-password').value,
    options: {
      // Saved to the account by the sign-up trigger (handle_new_user).
      data: { first_name: $('su-first').value.trim(), last_name: $('su-last').value.trim(), city: $('su-city').value.trim(), state: $('su-state').value },
      emailRedirectTo: plansUrl(),
    },
  });
  btn.disabled = false; btn.textContent = 'Create Account & Choose a Plan';
  if (error) {
    showMessage(message, /registered/i.test(error.message) ? 'An account with that email already exists. Use Sign In instead.' : error.message, 'error');
    return;
  }
  if (data.session) { location.assign('plans.html?welcome=1'); return; }
  // Email confirmation is turned on: one click in the email brings them to step 2.
  $('signup-form').replaceChildren(el('div', { class: 'p-4 rounded-lg bg-green-50 border border-green-200 text-green-900 space-y-2' }, [
    el('p', { class: 'font-semibold', text: 'Check your email to finish step 1.' }),
    el('p', { text: `We sent a confirmation link to ${email}. Click it and you’ll go straight to choosing your plan.` }),
  ]));
});

$('logout-btn').onclick = async () => { await supabase.auth.signOut(); location.assign('index.html'); };

// ---------- on load ----------
const { data: { session } } = await supabase.auth.getSession();
if (session) await showDashboard(session);
