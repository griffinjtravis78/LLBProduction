import { supabase, el, STATES, SERVICES, PLANS, renderHeader, testBanner, message, requireDoulaSession,
  loadMembership, isActive, callBilling, fmtDate, MWDA_BASE } from './mwda.js';

renderHeader('account');
document.getElementById('test-banner').append(testBanner());
const session = await requireDoulaSession();
if (!session) await new Promise(() => {});   // redirecting to sign-in: stop here
const uid = session.user.id;
const params = new URLSearchParams(location.search);

// ---------- Membership ----------
async function renderMembership(m) {
  const box = document.getElementById('membership');
  const active = isActive(m);
  if (!active) {
    const waiting = params.get('checkout') === 'success';
    box.replaceChildren(
      el('h2', { class: 'text-xl font-semibold', text: waiting ? 'Confirming your payment…' : 'Choose a plan to be listed' }),
      el('p', { class: 'mt-1 text-sm text-slate-600', text: waiting
        ? 'This usually takes a few seconds. The page updates on its own.'
        : 'You can build and save your profile now. It appears in the directory once you have an active plan and turn on "Show my profile".' }),
      waiting ? null : el('a', { href: MWDA_BASE + 'join.html', class: 'inline-block mt-4 px-4 py-2 rounded-md bg-mwda-slate text-white font-medium hover:bg-mwda-ink', text: 'Choose a plan' }),
    );
    return;
  }
  const p = PLANS[m.plan];
  const manage = el('button', { type: 'button', class: 'px-4 py-2 rounded-md border border-mwda-slate text-mwda-slate font-medium hover:bg-mwda-cream', text: 'Manage billing' });
  const out = el('p');
  manage.addEventListener('click', async () => {
    manage.disabled = true; message(out, 'Opening billing…');
    try { location.href = (await callBilling({ action: 'portal' })).url; }
    catch (err) { message(out, err.message, 'error'); manage.disabled = false; }
  });
  box.replaceChildren(
    el('div', { class: 'flex flex-wrap items-start justify-between gap-4' }, [
      el('div', {}, [
        el('h2', { class: 'text-xl font-semibold', text: `Your plan: ${p.name}` }),
        el('p', { class: 'text-sm text-slate-600', text: m.cancel_at_period_end
          ? `Ends ${fmtDate(m.current_period_end)} (canceled; your profile stays listed until then)`
          : `Renews ${fmtDate(m.current_period_end)} · ${p.price}` }),
        el('ul', { class: 'mt-2 text-sm text-slate-700' }, p.points.map(t => el('li', { text: '✓ ' + t }))),
      ]),
      manage,
    ]),
    out,
  );
}

let membership = await loadMembership(uid);
if (params.get('checkout') === 'success' && !isActive(membership)) {
  // The Stripe webhook turns the plan on; poll for up to 30 seconds.
  for (let i = 0; i < 15 && !isActive(membership); i++) {
    await renderMembership(membership);
    await new Promise(r => setTimeout(r, 2000));
    membership = await loadMembership(uid);
  }
  if (!isActive(membership)) message(document.getElementById('membership'), 'Payment received, but it is taking longer than usual to confirm. Refresh this page in a minute.', 'info');
}
await renderMembership(membership);
if (isActive(membership) && params.get('checkout') === 'success') {
  document.getElementById('welcome').replaceChildren(el('div', { class: 'rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-emerald-900' }, [
    el('strong', { text: 'Welcome to the MWDA! ' }),
    'Step 3 of 3: finish your profile below and turn on "Show my profile" to appear in the directory.',
    membership.plan === 'member' ? ' Your free training is ready under Training.' : '',
  ]));
}

// ---------- Training ----------
async function renderTraining() {
  const box = document.getElementById('training');
  const member = isActive(membership) && membership.plan === 'member';
  const { data: certs } = await supabase.from('lms_certificates').select('course_title, verify_code, issued_at, expires_at').eq('user_id', uid);
  box.replaceChildren(
    el('div', { class: 'flex flex-wrap items-start justify-between gap-4' }, [
      el('div', {}, [
        el('h2', { class: 'text-xl font-semibold', text: 'MWDA training' }),
        el('p', { class: 'text-sm text-slate-600', text: member
          ? 'Included with your membership. Same login, no extra charge.'
          : 'MWDA training is included with MWDA Membership ($199.99/year). Listing Only does not include training.' }),
      ]),
      el('a', { href: MWDA_BASE + 'learn/index.html', class: `px-4 py-2 rounded-md font-medium ${member ? 'bg-mwda-slate text-white hover:bg-mwda-ink' : 'border border-slate-300 text-slate-600'}`,
        text: member ? 'Go to my courses' : 'See the courses' }),
    ]),
    certs?.length ? el('div', { class: 'mt-4' }, [
      el('h3', { class: 'font-medium', text: 'My certificates' }),
      el('ul', { class: 'mt-1 text-sm' }, certs.map(c => el('li', {}, [
        `${c.course_title} — issued ${fmtDate(c.issued_at)}, valid until ${fmtDate(c.expires_at)} · `,
        el('a', { class: 'text-mwda-slate underline', href: `${MWDA_BASE}learn/certificate.html?code=${c.verify_code}`, text: 'view' }),
      ]))),
    ]) : null,
  );
}
renderTraining();

// ---------- Profile ----------
const form = document.getElementById('profile-form');
const stateSel = form.elements.state;
for (const [code, name] of STATES) stateSel.append(el('option', { value: code, text: name }));
const servicesBox = document.getElementById('services');
for (const s of SERVICES) servicesBox.append(el('label', { class: 'flex items-center gap-2 text-sm' }, [el('input', { type: 'checkbox', name: 'services', value: s }), s]));

let { data: profile } = await supabase.from('doula_profiles').select('*').eq('id', uid).maybeSingle();
if (!profile) {
  const { data: t } = await supabase.from('tenants').select('first_name, last_name, city').eq('id', uid).maybeSingle();
  profile = { id: uid, first_name: t?.first_name ?? '', last_name: t?.last_name ?? '', city: t?.city ?? '', accepting_clients: true, languages: ['English'], services: [] };
}

function setPhoto(url) {
  const box = document.getElementById('photo-preview');
  box.replaceChildren(url ? el('img', { src: url, alt: 'Profile photo', class: 'h-full w-full object-cover' }) : 'No photo');
}

function fill(p) {
  for (const k of ['first_name', 'last_name', 'credentials', 'city', 'zip', 'service_radius_miles', 'years_experience',
    'bio', 'outside_certifications', 'public_email', 'public_phone', 'website', 'hourly_rate']) form.elements[k].value = p[k] ?? '';
  stateSel.value = p.state ?? '';
  form.elements.languages.value = (p.languages ?? []).join(', ');
  for (const box of form.querySelectorAll('input[name=services]')) box.checked = (p.services ?? []).includes(box.value);
  form.elements.offers_virtual.checked = !!p.offers_virtual;
  form.elements.accepting_clients.checked = p.accepting_clients !== false;
  form.elements.published.checked = !!p.published;
  setPhoto(p.photo_url);
  const link = document.getElementById('preview-link');
  link.href = `${MWDA_BASE}doula.html?id=${uid}`;
  link.classList.toggle('hidden', !(p.published && isActive(membership)));
  if (p.updated_at) document.getElementById('saved-at').textContent = `Last saved ${new Date(p.updated_at).toLocaleString()}`;
}
fill(profile);

let photoUrl = profile.photo_url ?? null;
document.getElementById('photo').addEventListener('change', async e => {
  const file = e.target.files?.[0];
  const out = document.getElementById('profile-msg');
  if (!file) return;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return message(out, 'Please choose a JPG, PNG or WebP image.', 'error');
  if (file.size > 2 * 1024 * 1024) return message(out, 'That photo is over 2 MB. Please choose a smaller one.', 'error');
  message(out, 'Uploading photo…');
  const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type];
  const path = `${uid}/profile-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from('doula-photos').upload(path, file, { contentType: file.type, upsert: true });
  if (error) return message(out, 'Photo upload failed: ' + error.message, 'error');
  photoUrl = supabase.storage.from('doula-photos').getPublicUrl(path).data.publicUrl;
  setPhoto(photoUrl);
  message(out, 'Photo uploaded. Click Save profile to keep it.', 'ok');
});

const intOrNull = v => (v === '' || v == null ? null : Math.round(Number(v)));
form.addEventListener('submit', async e => {
  e.preventDefault();
  const out = document.getElementById('profile-msg');
  const f = form.elements;
  const website = f.website.value.trim();
  if (website && !/^(https?:\/\/)?[\w.-]+\.[a-z]{2,}(\/\S*)?$/i.test(website)) return message(out, 'Website should look like https://example.com', 'error');
  const row = {
    id: uid,
    first_name: f.first_name.value.trim(), last_name: f.last_name.value.trim(), credentials: f.credentials.value.trim() || null,
    city: f.city.value.trim(), state: stateSel.value || null, zip: f.zip.value.trim() || null,
    service_radius_miles: intOrNull(f.service_radius_miles.value), years_experience: intOrNull(f.years_experience.value),
    languages: f.languages.value.split(',').map(s => s.trim()).filter(Boolean).slice(0, 10),
    services: [...form.querySelectorAll('input[name=services]:checked')].map(b => b.value),
    bio: f.bio.value.trim(), outside_certifications: f.outside_certifications.value.trim() || null,
    public_email: f.public_email.value.trim() || null, public_phone: f.public_phone.value.trim() || null, website: website || null,
    offers_virtual: f.offers_virtual.checked, accepting_clients: f.accepting_clients.checked, published: f.published.checked,
    photo_url: photoUrl,
    hourly_rate: f.hourly_rate.value === '' ? null : Math.max(0, Math.min(1000, Math.round(Number(f.hourly_rate.value)))),
  };
  message(out, 'Saving…');
  const { data, error } = await supabase.from('doula_profiles').upsert(row).select().single();
  if (error) return message(out, 'Could not save: ' + error.message, 'error');
  profile = data;
  fill(profile);
  message(out, row.published && !isActive(membership)
    ? 'Saved. Your profile will appear in the directory once your plan is active.'
    : row.published ? 'Saved. Your profile is live in the directory.' : 'Saved. Your profile is hidden until you turn on "Show my profile".', 'ok');
});

// ---------- Certification summary ----------
async function renderCertification() {
  const { data: s } = await supabase.rpc('my_certification_status');
  const c = s?.checklist ?? {};
  const keys = ['membership', 'agreements', 'contact', 'identity', 'background', 'training', 'insurance'];
  const done = keys.filter(k => c[k] === true).length;
  document.getElementById('certification').replaceChildren(
    el('div', { class: 'flex flex-wrap items-center justify-between gap-3' }, [
      el('div', {}, [
        el('h2', { class: 'text-xl font-semibold', text: 'MWDA certification' }),
        el('p', { class: 'text-sm text-slate-600', text: s?.certified ? `★ Certified through ${fmtDate(s.certified_until)}`
          : `${done} of ${keys.length} requirements complete${s?.status_note ? ' · MWDA left you a message' : ''}` }),
      ]),
      el('a', { href: MWDA_BASE + 'onboarding.html', class: 'px-4 py-2 rounded-md bg-mwda-gold text-white font-medium', text: s?.certified ? 'View checklist' : 'Open my checklist' }),
    ]),
  );
}

// ---------- Family requests shared with me ----------
const LABEL = { now: 'Right away', weeks: 'Next few weeks', months: 'Next few months', planning_ahead: 'Planning ahead', after_a_death: 'After a death',
  myself: 'For themselves', loved_one: 'For a loved one', phone: 'Phone', text: 'Text', email: 'Email' };
async function renderCareRequests() {
  const { data } = await supabase.rpc('my_care_requests');
  if (!data?.length) return;
  const host = document.getElementById('care-requests');
  host.classList.remove('hidden');
  host.replaceChildren(
    el('h2', { class: 'text-xl font-semibold', text: 'Family requests shared with you' }),
    el('p', { class: 'text-sm text-slate-600', text: 'These families agreed to let MWDA share their request with you. Please contact them within two business days, and keep their information private.' }),
    el('ul', { class: 'mt-4 space-y-3' }, data.map(r => el('li', { class: 'border border-slate-200 rounded-lg p-4 text-sm' }, [
      el('div', { class: 'flex flex-wrap justify-between gap-2' }, [
        el('strong', { text: `${r.first_name} ${r.last_name} · ${[r.city, r.state].filter(Boolean).join(', ')}` }),
        el('span', { class: 'text-slate-500', text: `${new Date(r.created_at).toLocaleDateString()} · ${r.status}` }),
      ]),
      el('div', { class: 'mt-1', text: `${LABEL[r.request_for] ?? ''}${r.person_relationship ? ' (' + r.person_relationship + ')' : ''} · ${LABEL[r.timeframe] ?? r.timeframe}${r.on_hospice === 'yes' ? ' · on hospice' : ''}` }),
      el('div', { class: 'mt-1 text-slate-700', text: 'Needs: ' + (r.needs ?? []).join('; ') }),
      r.notes ? el('div', { class: 'mt-1 text-slate-700 whitespace-pre-line', text: r.notes }) : null,
      el('div', { class: 'mt-2' }, [`Prefers ${LABEL[r.preferred_contact] ?? r.preferred_contact}${r.best_time ? ', ' + r.best_time : ''}: `,
        el('a', { class: 'text-mwda-slate underline', href: `tel:${(r.phone ?? '').replace(/[^0-9+]/g, '')}`, text: r.phone }), ' · ',
        el('a', { class: 'text-mwda-slate underline', href: `mailto:${r.email}`, text: r.email })]),
    ]))),
  );
}
renderCertification();
renderCareRequests();
