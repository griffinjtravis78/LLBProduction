import { supabase, el, STATES, PLANS, renderHeader, testBanner, message, currentSession,
  loadMembership, isActive, callBilling, MWDA_BASE } from './mwda.js';

renderHeader('join');
document.getElementById('test-banner').append(testBanner());

const params = new URLSearchParams(location.search);
const wantedPlan = params.get('plan');
const nextParam = params.get('next');
// Only follow "next" back into our own MWDA pages.
const safeNext = nextParam && nextParam.startsWith(MWDA_BASE) && !nextParam.includes('//') ? nextParam : null;

const stateSel = document.getElementById('su-state');
for (const [code, name] of STATES) stateSel.append(el('option', { value: code, text: name }));

function steps(n) {
  const labels = ['Create account', 'Choose plan', 'Build your profile'];
  document.getElementById('steps').replaceChildren(...labels.map((t, i) => el('li', {
    class: `px-3 py-1 rounded-full ${i < n ? 'bg-emerald-100 text-emerald-800' : i === n ? 'bg-mwda-slate text-white' : 'bg-white text-slate-500 border border-slate-200'}`,
    text: `${i < n ? '✓' : i + 1 + '.'} ${t}`,
  })));
}

function showTab(which) {
  const su = which === 'signup';
  document.getElementById('signup-form').classList.toggle('hidden', !su);
  document.getElementById('signin-form').classList.toggle('hidden', su);
  document.getElementById('tab-signup').className = `flex-1 pb-2 font-medium border-b-2 ${su ? 'border-mwda-slate text-mwda-slate' : 'border-transparent text-slate-400'}`;
  document.getElementById('tab-signin').className = `flex-1 pb-2 font-medium border-b-2 ${!su ? 'border-mwda-slate text-mwda-slate' : 'border-transparent text-slate-400'}`;
}
document.getElementById('tab-signup').onclick = () => showTab('signup');
document.getElementById('tab-signin').onclick = () => showTab('signin');

const friendly = msg => /already registered|already exists/i.test(msg) ? 'That email already has an account. Use the Sign in tab.'
  : /invalid login/i.test(msg) ? 'Email or password is not right. Please try again.'
  : /rate limit/i.test(msg) ? 'Too many attempts. Please wait a minute and try again.' : msg;

document.getElementById('signup-form').addEventListener('submit', async e => {
  e.preventDefault();
  const out = document.getElementById('account-msg');
  message(out, 'Creating your account…');
  const { data, error } = await supabase.auth.signUp({
    email: document.getElementById('su-email').value.trim(),
    password: document.getElementById('su-password').value,
    options: {
      data: { app: 'mwda', first_name: document.getElementById('su-first').value.trim(),
        last_name: document.getElementById('su-last').value.trim(),
        city: document.getElementById('su-city').value.trim(), state: stateSel.value },
      emailRedirectTo: new URL(MWDA_BASE + 'join.html' + (wantedPlan ? `?plan=${wantedPlan}` : ''), location.origin).href,
    },
  });
  if (error) return message(out, friendly(error.message), 'error');
  if (!data.session) return message(out, 'Check your email to confirm your account, then come back and sign in.', 'ok');
  await afterSignIn(data.session);
});

document.getElementById('signin-form').addEventListener('submit', async e => {
  e.preventDefault();
  const out = document.getElementById('account-msg');
  message(out, 'Signing in…');
  const { data, error } = await supabase.auth.signInWithPassword({
    email: document.getElementById('si-email').value.trim(), password: document.getElementById('si-password').value });
  if (error) return message(out, friendly(error.message), 'error');
  await afterSignIn(data.session);
});

async function afterSignIn(session) {
  // Make sure an LLB-first user also has a doula profile row to edit.
  await supabase.from('doula_profiles').upsert({ id: session.user.id }, { onConflict: 'id', ignoreDuplicates: true });
  const m = await loadMembership(session.user.id);
  if (safeNext) return location.replace(safeNext);
  if (isActive(m)) return location.replace(MWDA_BASE + 'account.html');
  showPlans();
}

function showPlans() {
  steps(1);
  document.getElementById('account-step').classList.add('hidden');
  document.getElementById('plan-step').classList.remove('hidden');
  const cards = document.getElementById('plan-cards');
  cards.replaceChildren();
  for (const [key, p] of Object.entries(PLANS)) {
    const btn = el('button', { type: 'button', class: 'mt-5 px-4 py-2 rounded-md bg-mwda-slate text-white font-medium hover:bg-mwda-ink', text: `Choose ${p.name}` });
    btn.addEventListener('click', async () => {
      const out = document.getElementById('plan-msg');
      btn.disabled = true;
      message(out, 'Opening secure checkout…');
      try {
        const { url } = await callBilling({ action: 'checkout', plan: key });
        location.href = url;
      } catch (err) {
        message(out, err.message, 'error');
        btn.disabled = false;
      }
    });
    cards.append(el('div', { class: `bg-white rounded-xl border p-6 flex flex-col ${wantedPlan === key ? 'border-mwda-slate ring-2 ring-mwda-slate' : 'border-slate-200'}` }, [
      el('div', { class: 'text-sm font-semibold text-mwda-gold uppercase tracking-wide', text: key === 'member' ? 'Includes free training' : 'Directory listing only' }),
      el('h2', { class: 'mt-1 text-xl font-semibold', text: p.name }),
      el('div', { class: 'mt-1 text-2xl font-semibold text-mwda-slate', text: p.price }),
      el('ul', { class: 'mt-4 space-y-1 text-sm text-slate-700 flex-1' }, p.points.map(t => el('li', { text: '✓ ' + t }))),
      btn,
    ]));
  }
  if (params.get('checkout') === 'cancel') message(document.getElementById('plan-msg'), 'Checkout was canceled. You can choose a plan any time.', 'info');
}

const session = await currentSession();
if (session) {
  const m = await loadMembership(session.user.id);
  if (isActive(m) && !params.get('checkout')) location.replace(MWDA_BASE + 'account.html');
  else showPlans();
} else {
  steps(0);
  document.getElementById('account-step').classList.remove('hidden');
  showTab(params.get('signin') ? 'signin' : 'signup');
}
