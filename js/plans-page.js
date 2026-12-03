// Plans & Billing page: current plan, plan picker (Stripe Checkout),
// Manage Billing (Stripe portal), and Legacy Forever event purchases.
import { supabase } from './supabase-config.js';
import { requireSession, el, showMessage } from './core.js';
import { PLANS, money } from './plans.js';

// Show the test-card banner while billing runs on Stripe test mode.
export const STRIPE_TEST_MODE = true;

const message = document.getElementById('message');
let interval = 'month';
let tenant = null;

const hasPlan = t => ['active', 'trialing', 'past_due'].includes(t?.subscription_status ?? '');
const dateText = iso => iso ? new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : '';

async function call(fn, body, button) {
  const label = button?.textContent;
  if (button) { button.disabled = true; button.textContent = 'Opening Stripe…'; }
  const { data, error } = await supabase.functions.invoke(fn, { body });
  if (button) { button.disabled = false; button.textContent = label; }
  if (error || !data?.url) {
    let text = 'Could not reach billing. Please try again.';
    try { text = (await error?.context?.json())?.error ?? data?.error ?? text; } catch { /* keep default */ }
    showMessage(message, text, 'error');
    return;
  }
  window.location.assign(data.url);
}

function renderCurrent() {
  const box = document.getElementById('current');
  const plan = PLANS.find(p => p.tier === tenant.tier);
  const lines = [];
  if (hasPlan(tenant) && plan) {
    lines.push(el('p', { class: 'text-lg font-semibold text-gray-800', text: `Your plan: Tier ${plan.tier} — ${plan.name}` }));
    lines.push(el('p', { class: 'text-sm text-gray-600', text:
      `${tenant.billing_interval === 'year' ? 'Annual' : 'Monthly'} billing · ` +
      (tenant.cancel_at_period_end ? `Ends ${dateText(tenant.current_period_end)}` : `Renews ${dateText(tenant.current_period_end)}`) +
      (tenant.subscription_status === 'past_due' ? ' · Payment past due — update your card in Manage Billing' : '') }));
  } else {
    lines.push(el('p', { class: 'text-lg font-semibold text-gray-800', text: 'You don’t have a plan yet' }));
    lines.push(el('p', { class: 'text-sm text-gray-600', text: 'Choose a plan below to unlock your Legacy Modules.' }));
  }
  lines.push(el('p', { class: 'text-sm text-gray-600', text: `Legacy Forever events available: ${tenant.legacy_forever_credits ?? 0}` }));
  const manage = tenant.stripe_customer_id
    ? el('button', { type: 'button', class: 'mt-3 text-sm bg-blue-900 hover:bg-blue-800 text-white font-medium px-4 py-2 rounded-lg', text: 'Manage Billing',
        onclick: e => call('billing-portal', {}, e.currentTarget) })
    : null;
  box.replaceChildren(...lines, manage || '');
}

function renderPlans() {
  for (const [id, value] of [['pick-month', 'month'], ['pick-year', 'year']]) {
    document.getElementById(id).className = 'px-4 py-2 ' + (interval === value ? 'bg-blue-900 text-white' : 'bg-white text-gray-700');
  }
  const current = hasPlan(tenant) ? tenant.tier : 0;
  document.getElementById('plans').replaceChildren(...PLANS.map(p => {
    const price = interval === 'year' ? `${money(p.annual)} / yr` : `${money(p.monthly)} / mo`;
    let action;
    if (p.tier === current) {
      action = el('span', { class: 'block text-center text-sm font-semibold text-green-700 py-2', text: '✓ Current plan' });
    } else if (current) {
      action = el('button', { type: 'button', class: 'w-full text-sm border border-blue-900 text-blue-900 hover:bg-blue-50 font-medium py-2 rounded-lg',
        text: p.tier > current ? 'Upgrade' : 'Switch', onclick: e => call('billing-portal', {}, e.currentTarget) });
    } else {
      action = el('button', { type: 'button', 'data-tier': p.tier, class: 'w-full text-sm bg-blue-900 hover:bg-blue-800 text-white font-medium py-2 rounded-lg',
        text: `Choose Tier ${p.tier}`, onclick: e => call('billing-checkout', { kind: 'plan', tier: p.tier, interval }, e.currentTarget) });
    }
    return el('div', { class: `bg-white rounded-lg border p-5 flex flex-col gap-3 ${p.tier === current ? 'border-green-600 ring-1 ring-green-600' : 'border-gray-200'}` }, [
      el('div', {}, [
        el('p', { class: 'text-xs uppercase tracking-wide text-gray-500', text: `Tier ${p.tier}` }),
        el('p', { class: 'text-lg font-semibold text-gray-800', text: p.name }),
        el('p', { class: 'text-2xl font-bold text-blue-900', text: price }),
        el('p', { class: 'text-xs text-gray-500', text: `${money(p.setup)} one-time setup · Storage: ${p.storage}` }),
      ]),
      el('ul', { class: 'text-sm text-gray-700 space-y-1 flex-grow list-disc pl-4' }, p.features.map(f => el('li', { text: f }))),
      action,
    ]);
  }));
}

function renderLegacyForever() {
  const box = document.getElementById('legacy-forever');
  const plan = PLANS.find(p => p.tier === tenant.tier);
  const heading = el('h2', { class: 'text-xl font-semibold text-gray-800 mb-1', text: 'Legacy Forever events' });
  const about = el('p', { class: 'text-sm text-gray-600 mb-3', text: 'Each event delivers one milestone message 1–15 years after your passing. Write the messages in Module 7.0.' });
  if (!hasPlan(tenant) || !plan?.legacyForever) {
    box.replaceChildren(heading, about, el('p', { class: 'text-sm text-gray-500', text: '🔒 Available on Tier 2 and above.' }));
    return;
  }
  const qty = el('select', { class: 'px-3 py-2 border border-gray-300 rounded-lg bg-white', 'aria-label': 'Number of events' },
    Array.from({ length: 15 }, (_, i) => el('option', { value: String(i + 1), text: String(i + 1) })));
  const buy = el('button', { type: 'button', class: 'text-sm bg-blue-900 hover:bg-blue-800 text-white font-medium px-4 py-2 rounded-lg',
    text: 'Buy events', onclick: e => call('billing-checkout', { kind: 'legacy_forever', quantity: Number(qty.value) }, e.currentTarget) });
  box.replaceChildren(heading, about,
    el('div', { class: 'flex flex-wrap items-center gap-3' }, [
      el('span', { class: 'text-sm text-gray-700', text: `${money(plan.legacyForever)} per event on your plan ·` }), qty, buy,
    ]));
}

async function loadTenant(userId) {
  const { data } = await supabase.from('tenants')
    .select('tier, stripe_customer_id, subscription_status, billing_interval, current_period_end, cancel_at_period_end, legacy_forever_credits')
    .eq('id', userId).maybeSingle();
  return data;
}

async function main() {
  if (STRIPE_TEST_MODE) document.getElementById('test-banner').classList.remove('hidden');
  const session = await requireSession();
  if (!session) return;
  tenant = await loadTenant(session.user.id);
  if (!tenant) { showMessage(message, 'Account not found. Please sign out and back in.', 'error'); return; }
  interval = tenant.billing_interval === 'year' ? 'year' : 'month';
  const params = new URLSearchParams(location.search);
  const onboarding = params.get('welcome') === '1' || !hasPlan(tenant);
  if (onboarding) document.getElementById('steps').hidden = false;

  document.getElementById('pick-month').onclick = () => { interval = 'month'; renderPlans(); };
  document.getElementById('pick-year').onclick = () => { interval = 'year'; renderPlans(); };

  const result = params.get('checkout');
  if (result === 'cancel') showMessage(message, 'Checkout canceled. Nothing was charged.', 'info');
  if (result === 'success') {
    showMessage(message, 'Payment received. Updating your plan…', 'ok');
    // Stripe tells our server a moment after checkout; wait for it (up to ~20s).
    const before = JSON.stringify(tenant);
    for (let i = 0; i < 10; i++) {
      await new Promise(r => setTimeout(r, 2000));
      const fresh = await loadTenant(session.user.id);
      if (fresh && JSON.stringify(fresh) !== before) { tenant = fresh; break; }
    }
    if (hasPlan(tenant)) {
      // Step 3: hand off straight to the first module.
      document.getElementById('steps').hidden = false;
      document.getElementById('step-plan').className = 'text-green-700 font-semibold';
      document.getElementById('step-plan').textContent = '✓ Choose plan';
      document.getElementById('step-start').className = 'font-semibold text-blue-900';
      message.className = '';
      message.replaceChildren(el('div', { class: 'p-4 rounded-lg bg-green-50 border border-green-200 text-green-900 flex flex-wrap justify-between items-center gap-3' }, [
        el('span', { text: `You’re on Tier ${tenant.tier}. Your modules are unlocked. Taking you to Module 1.0…` }),
        el('a', { id: 'start-module-1', href: 'module.html?m=1.0&welcome=1', class: 'bg-blue-900 text-white font-medium px-4 py-2 rounded-lg', text: 'Start Module 1.0 →' }),
      ]));
      setTimeout(() => location.assign('module.html?m=1.0&welcome=1'), 4000);
    } else {
      showMessage(message, 'Payment received. If your plan doesn’t show yet, refresh in a minute.', 'ok');
    }
  }

  renderCurrent(); renderPlans(); renderLegacyForever();
}

main();
