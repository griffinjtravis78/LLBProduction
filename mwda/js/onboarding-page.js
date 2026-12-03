import { supabase, el, STATES, renderHeader, testBanner, message, requireDoulaSession, loadMembership, isActive,
  fmtDate, MWDA_BASE, loadDoc } from './mwda.js';

renderHeader('account');
document.getElementById('test-banner').append(testBanner());
const session = await requireDoulaSession();
if (!session) await new Promise(() => {});   // redirecting to sign-in: stop here
const uid = session.user.id;
const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);

const pill = (ok, waitingText) => el('span', {
  class: `text-xs px-2 py-0.5 rounded-full ${ok === true ? 'bg-emerald-100 text-emerald-800' : ok === 'wait' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}`,
  text: ok === true ? '✓ Done' : ok === 'wait' ? waitingText || 'Waiting' : 'To do' });

let state = {};
async function load() {
  const [{ data: status }, membership, { data: onboarding }, { data: profile }, { data: docs }, { data: signed }] = await Promise.all([
    supabase.rpc('my_certification_status'),
    loadMembership(uid),
    supabase.from('doula_onboarding').select('*').eq('user_id', uid).maybeSingle(),
    supabase.from('doula_profiles').select('*').eq('id', uid).maybeSingle(),
    supabase.from('mwda_documents').select('*').order('sort'),
    supabase.from('doula_agreements').select('doc_key, doc_version, signed_name, signed_at').eq('user_id', uid),
  ]);
  state = { status: status ?? { checklist: {} }, membership, onboarding: onboarding ?? {}, profile: profile ?? {}, docs: docs ?? [], signed: signed ?? [] };
}

const isSigned = d => state.signed.some(s => s.doc_key === d.key && s.doc_version === d.version);

function renderStatus() {
  const s = state.status;
  const labels = { applicant: 'Getting started', submitted: 'Submitted — waiting for MWDA review', in_review: 'In review',
    needs_fix: 'Action needed', certified: 'Certified', suspended: 'Suspended', revoked: 'Revoked', denied: 'Not approved' };
  $('status').replaceChildren(
    el('div', { class: 'flex flex-wrap items-center justify-between gap-3' }, [
      el('div', {}, [
        el('div', { class: 'text-sm text-slate-500', text: 'Status' }),
        el('div', { class: `text-xl font-semibold ${s.certified ? 'text-emerald-700' : ''}`,
          text: s.certified ? `★ MWDA Certified until ${fmtDate(s.certified_until)}` : labels[s.cert_status] ?? s.cert_status }),
      ]),
      el('a', { href: MWDA_BASE + 'account.html', class: 'text-sm text-mwda-slate underline', text: 'My account & directory profile' }),
    ]),
    s.status_note ? el('div', { class: 'mt-3 rounded-lg bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900' }, [
      el('strong', { text: 'Message from MWDA: ' }), s.status_note]) : null,
  );
}

function renderOverview() {
  const c = state.status.checklist ?? {};
  const items = [
    ['sec-membership', 'MWDA Membership', c.membership],
    ['sec-documents', 'Agreements and disclosures', c.agreements],
    ['sec-contact', 'Contact details and hourly rate', c.contact],
    ['sec-identity', "Driver's license verification", c.identity || (state.onboarding.id_status === 'pending' ? 'wait' : false)],
    ['sec-background', 'Background check', c.background || (['consented', 'in_progress', 'consider', 'pre_adverse'].includes(state.onboarding.bg_status) ? 'wait' : false)],
    ['sec-training', 'Required training', c.training],
    ['sec-insurance', 'Insurance', c.insurance || (state.onboarding.ins_status === 'submitted' ? 'wait' : false)],
  ];
  const done = items.filter(i => i[2] === true).length;
  $('overview').replaceChildren(
    el('div', { class: 'flex items-center justify-between' }, [
      el('h2', { class: 'font-semibold', text: `${done} of ${items.length} requirements complete` }),
      el('div', { class: 'w-40 h-2 bg-slate-200 rounded-full overflow-hidden' }, [el('div', { class: 'h-full bg-mwda-gold', style: `width:${Math.round(100 * done / items.length)}%` })]),
    ]),
    el('ul', { class: 'mt-3 grid sm:grid-cols-2 gap-2 text-sm' }, items.map(([id, label, ok]) => el('li', {}, [
      el('a', { href: '#' + id, class: 'flex items-center justify-between gap-2 rounded-md px-3 py-2 border border-slate-200 hover:border-mwda-slate' },
        [el('span', { text: label }), pill(ok, 'In progress')]),
    ]))),
  );
}

function renderMembership() {
  const m = state.membership;
  const member = isActive(m) && m.plan === 'member';
  $('sec-membership').replaceChildren(
    el('div', { class: 'flex items-center justify-between gap-3' }, [el('h2', { class: 'text-xl font-semibold', text: 'MWDA Membership' }), pill(member)]),
    el('p', { class: 'text-sm text-slate-600 mt-1', text: member ? 'Active. Your training is included.'
      : isActive(m) ? 'You have a Listing Only plan. Certification requires MWDA Membership because it includes the required training.'
      : 'Certification requires an active MWDA Membership.' }),
    member ? null : el('a', { href: MWDA_BASE + (isActive(m) ? 'account.html' : 'join.html?plan=member'),
      class: 'inline-block mt-3 px-4 py-2 rounded-md bg-mwda-slate text-white font-medium', text: isActive(m) ? 'Change my plan' : 'Join as a member' }),
  );
}

function renderDocs() {
  const list = $('docs');
  list.replaceChildren();
  for (const d of state.docs) {
    const signed = state.signed.find(s => s.doc_key === d.key && s.doc_version === d.version);
    const body = el('div', { class: 'mt-3 max-h-96 overflow-y-auto border border-slate-200 rounded-md p-4 text-sm text-slate-700 bg-slate-50' });
    const details = el('details', { class: 'border border-slate-200 rounded-lg p-4', open: !signed && !state._openedOne }, [
      el('summary', { class: 'cursor-pointer flex items-center justify-between gap-3' }, [
        el('span', { class: 'font-medium', text: d.title }), pill(!!signed)]),
      body,
    ]);
    if (!signed) state._openedOne = true;
    details.addEventListener('toggle', () => { if (details.open && !body.dataset.loaded) { body.dataset.loaded = 1; loadDoc(d.key, body); } }, { once: false });
    if (details.open) { body.dataset.loaded = 1; loadDoc(d.key, body); }
    if (signed) {
      details.append(el('p', { class: 'mt-3 text-sm text-emerald-800', text: `Signed by ${signed.signed_name} on ${new Date(signed.signed_at).toLocaleString()}.` }));
    } else {
      const name = el('input', { required: true, minlength: '3', maxlength: '160', placeholder: 'Type your full legal name', class: 'flex-1 border border-slate-300 rounded-md px-3 py-2 text-sm', 'aria-label': `Sign ${d.title}` });
      const agree = el('input', { type: 'checkbox', required: true });
      const msg = el('p');
      const form = el('form', { class: 'mt-3 space-y-2' }, [
        el('label', { class: 'flex gap-2 text-sm' }, [agree, d.key === 'background_disclosure'
          ? 'I have read and understand this disclosure.' : 'I have read, understand and agree to this document.']),
        el('div', { class: 'flex gap-2' }, [name, el('button', { class: 'px-4 py-2 rounded-md bg-mwda-slate text-white text-sm font-medium', text: 'Sign' })]),
        msg,
      ]);
      form.addEventListener('submit', async e => {
        e.preventDefault();
        if (!agree.checked) return message(msg, 'Please tick the box first.', 'error');
        const { error } = await supabase.from('doula_agreements').insert({ user_id: uid, doc_key: d.key, doc_version: d.version,
          signed_name: name.value.trim(), user_agent: navigator.userAgent.slice(0, 400) });
        if (error) return message(msg, 'Could not sign: ' + error.message, 'error');
        await refresh();
        // Both background documents signed -> record consent so the screening can start.
        if (['background_disclosure', 'background_authorization'].includes(d.key) && state.onboarding.bg_status !== 'consented'
            && state.docs.filter(x => x.key.startsWith('background_')).every(isSigned)) {
          await supabase.rpc('mwda_background_consent');
          await refresh();
        }
      });
      details.append(form);
    }
    list.append(details);
  }
}

function renderContact() {
  const f = $('contact-form').elements;
  const o = state.onboarding, p = state.profile;
  if (!f.home_state.options.length || f.home_state.options.length === 1) for (const [code, n] of STATES) f.home_state.append(el('option', { value: code, text: n }));
  for (const k of ['legal_first', 'legal_middle', 'legal_last', 'home_street', 'home_city', 'home_zip', 'personal_phone']) f[k].value = o[k] ?? '';
  f.home_state.value = o.home_state ?? '';
  if (!o.legal_first && p.first_name) f.legal_first.value = p.first_name;
  if (!o.legal_last && p.last_name) f.legal_last.value = p.last_name;
  f.public_email.value = p.public_email ?? session.user.email ?? '';
  f.hourly_rate.value = p.hourly_rate ?? '';
}
$('contact-form').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target.elements;
  const out = $('contact-msg');
  message(out, 'Saving…');
  await supabase.from('doula_onboarding').upsert({ user_id: uid }, { onConflict: 'user_id', ignoreDuplicates: true });
  const { error } = await supabase.from('doula_onboarding').update({
    legal_first: f.legal_first.value.trim(), legal_middle: f.legal_middle.value.trim() || null, legal_last: f.legal_last.value.trim(),
    home_street: f.home_street.value.trim(), home_city: f.home_city.value.trim(), home_state: f.home_state.value,
    home_zip: f.home_zip.value.trim(), personal_phone: f.personal_phone.value.trim() }).eq('user_id', uid);
  if (error) return message(out, 'Could not save: ' + error.message, 'error');
  const { error: e2 } = await supabase.from('doula_profiles').update({
    public_email: f.public_email.value.trim(), hourly_rate: Math.round(Number(f.hourly_rate.value)) }).eq('id', uid);
  if (e2) return message(out, 'Could not save: ' + e2.message, 'error');
  await refresh();
  message($('contact-msg'), 'Saved.', 'ok');
});

function renderIdentity() {
  const o = state.onboarding;
  const s = o.id_status ?? 'not_started';
  const text = { not_started: 'Verify your driver’s license (or state ID) with a quick photo of the card and a selfie. This is done securely by Stripe; MWDA never stores your license number or images.',
    pending: 'Verification started. If you finished it, the result usually arrives within a few minutes — refresh this page.',
    verified: `Verified on ${fmtDate(o.id_verified_at)}.`,
    requires_input: 'Stripe could not verify your ID. Please try again with a clear photo of a valid, unexpired license.',
    canceled: 'Verification was canceled. You can start again.' }[s];
  const btn = s === 'verified' ? null : el('button', { type: 'button', class: 'mt-3 px-4 py-2 rounded-md bg-mwda-slate text-white font-medium',
    text: s === 'pending' ? 'Restart verification' : 'Verify my ID' });
  const msg = el('p');
  btn?.addEventListener('click', async () => {
    btn.disabled = true; message(msg, 'Opening secure verification…');
    const { data, error } = await supabase.functions.invoke('mwda-identity', { body: {} });
    if (error) { let m = 'Could not start verification.'; try { m = (await error.context.json()).error ?? m; } catch { /* default */ } message(msg, m, 'error'); btn.disabled = false; return; }
    location.href = data.url;
  });
  $('sec-identity').replaceChildren(
    el('div', { class: 'flex items-center justify-between gap-3' }, [el('h2', { class: 'text-xl font-semibold', text: 'Driver’s license verification' }),
      pill(s === 'verified' ? true : s === 'pending' ? 'wait' : false, 'Processing')]),
    el('p', { class: 'text-sm text-slate-600 mt-1', text }),
    !o.legal_last && s !== 'verified' ? el('p', { class: 'text-sm text-amber-800 mt-1', text: 'Save your legal name in Contact details first.' }) : null,
    btn, msg,
  );
}

function renderBackground() {
  const s = state.onboarding.bg_status ?? 'not_started';
  const text = { not_started: 'Sign the Background Check Disclosure and the Authorization above to begin.',
    consented: 'Thank you — your authorization is on file. MWDA will send you an invitation from our screening company to enter the details they need (they, not MWDA, collect your Social Security number).',
    in_progress: 'Your background check is in progress with our screening company.',
    clear: 'Your background check is complete and meets MWDA standards.',
    cleared_after_review: 'Your background check was reviewed and meets MWDA standards.',
    consider: 'Your background check is being reviewed by MWDA. We will contact you if we need anything.',
    pre_adverse: 'MWDA has sent you a notice about your background report. Please check your email and respond within the time given.',
    denied: 'Your background check did not meet MWDA standards. See the notice sent to you for your rights and how to appeal.' }[s];
  $('sec-background').replaceChildren(
    el('div', { class: 'flex items-center justify-between gap-3' }, [el('h2', { class: 'text-xl font-semibold', text: 'Background check and monitoring' }),
      pill(['clear', 'cleared_after_review'].includes(s) ? true : s === 'not_started' ? false : 'wait', 'In progress')]),
    el('p', { class: 'text-sm text-slate-600 mt-1', text }),
    state.onboarding.monitoring_enrolled ? el('p', { class: 'text-sm text-slate-600 mt-1', text: 'Ongoing monitoring is active while you are certified.' }) : null,
  );
}

function renderTraining() {
  const rows = state.status.checklist?.training_detail ?? [];
  $('sec-training').replaceChildren(
    el('div', { class: 'flex items-center justify-between gap-3' }, [el('h2', { class: 'text-xl font-semibold', text: 'Required training' }), pill(state.status.checklist?.training === true)]),
    el('p', { class: 'text-sm text-slate-600 mt-1', text: 'Each course earns a badge on your profile as soon as you pass it.' }),
    el('ul', { class: 'mt-3 space-y-2' }, rows.map(r => el('li', { class: 'flex items-center justify-between gap-3 border border-slate-200 rounded-md px-3 py-2 text-sm' }, [
      el('span', { text: r.title }),
      r.done ? pill(true) : r.available ? el('a', { href: `${MWDA_BASE}learn/player.html?course=${r.course}`, class: 'text-mwda-slate underline', text: 'Open course' })
             : el('span', { class: 'text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600', text: 'Coming soon' }),
    ]))),
  );
}

function renderInsurance() {
  const o = state.onboarding;
  const f = $('ins-form').elements;
  for (const k of ['ins_policy_type', 'ins_carrier', 'ins_policy_number', 'ins_per_occurrence', 'ins_aggregate', 'ins_effective', 'ins_expires']) f[k].value = o[k] ?? '';
  const s = o.ins_status ?? 'missing';
  $('ins-status').replaceChildren(pill(s === 'verified' && o.ins_expires >= new Date().toISOString().slice(0, 10) ? true : s === 'submitted' ? 'wait' : false, 'Waiting for MWDA'),
    ' ', { missing: 'Not submitted yet.', submitted: 'Submitted — MWDA will verify your certificate.', verified: `Verified. Expires ${fmtDate(o.ins_expires)}.`,
      rejected: 'MWDA could not verify this insurance. Please check the message above and update it.' }[s]);
  $('coi-current').textContent = o.ins_coi_path ? 'Certificate on file. Upload a new one to replace it.' : 'No certificate uploaded yet.';
}
$('ins-form').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target.elements;
  const out = $('ins-msg');
  let path = state.onboarding.ins_coi_path ?? null;
  const file = $('coi').files?.[0];
  if (!file && !path) return message(out, 'Please upload your certificate of insurance.', 'error');
  if (f.ins_expires.value && f.ins_expires.value < new Date().toISOString().slice(0, 10)) return message(out, 'That policy has already expired.', 'error');
  message(out, 'Saving…');
  if (file) {
    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type)) return message(out, 'Please upload a PDF, JPG or PNG.', 'error');
    if (file.size > 10 * 1024 * 1024) return message(out, 'That file is over 10 MB.', 'error');
    path = `${uid}/insurance-${Date.now()}.${{ 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' }[file.type]}`;
    const { error } = await supabase.storage.from('doula-private').upload(path, file, { contentType: file.type });
    if (error) return message(out, 'Upload failed: ' + error.message, 'error');
  }
  await supabase.from('doula_onboarding').upsert({ user_id: uid }, { onConflict: 'user_id', ignoreDuplicates: true });
  const { error } = await supabase.from('doula_onboarding').update({
    ins_policy_type: f.ins_policy_type.value, ins_carrier: f.ins_carrier.value.trim(), ins_policy_number: f.ins_policy_number.value.trim(),
    ins_per_occurrence: Number(f.ins_per_occurrence.value), ins_aggregate: Number(f.ins_aggregate.value),
    ins_effective: f.ins_effective.value, ins_expires: f.ins_expires.value, ins_coi_path: path }).eq('user_id', uid);
  if (error) return message(out, 'Could not save: ' + error.message, 'error');
  await refresh();
  message($('ins-msg'), 'Saved. MWDA will verify your certificate.', 'ok');
});

function renderSubmit() {
  const s = state.status;
  const c = s.checklist ?? {};
  const canSubmit = ['applicant', 'needs_fix'].includes(s.cert_status);
  const ready = c.membership && c.agreements && c.contact;
  const btn = el('button', { type: 'button', class: 'mt-3 px-5 py-2 rounded-md bg-mwda-gold text-white font-medium disabled:opacity-50', text: 'Submit for MWDA review', disabled: !(canSubmit && ready) });
  const msg = el('p');
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    const { error } = await supabase.rpc('mwda_submit_for_review');
    if (error) { message(msg, error.message, 'error'); btn.disabled = false; return; }
    await refresh();
    message($('sec-submit').querySelector('p:last-child') ?? msg, 'Submitted. MWDA reviewers will look at your application and contact you.', 'ok');
  });
  $('sec-submit').replaceChildren(
    el('h2', { class: 'text-xl font-semibold', text: 'Submit for review' }),
    el('p', { class: 'text-sm text-slate-600 mt-1', text: canSubmit
      ? 'Submit once your membership, agreements and contact details are done. You can keep working on the other items; MWDA reviews everything together and certifies you when all requirements are met.'
      : s.certified ? 'You are certified. Remember to report any arrest, charge, conviction, insurance change or complaint to MWDA within 72 hours.'
      : 'Your application is with MWDA. You can keep completing open items while we review.' }),
    canSubmit ? btn : null, msg,
  );
}

async function refresh() {
  await load();
  renderStatus(); renderOverview(); renderMembership(); renderDocs(); renderContact(); renderIdentity();
  renderBackground(); renderTraining(); renderInsurance(); renderSubmit();
}
await refresh();
if (params.get('identity') === 'returned') {
  $('sec-identity').scrollIntoView();
}
