import { supabase, el, renderHeader, message, requireDoulaSession, fmtDate, stateName, MWDA_BASE } from '../js/mwda.js';

renderHeader('admin');
const session = await requireDoulaSession();
if (!session) await new Promise(() => {});
const $ = id => document.getElementById(id);

const { data: isStaff } = await supabase.rpc('am_i_mwda_staff');
if (!isStaff) {
  message($('gate'), 'This page is for MWDA reviewers. Ask an MWDA admin to add your email as a reviewer.', 'error');
  await new Promise(() => {});
}

// ---------- Tabs ----------
const VIEWS = { doulas: 'Doulas', requests: 'Family requests', staff: 'Reviewers' };
function showView(key) {
  for (const k of Object.keys(VIEWS)) $('view-' + k).classList.toggle('hidden', k !== key);
  $('tabs').replaceChildren(...Object.entries(VIEWS).map(([k, t]) => el('button', { type: 'button', text: t,
    class: `px-3 py-2 rounded-md text-sm font-medium ${k === key ? 'bg-mwda-slate text-white' : 'bg-white border border-slate-200'}`,
    onclick: () => { history.replaceState(null, '', '#' + k); showView(k); } })));
  ({ doulas: loadQueue, requests: loadRequests, staff: loadStaff })[key]();
}

const STATUS = { applicant: 'Getting started', submitted: 'Submitted', in_review: 'In review', needs_fix: 'Needs fix', certified: 'Certified',
  suspended: 'Suspended', revoked: 'Revoked', denied: 'Denied' };
const chip = (text, tone = 'slate') => el('span', { class: `inline-block text-xs px-2 py-0.5 rounded-full bg-${tone}-100 text-${tone}-800`, text });
const tick = ok => ok === true ? chip('✓', 'emerald') : chip('–', 'slate');
const label = (k, v) => el('div', { class: 'grid grid-cols-3 gap-2 py-1 border-b border-slate-100' }, [
  el('div', { class: 'text-slate-500', text: k }), el('div', { class: 'col-span-2' }, [v ?? '—'])]);

// ---------- Doula queue ----------
let rows = [];
let selected = null;
async function loadQueue() {
  const { data, error } = await supabase.rpc('mwda_admin_list');
  if (error) return message($('gate'), error.message, 'error');
  rows = data ?? [];
  renderQueue();
}
function renderQueue() {
  const f = $('filter').value, q = $('search').value.trim().toLowerCase();
  const list = rows.filter(r => {
    if (q && !`${r.name} ${r.email}`.toLowerCase().includes(q)) return false;
    if (f === 'action') return r.monitoring_alert_open || ['submitted', 'in_review'].includes(r.cert_status) || r.ins_status === 'submitted'
      || ['consented', 'consider', 'pre_adverse'].includes(r.bg_status);
    if (f === 'certified') return r.certified;
    if (f === 'alerts') return r.monitoring_alert_open;
    if (f === 'insurance') return r.ins_status === 'submitted';
    if (f === 'background') return ['consented', 'in_progress', 'consider', 'pre_adverse'].includes(r.bg_status);
    return true;
  });
  $('queue').replaceChildren(...(list.length ? list.map(r => el('li', {}, [el('button', { type: 'button',
    class: `w-full text-left px-2 py-2 hover:bg-slate-50 ${selected === r.user_id ? 'bg-mwda-cream' : ''}`, onclick: () => openDoula(r.user_id) }, [
    el('div', { class: 'flex justify-between gap-2' }, [el('strong', { text: r.name || r.email }),
      r.monitoring_alert_open ? chip('⚠ Alert', 'red') : chip(r.certified ? 'Certified' : STATUS[r.cert_status] ?? r.cert_status, r.certified ? 'emerald' : 'slate')]),
    el('div', { class: 'text-xs text-slate-500', text: `${[r.city, r.state].filter(Boolean).join(', ')} · ${r.plan ?? 'no plan'} · ID ${r.id_status} · BG ${r.bg_status} · Ins ${r.ins_status}` }),
  ])])) : [el('li', { class: 'text-sm text-slate-500 p-2', text: 'Nothing here.' })]));
}
$('filter').onchange = renderQueue;
$('search').oninput = renderQueue;

async function openDoula(uid) {
  selected = uid;
  renderQueue();
  const host = $('detail');
  host.textContent = 'Loading…';
  const [{ data: d, error }, { data: screenings }] = await Promise.all([
    supabase.rpc('mwda_admin_detail', { p_user: uid }), supabase.rpc('mwda_admin_screenings', { p_user: uid })]);
  if (error) return message(host, error.message, 'error');
  const o = d.onboarding ?? {}, p = d.profile ?? {}, c = d.checklist ?? {};
  const out = el('p');
  const act = async (fn, args, ok) => {
    message(out, 'Saving…');
    const { error: e } = await supabase.rpc(fn, args);
    if (e) return message(out, e.message, 'error');
    await loadQueue(); await openDoula(uid);
    message($('detail').querySelector('[data-out]'), ok, 'ok');
  };
  out.dataset.out = 1;
  const note = (ph) => el('textarea', { rows: 2, maxlength: 4000, placeholder: ph, class: 'w-full border border-slate-300 rounded-md px-2 py-1' });

  // COI link (private bucket: short-lived signed URL)
  let coi = null;
  if (o.ins_coi_path) {
    const { data: signed } = await supabase.storage.from('doula-private').createSignedUrl(o.ins_coi_path, 300);
    if (signed?.signedUrl) coi = el('a', { href: signed.signedUrl, target: '_blank', rel: 'noopener', class: 'text-mwda-slate underline', text: 'Open certificate (link valid 5 min)' });
  }

  // Background entry
  const bgStatus = el('select', { class: 'border border-slate-300 rounded-md px-2 py-1' },
    ['in_progress', 'clear', 'consider', 'pre_adverse', 'cleared_after_review', 'denied'].map(v => el('option', { value: v, text: v.replaceAll('_', ' '), selected: o.bg_status === v })));
  const bgVendor = el('input', { placeholder: 'Screening company', value: o.bg_vendor ?? '', class: 'border border-slate-300 rounded-md px-2 py-1' });
  const bgRef = el('input', { placeholder: 'Report / candidate ID', value: o.bg_report_ref ?? '', class: 'border border-slate-300 rounded-md px-2 py-1' });
  const bgNote = note('Reviewer note (what you saw, individualized assessment, dates notices were sent)');

  const insNote = note('Note to the doula (required if rejecting)');
  const monNote = note('Alert details (what the screening company reported)');
  const decNote = note('Message to the doula / reason (required for needs fix, suspend, revoke, deny)');
  const decide = v => () => {
    if (['suspend', 'revoke', 'deny'].includes(v) && !confirm(`Really ${v} this doula? Make sure the pre-adverse / adverse action notices were sent if this is based on a background report.`)) return;
    act('mwda_admin_decide', { p_user: uid, p_decision: v, p_note: decNote.value.trim() || null }, 'Decision saved.');
  };
  const btn = (text, onclick, tone = 'bg-mwda-slate') => el('button', { type: 'button', text, onclick, class: `px-3 py-1.5 rounded-md text-white text-sm ${tone}` });

  host.replaceChildren(
    el('div', { class: 'flex flex-wrap justify-between gap-3' }, [
      el('div', {}, [
        el('h2', { class: 'text-2xl font-semibold', text: `${o.legal_first ?? p.first_name ?? ''} ${o.legal_middle ?? ''} ${o.legal_last ?? p.last_name ?? ''}`.replace(/\s+/g, ' ').trim() }),
        el('div', { class: 'text-slate-600', text: d.email }),
      ]),
      el('div', { class: 'text-right' }, [
        d.certified ? chip(`Certified through ${fmtDate(o.certified_until)}`, 'emerald') : chip(STATUS[o.cert_status] ?? 'Getting started'),
        p.published ? el('div', {}, [el('a', { href: `${MWDA_BASE}doula.html?id=${uid}`, target: '_blank', class: 'text-xs text-mwda-slate underline', text: 'Public profile ↗' })]) : null,
      ]),
    ]),
    o.monitoring_alert_open ? el('div', { class: 'mt-3 rounded-md bg-red-50 border border-red-200 text-red-900 p-3', text: '⚠ Open monitoring alert — review the screening company report and decide whether to start the adverse-action process.' }) : null,

    el('h3', { class: 'mt-5 font-semibold', text: 'Checklist' }),
    el('div', { class: 'mt-1 grid grid-cols-2 sm:grid-cols-4 gap-2' }, ['membership', 'agreements', 'contact', 'identity', 'background', 'training', 'insurance'].map(k =>
      el('div', { class: 'border border-slate-200 rounded-md px-2 py-1 flex justify-between' }, [k, tick(c[k])]))),

    el('h3', { class: 'mt-5 font-semibold', text: 'Private record' }),
    label('Home address', [o.home_street, o.home_city, o.home_state && stateName(o.home_state), o.home_zip].filter(Boolean).join(', ') || null),
    label('Personal phone', o.personal_phone),
    label('Directory', `${[p.city, p.state].filter(Boolean).join(', ')} · ${p.public_email ?? 'no public email'} · ${p.hourly_rate != null ? '$' + p.hourly_rate + '/hr' : 'no rate'} · ${p.published ? 'published' : 'hidden'}`),
    label('Plan', d.membership ? `${d.membership.plan} · ${d.membership.status} · renews ${fmtDate(d.membership.current_period_end)}` : 'None'),
    label('Identity (Stripe)', `${o.id_status ?? 'not started'}${o.id_verified_at ? ' · ' + fmtDate(o.id_verified_at) : ''}${o.id_name_match === false ? ' · ⚠ last name did not match' : o.id_name_match ? ' · name matches' : ''}`),
    label('Training', el('ul', {}, (c.training_detail ?? []).map(t => el('li', { text: `${t.done ? '✓' : '○'} ${t.title}${t.available ? '' : ' (not yet available)'}` })))),
    label('Certificates', d.certificates?.length ? d.certificates.map(x => `${x.course} (${x.score ?? '—'}%)`).join('; ') : null),

    el('h3', { class: 'mt-5 font-semibold', text: 'Screening answers (before payment)' }),
    screenings?.length ? el('div', {}, screenings.map(s => el('details', { class: 'border border-slate-200 rounded-md p-2 mt-1' }, [
      el('summary', { class: 'cursor-pointer', text: `${new Date(s.created_at).toLocaleString()} · ${s.eligible ? 'eligible' : 'NOT eligible'}${s.flags?.length ? ' · flags: ' + s.flags.join(', ') : ''} · signed "${s.signed_name}"` }),
      el('ul', { class: 'mt-1 text-xs grid sm:grid-cols-2 gap-x-4' }, Object.entries(s.answers ?? {}).map(([k, v]) => el('li', { text: `${k}: ${v}` }))),
    ]))) : el('p', { class: 'text-slate-500', text: 'No screening on file.' }),

    el('h3', { class: 'mt-5 font-semibold', text: 'Background check' }),
    el('p', { class: 'text-slate-600', text: `Current: ${o.bg_status ?? 'not started'}${o.bg_consented_at ? ' · consent ' + fmtDate(o.bg_consented_at) : ''}${o.bg_vendor ? ' · ' + o.bg_vendor : ''}${o.bg_report_ref ? ' #' + o.bg_report_ref : ''}` }),
    el('p', { class: 'text-xs text-slate-500' }, ['Before denying on a report, send the ',
      el('a', { href: `${MWDA_BASE}legal/templates/pre_adverse_notice.html`, target: '_blank', class: 'underline', text: 'pre-adverse notice' }),
      ' with a copy of the report and the FCRA Summary of Rights, wait at least 5 business days, then send the ',
      el('a', { href: `${MWDA_BASE}legal/templates/adverse_action_notice.html`, target: '_blank', class: 'underline', text: 'adverse action notice' }), '.']),
    el('div', { class: 'mt-2 flex flex-wrap gap-2' }, [bgStatus, bgVendor, bgRef]),
    el('div', { class: 'mt-2' }, [bgNote]),
    btn('Save background result', () => act('mwda_admin_set_background', { p_user: uid, p_status: bgStatus.value, p_vendor: bgVendor.value.trim(), p_report_ref: bgRef.value.trim(), p_note: bgNote.value.trim() }, 'Background saved.')),

    el('h3', { class: 'mt-5 font-semibold', text: 'Monitoring' }),
    el('p', { class: 'text-slate-600', text: `${o.monitoring_enrolled ? 'Enrolled' : 'Not enrolled'}${o.monitoring_alert_open ? ' · alert open' : ''}` }),
    el('div', { class: 'mt-2' }, [monNote]),
    el('div', { class: 'mt-2 flex flex-wrap gap-2' }, [
      btn('Record new alert', () => act('mwda_admin_monitoring', { p_user: uid, p_enrolled: true, p_alert_open: true, p_note: monNote.value.trim() }, 'Alert recorded.'), 'bg-red-700'),
      btn('Close alert (reviewed, no action)', () => act('mwda_admin_monitoring', { p_user: uid, p_enrolled: !!o.monitoring_enrolled, p_alert_open: false, p_note: monNote.value.trim() }, 'Alert closed.')),
      btn(o.monitoring_enrolled ? 'Mark unenrolled' : 'Mark enrolled', () => act('mwda_admin_monitoring', { p_user: uid, p_enrolled: !o.monitoring_enrolled, p_alert_open: !!o.monitoring_alert_open, p_note: monNote.value.trim() }, 'Saved.'), 'bg-slate-600'),
    ]),

    el('h3', { class: 'mt-5 font-semibold', text: 'Insurance' }),
    label('Status', o.ins_status ?? 'missing'),
    label('Policy', o.ins_carrier ? `${o.ins_policy_type} · ${o.ins_carrier} · #${o.ins_policy_number}` : null),
    label('Limits', o.ins_per_occurrence ? `$${Number(o.ins_per_occurrence).toLocaleString()} per occurrence / $${Number(o.ins_aggregate).toLocaleString()} aggregate` : null),
    label('Dates', o.ins_effective ? `${fmtDate(o.ins_effective)} – ${fmtDate(o.ins_expires)}` : null),
    label('Certificate', coi),
    el('div', { class: 'mt-2' }, [insNote]),
    el('div', { class: 'mt-2 flex gap-2' }, [
      btn('Verify insurance', () => act('mwda_admin_set_insurance', { p_user: uid, p_status: 'verified', p_note: insNote.value.trim() || null }, 'Insurance verified.'), 'bg-emerald-700'),
      btn('Reject', () => act('mwda_admin_set_insurance', { p_user: uid, p_status: 'rejected', p_note: insNote.value.trim() || null }, 'Insurance rejected.'), 'bg-slate-600'),
    ]),

    el('h3', { class: 'mt-5 font-semibold', text: 'Decision' }),
    el('div', { class: 'mt-2' }, [decNote]),
    el('div', { class: 'mt-2 flex flex-wrap gap-2' }, [
      btn('Certify for 1 year', decide('certify'), 'bg-mwda-gold'),
      btn('Mark in review', decide('in_review')),
      btn('Send back to fix', decide('needs_fix'), 'bg-amber-600'),
      btn('Reinstate', decide('reinstate'), 'bg-emerald-700'),
      btn('Suspend', decide('suspend'), 'bg-red-700'),
      btn('Revoke', decide('revoke'), 'bg-red-800'),
      btn('Deny', decide('deny'), 'bg-red-900'),
    ]),
    out,

    el('h3', { class: 'mt-5 font-semibold', text: 'Signed documents' }),
    el('ul', { class: 'text-xs' }, (d.agreements ?? []).map(a => el('li', { text: `${a.doc_key} v${a.doc_version} — "${a.signed_name}" ${new Date(a.signed_at).toLocaleString()}` }))),
    el('h3', { class: 'mt-5 font-semibold', text: 'History' }),
    el('ul', { class: 'text-xs space-y-1' }, (d.log ?? []).map(l => el('li', { text: `${new Date(l.created_at).toLocaleString()} · ${l.actor_email ?? ''} · ${l.action}${l.detail ? ' — ' + l.detail : ''}` }))),
  );
}

// ---------- Family requests ----------
const TF = { now: 'Right away', weeks: 'Weeks', months: 'Months', planning_ahead: 'Planning ahead', after_a_death: 'After a death' };
async function loadRequests() {
  const host = $('view-requests');
  const [{ data, error }] = await Promise.all([supabase.rpc('mwda_admin_care_requests'), rows.length ? null : loadQueue()]);
  if (error) return message(host, error.message, 'error');
  const doulaOpts = () => [el('option', { value: '', text: '— not assigned —' }),
    ...rows.filter(r => r.plan).map(r => el('option', { value: r.user_id, text: `${r.name} (${r.city ?? ''} ${r.state ?? ''})` }))];
  host.replaceChildren(
    el('h2', { class: 'text-xl font-semibold', text: `Family requests (${data.length})` }),
    el('p', { class: 'text-sm text-slate-600', text: 'Contact new requests within two business days. A doula only sees a request if the family allowed sharing and it is addressed or assigned to them.' }),
    el('ul', { class: 'mt-4 space-y-3' }, data.map(r => {
      const status = el('select', { class: 'border border-slate-300 rounded-md px-2 py-1 text-sm' }, ['new', 'contacted', 'matched', 'closed'].map(v => el('option', { value: v, text: v, selected: r.status === v })));
      const assigned = el('select', { class: 'border border-slate-300 rounded-md px-2 py-1 text-sm max-w-xs' }, doulaOpts());
      assigned.value = r.assigned_doula_id ?? '';
      const notes = el('textarea', { rows: 2, maxlength: 4000, class: 'w-full border border-slate-300 rounded-md px-2 py-1 text-sm', placeholder: 'Staff notes (private)' });
      notes.value = r.staff_notes ?? '';
      const out = el('span', { class: 'text-sm' });
      const requested = rows.find(x => x.user_id === r.requested_doula_id);
      return el('li', { class: `border rounded-lg p-4 text-sm ${r.status === 'new' ? 'border-mwda-gold' : 'border-slate-200'}` }, [
        el('div', { class: 'flex flex-wrap justify-between gap-2' }, [
          el('strong', { text: `${r.first_name} ${r.last_name} · ${r.city}, ${r.state} ${r.zip}` }),
          el('span', { class: 'text-slate-500', text: `${new Date(r.created_at).toLocaleString()} · ${TF[r.timeframe] ?? r.timeframe}` }),
        ]),
        el('div', { class: 'mt-1' }, [el('a', { href: `tel:${r.phone.replace(/[^0-9+]/g, '')}`, class: 'text-mwda-slate underline', text: r.phone }), ' · ',
          el('a', { href: `mailto:${r.email}`, class: 'text-mwda-slate underline', text: r.email }), ` · prefers ${r.preferred_contact}${r.best_time ? ', ' + r.best_time : ''}`]),
        el('div', { class: 'mt-1', text: `${r.request_for === 'loved_one' ? `For ${r.person_name || 'a loved one'}${r.person_relationship ? ' (' + r.person_relationship + ')' : ''}${r.person_city ? ' in ' + r.person_city + (r.person_state ? ', ' + r.person_state : '') : ''}` : 'For themselves'}`
          + `${r.care_setting ? ' · setting: ' + r.care_setting.replaceAll('_', ' ') : ''}${r.on_hospice ? ' · hospice: ' + r.on_hospice : ''}` }),
        el('div', { class: 'mt-1', text: 'Needs: ' + r.needs.join('; ') }),
        el('div', { class: 'mt-1 text-slate-600', text: [`LLB account: ${r.llb_account}${r.llb_interest ? ' (wants info)' : ''}`, r.languages && `Languages: ${r.languages}`,
          r.budget && `Budget: ${r.budget.replaceAll('_', ' ')}`, r.virtual_ok && 'Virtual OK', r.how_heard && `Heard via: ${r.how_heard}`].filter(Boolean).join(' · ') }),
        r.cultural_spiritual ? el('div', { class: 'mt-1', text: 'Traditions: ' + r.cultural_spiritual }) : null,
        r.doula_preferences ? el('div', { class: 'mt-1', text: 'Doula preferences: ' + r.doula_preferences }) : null,
        r.notes ? el('div', { class: 'mt-1 whitespace-pre-line', text: 'Notes: ' + r.notes }) : null,
        el('div', { class: 'mt-1 text-xs text-slate-500', text: `Requested doula: ${requested ? requested.name : r.requested_doula_id ? 'unlisted' : 'none'} · share with doula: ${r.consent_share_with_doula ? 'yes' : 'NO'} · disclosure v${r.disclosure_version}` }),
        el('div', { class: 'mt-2 flex flex-wrap gap-2 items-center' }, [status, assigned,
          el('button', { type: 'button', text: 'Save', class: 'px-3 py-1 rounded-md bg-mwda-slate text-white', onclick: async () => {
            if (assigned.value && !r.consent_share_with_doula && !confirm('This family did NOT agree to share their request with a doula. The doula will not see it; contact the family first. Assign anyway for tracking?')) return;
            const { error: e } = await supabase.rpc('mwda_admin_update_care_request', { p_id: r.id, p_status: status.value, p_assigned: assigned.value || null, p_notes: notes.value.trim() || null });
            message(out, e ? e.message : 'Saved.', e ? 'error' : 'ok');
          } }), out]),
        el('div', { class: 'mt-2' }, [notes]),
      ]);
    })),
  );
}

// ---------- Reviewers ----------
async function loadStaff() {
  const host = $('view-staff');
  const { data, error } = await supabase.rpc('mwda_admin_staff_list');
  if (error) return message(host, error.message, 'error');
  const email = el('input', { type: 'email', required: true, placeholder: 'Their MWDA sign-in email', class: 'flex-1 border border-slate-300 rounded-md px-2 py-1' });
  const role = el('select', { class: 'border border-slate-300 rounded-md px-2 py-1' }, [el('option', { value: 'reviewer', text: 'Reviewer' }), el('option', { value: 'admin', text: 'Admin' })]);
  const out = el('p');
  const set = async (em, r) => {
    const { error: e } = await supabase.rpc('mwda_admin_set_staff', { p_email: em, p_role: r });
    if (e) return message(out, e.message, 'error');
    await loadStaff();
  };
  const form = el('form', { class: 'mt-4 flex flex-wrap gap-2' }, [email, role, el('button', { class: 'px-3 py-1 rounded-md bg-mwda-slate text-white', text: 'Add or update' })]);
  form.addEventListener('submit', e => { e.preventDefault(); set(email.value.trim(), role.value); });
  host.replaceChildren(
    el('h2', { class: 'text-xl font-semibold', text: 'Reviewers' }),
    el('p', { class: 'text-sm text-slate-600', text: 'Reviewers can see private doula records and make certification decisions. Admins can also add and remove reviewers. The person signs in with this email at MWDA, then opens this page.' }),
    el('ul', { class: 'mt-3 divide-y divide-slate-100' }, data.map(s => el('li', { class: 'py-2 flex justify-between gap-2 text-sm' }, [
      el('span', { text: `${s.email} · ${s.role}` }),
      s.email === session.user.email ? el('span', { class: 'text-slate-400', text: 'you' })
        : el('button', { type: 'button', class: 'text-red-700 underline', text: 'Remove', onclick: () => confirm(`Remove ${s.email}?`) && set(s.email, null) }),
    ]))),
    form, out,
  );
}

showView(VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'doulas');
