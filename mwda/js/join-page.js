import { supabase, el, STATES, PLANS, renderHeader, testBanner, message, currentSession,
  loadMembership, isActive, callBilling, MWDA_BASE, SCREENING_QUESTIONS, loadDoc, latestScreening, screeningValid } from './mwda.js';

renderHeader('join');
document.getElementById('test-banner').append(testBanner());

const params = new URLSearchParams(location.search);
const wantedPlan = params.get('plan');
const nextParam = params.get('next');
// Only follow "next" back into our own MWDA pages.
const safeNext = nextParam && nextParam.startsWith(MWDA_BASE) && !nextParam.includes('//') ? nextParam : null;
const $ = id => document.getElementById(id);
const SECTIONS = ['account-step', 'screen-step', 'not-eligible', 'plan-step'];
const show = id => SECTIONS.forEach(s => $(s).classList.toggle('hidden', s !== id));

const stateSel = $('su-state');
for (const [code, name] of STATES) stateSel.append(el('option', { value: code, text: name }));

function steps(n) {
  const labels = ['Create account', 'Screening questions', 'Choose plan', 'Certification checklist'];
  $('steps').replaceChildren(...labels.map((t, i) => el('li', {
    class: `px-3 py-1 rounded-full ${i < n ? 'bg-emerald-100 text-emerald-800' : i === n ? 'bg-mwda-slate text-white' : 'bg-white text-slate-500 border border-slate-200'}`,
    text: `${i < n ? '✓' : i + 1 + '.'} ${t}`,
  })));
}

function showTab(which) {
  const su = which === 'signup';
  $('signup-form').classList.toggle('hidden', !su);
  $('signin-form').classList.toggle('hidden', su);
  $('tab-signup').className = `flex-1 pb-2 font-medium border-b-2 ${su ? 'border-mwda-slate text-mwda-slate' : 'border-transparent text-slate-400'}`;
  $('tab-signin').className = `flex-1 pb-2 font-medium border-b-2 ${!su ? 'border-mwda-slate text-mwda-slate' : 'border-transparent text-slate-400'}`;
}
$('tab-signup').onclick = () => showTab('signup');
$('tab-signin').onclick = () => showTab('signin');

const friendly = msg => /already registered|already exists/i.test(msg) ? 'That email already has an account. Use the Sign in tab.'
  : /invalid login/i.test(msg) ? 'Email or password is not right. Please try again.'
  : /rate limit/i.test(msg) ? 'Too many attempts. Please wait a minute and try again.' : msg;

$('signup-form').addEventListener('submit', async e => {
  e.preventDefault();
  const out = $('account-msg');
  message(out, 'Creating your account…');
  const { data, error } = await supabase.auth.signUp({
    email: $('su-email').value.trim(),
    password: $('su-password').value,
    options: {
      data: { app: 'mwda', first_name: $('su-first').value.trim(), last_name: $('su-last').value.trim(),
        city: $('su-city').value.trim(), state: stateSel.value },
      emailRedirectTo: new URL(MWDA_BASE + 'join.html' + (wantedPlan ? `?plan=${wantedPlan}` : ''), location.origin).href,
    },
  });
  if (error) return message(out, friendly(error.message), 'error');
  if (!data.session) return message(out, 'Check your email to confirm your account, then come back and sign in.', 'ok');
  await afterSignIn(data.session);
});

$('signin-form').addEventListener('submit', async e => {
  e.preventDefault();
  const out = $('account-msg');
  message(out, 'Signing in…');
  const { data, error } = await supabase.auth.signInWithPassword({ email: $('si-email').value.trim(), password: $('si-password').value });
  if (error) return message(out, friendly(error.message), 'error');
  await afterSignIn(data.session);
});

let session = null;
async function afterSignIn(s) {
  session = s;
  // Make sure an LLB-first user also has a doula profile row to edit.
  await supabase.from('doula_profiles').upsert({ id: s.user.id }, { onConflict: 'id', ignoreDuplicates: true });
  const m = await loadMembership(s.user.id);
  if (safeNext) return location.replace(safeNext);
  if (isActive(m) && !params.get('checkout')) return location.replace(MWDA_BASE + 'onboarding.html');
  await route();
}

async function route(forceScreen = false) {
  const s = await latestScreening(session.user.id);
  if (!forceScreen && screeningValid(s)) return showPlans();
  if (!forceScreen && s && !s.eligible) { steps(1); return show('not-eligible'); }
  showScreening(s);
}

// ---------- Screening questions ----------
async function showScreening(previous) {
  steps(1);
  show('screen-step');
  loadDoc('membership_terms', $('terms-doc'));
  $('questions').replaceChildren(...SCREENING_QUESTIONS.map((q, i) => el('fieldset', { class: 'border border-slate-200 rounded-lg p-3', 'data-q': q.key }, [
    el('legend', { class: 'px-1 text-sm font-medium', text: `${i + 1}. ${q.text}` }),
    el('div', { class: 'flex gap-6 mt-1 text-sm' }, ['yes', 'no'].map(v => el('label', { class: 'flex items-center gap-2' }, [
      el('input', { type: 'radio', name: q.key, value: v, required: true, checked: previous?.answers?.[q.key] === v }), v === 'yes' ? 'Yes' : 'No',
    ]))),
  ])));
}

$('screen-form').addEventListener('submit', async e => {
  e.preventDefault();
  const out = $('screen-msg');
  const answers = {};
  for (const q of SCREENING_QUESTIONS) {
    const picked = document.querySelector(`input[name="${q.key}"]:checked`);
    if (!picked) return message(out, 'Please answer every question.', 'error');
    answers[q.key] = picked.value;
  }
  message(out, 'Saving your answers…');
  const { data, error } = await supabase.rpc('submit_doula_screening', {
    p_answers: answers, p_signed_name: $('screen-sign').value.trim(), p_refund_terms: $('refund-ok').checked });
  if (error) return message(out, error.message, 'error');
  if (!data.eligible) { show('not-eligible'); return; }
  showPlans();
});
$('redo-screen').onclick = () => route(true);

// ---------- Plans ----------
function showPlans() {
  steps(2);
  show('plan-step');
  const cards = $('plan-cards');
  cards.replaceChildren();
  for (const [key, p] of Object.entries(PLANS)) {
    const btn = el('button', { type: 'button', class: 'mt-5 px-4 py-2 rounded-md bg-mwda-slate text-white font-medium hover:bg-mwda-ink', text: `Choose ${p.name}` });
    btn.addEventListener('click', async () => {
      const out = $('plan-msg');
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
      el('div', { class: 'text-sm font-semibold text-mwda-gold uppercase tracking-wide', text: key === 'member' ? 'Includes training · required for certification' : 'Directory listing only' }),
      el('h2', { class: 'mt-1 text-xl font-semibold', text: p.name }),
      el('div', { class: 'mt-1 text-2xl font-semibold text-mwda-slate', text: p.price }),
      el('ul', { class: 'mt-4 space-y-1 text-sm text-slate-700 flex-1' }, p.points.map(t => el('li', { text: '✓ ' + t }))),
      btn,
    ]));
  }
  $('plan-msg').textContent = '';
  if (params.get('checkout') === 'cancel') message($('plan-msg'), 'Checkout was canceled. You can choose a plan any time.', 'info');
}

session = await currentSession();
if (session) {
  const m = await loadMembership(session.user.id);
  if (isActive(m) && !params.get('checkout')) location.replace(MWDA_BASE + 'onboarding.html');
  else await route();
} else {
  steps(0);
  show('account-step');
  showTab(params.get('signin') ? 'signin' : 'signup');
}
