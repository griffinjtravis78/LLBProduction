import { supabase, el, requireDoulaSession, loadMembership, isActive, MWDA_BASE } from '../../js/mwda.js';
import { Scorm12API } from './scorm12.js';

const session = await requireDoulaSession();
if (!session) await new Promise(() => {});   // redirecting to sign-in: stop here
const uid = session.user.id;
const courseId = new URLSearchParams(location.search).get('course') ?? '';
const $ = id => document.getElementById(id);

function gate(title, text, link) {
  $('gate').classList.remove('hidden');
  $('course-title').textContent = 'MWDA Training';
  $('gate').replaceChildren(el('div', { class: 'max-w-lg mx-auto mt-16 bg-white rounded-xl border border-slate-200 p-8 text-center' }, [
    el('h2', { class: 'text-xl font-semibold', text: title }),
    el('p', { class: 'mt-2 text-slate-600', text }),
    link ? el('a', { href: link.href, class: 'inline-block mt-5 px-4 py-2 rounded-md bg-mwda-slate text-white font-medium', text: link.text }) : null,
  ]));
}

const { data: course } = await supabase.from('lms_courses').select('*').eq('id', courseId).maybeSingle();
if (!course || !/^[a-z0-9-]+$/.test(courseId)) {
  gate('Course not found', 'Go back to your course list and choose a course.', { href: 'index.html', text: 'My courses' });
  await new Promise(() => {});   // stop here
}
const membership = await loadMembership(uid);
if (course.members_only && !(isActive(membership) && membership.plan === 'member')) {
  gate('This course is included with MWDA Membership',
    'MWDA members take every MWDA course free with the same login. Listing Only does not include training.',
    { href: MWDA_BASE + (isActive(membership) ? 'account.html' : 'join.html?plan=member'), text: isActive(membership) ? 'Manage my plan' : 'Join as an MWDA member' });
  await new Promise(() => {});   // stop here
}

document.title = `${course.title} — MWDA Training`;
$('course-title').textContent = course.title;
const base = `courses/${courseId}/`;
const index = await (await fetch(base + 'course.json')).json();
const lessons = index.items.filter(i => i.sco && i.href);

const { data: rows } = await supabase.from('lms_sco_progress').select('*').eq('user_id', uid).eq('course_id', courseId);
const progress = Object.fromEntries((rows ?? []).map(r => [r.sco_id, r]));
const { data: prof } = await supabase.from('doula_profiles').select('first_name, last_name').eq('id', uid).maybeSingle();
const learnerName = prof ? `${prof.last_name}, ${prof.first_name}` : session.user.email;

const done = r => r && ['completed', 'passed'].includes(r.lesson_status);
let current = -1;
let api = null;

function renderProgress() {
  const n = lessons.filter(l => done(progress[l.id])).length;
  const pct = Math.round((100 * n) / lessons.length);
  $('progress-bar').style.width = pct + '%';
  $('progress-text').textContent = `${pct}% · ${n} of ${lessons.length} lessons`;
  renderToc();
  renderFinish(n === lessons.length);
}

function renderToc() {
  $('toc').replaceChildren(...lessons.map((l, i) => {
    const r = progress[l.id];
    const icon = done(r) ? '✓' : r?.lesson_status === 'failed' ? '✗' : r ? '◐' : '○';
    const color = done(r) ? 'text-emerald-700' : r?.lesson_status === 'failed' ? 'text-red-700' : 'text-slate-400';
    return el('button', { type: 'button', onclick: () => launch(i),
      class: `w-full text-left flex gap-2 rounded-md px-2 py-1.5 ${i === current ? 'bg-mwda-cream font-medium' : 'hover:bg-slate-50'}`,
      style: `padding-left:${0.5 + Math.max(0, l.depth - 1) * 1}rem` }, [
      el('span', { class: `${color} w-4 shrink-0`, text: icon, 'aria-hidden': 'true' }),
      el('span', { text: l.title }),
      r?.score_raw != null ? el('span', { class: 'ml-auto text-xs text-slate-500', text: `${Math.round(r.score_raw)}%` }) : null,
    ]);
  }));
}

let certTried = false;
async function renderFinish(allDone) {
  const box = $('finish-box');
  const { data: cert } = await supabase.from('lms_certificates').select('verify_code').eq('user_id', uid).eq('course_id', courseId).maybeSingle();
  if (cert) {
    box.replaceChildren(el('a', { href: `certificate.html?code=${cert.verify_code}`, class: 'block text-center px-3 py-2 rounded-md bg-mwda-gold text-white font-medium', text: '★ View my certificate' }));
    return;
  }
  if (!allDone) {
    box.replaceChildren(el('p', { class: 'text-slate-600', text: `Finish every lesson${course.passing_score ? ` with an average quiz score of at least ${course.passing_score}%` : ''} to earn your certificate.` }));
    return;
  }
  const btn = el('button', { type: 'button', class: 'w-full px-3 py-2 rounded-md bg-mwda-gold text-white font-medium', text: 'Get my certificate' });
  const msg = el('p', { class: 'mt-2 text-xs text-red-700' });
  btn.onclick = async () => {
    btn.disabled = true;
    const { data, error } = await supabase.rpc('lms_issue_certificate', { p_course: courseId });
    if (error) { msg.textContent = error.message; btn.disabled = false; return; }
    location.href = `certificate.html?code=${data.verify_code}`;
  };
  box.replaceChildren(btn, msg);
  if (!certTried) { certTried = true; btn.click(); }
}

let saving = Promise.resolve();
function saver(scoId) {
  return state => {
    progress[scoId] = { ...(progress[scoId] ?? {}), ...state, sco_id: scoId };
    $('save-state').textContent = 'Saving…';
    saving = saving.then(async () => {
      const { error } = await supabase.from('lms_sco_progress').upsert({ user_id: uid, course_id: courseId, sco_id: scoId, ...state });
      $('save-state').textContent = error ? 'Not saved — check your connection' : 'Saved';
      renderProgress();
    });
    return saving;
  };
}

function finishCurrent() {
  if (api && api.state === 'active') api.LMSFinish('');   // content closed without finishing: keep its data
}

async function launch(i) {
  if (i < 0 || i >= lessons.length) return;
  // Let the open lesson run its own unload/finish code (it reports completion there), then close it.
  const frame = $('lesson-frame');
  if (api && api.state === 'active') {
    await new Promise(res => { frame.addEventListener('load', res, { once: true }); frame.src = 'about:blank'; setTimeout(res, 1500); });
  }
  finishCurrent();
  current = i;
  const l = lessons[i];
  api = new Scorm12API(progress[l.id], { id: uid, name: learnerName, masteryScore: course.passing_score }, saver(l.id));
  window.API = api;
  frame.src = base + l.href;
  $('lesson-name').textContent = l.title;
  $('prev').disabled = i === 0;
  $('next').disabled = i === lessons.length - 1;
  try { localStorage.setItem(`mwda:last:${courseId}`, l.id); } catch { /* storage may be blocked */ }
  renderToc();
}

$('prev').onclick = () => launch(current - 1);
$('next').onclick = () => launch(current + 1);
$('toggle-toc').onclick = () => $('toc-panel').classList.toggle('max-md:hidden');
window.addEventListener('pagehide', finishCurrent);

$('player').classList.remove('hidden');
renderProgress();
let resumeId = null;
try { resumeId = localStorage.getItem(`mwda:last:${courseId}`); } catch { /* storage may be blocked */ }
const resumeAt = lessons.findIndex(l => l.id === resumeId);
launch(resumeAt >= 0 ? resumeAt : Math.max(0, lessons.findIndex(l => !done(progress[l.id]))));
