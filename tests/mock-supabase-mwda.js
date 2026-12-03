// Stand-in for supabase-js used only in local MWDA browser tests (no live data touched).
// State lives in sessionStorage so it survives page navigation.
const load = () => JSON.parse(sessionStorage.getItem('mockdb') || 'null') || {};
const store = Object.assign({ doula_profiles: [], doula_memberships: [], lms_courses: [], lms_sco_progress: [], lms_certificates: [], tenants: [], directory: [], doula_screenings: [], doula_onboarding: [], doula_agreements: [], mwda_documents: [], care_requests: [], admin: null }, load());
const save = () => sessionStorage.setItem('mockdb', JSON.stringify(store));
window.__mockdb = store;
const keys = { doula_profiles: ['id'], doula_memberships: ['user_id'], lms_sco_progress: ['user_id', 'course_id', 'sco_id'], lms_certificates: ['user_id', 'course_id'], doula_onboarding: ['user_id'] };

export function createClient() {
  const session = () => JSON.parse(sessionStorage.getItem('mocksession') || 'null');
  const setSession = s => sessionStorage.setItem('mocksession', JSON.stringify(s));
  return {
    auth: {
      getSession: async () => ({ data: { session: session() } }),
      signOut: async () => sessionStorage.removeItem('mocksession'),
      signInWithPassword: async ({ email }) => { const s = { user: { id: 'u1', email } }; setSession(s); return { data: { session: s }, error: null }; },
      signUp: async ({ email, options }) => {
        const s = { user: { id: 'u1', email } }; setSession(s);
        window.__signup = options?.data; sessionStorage.setItem('__signup', JSON.stringify(options?.data));
        if (options?.data?.app === 'mwda') { store.doula_profiles.push({ id: 'u1', first_name: options.data.first_name, last_name: options.data.last_name, city: options.data.city, state: options.data.state, services: [], languages: ['English'] }); save(); }
        return { data: { session: s }, error: null };
      },
    },
    functions: {
      async invoke(fn, { body } = {}) {
        sessionStorage.setItem('__invoked', JSON.stringify({ fn, body }));
        return { data: { url: location.pathname.replace(/[^/]*$/, '') + '#stripe-' + fn }, error: null };
      },
    },
    storage: { from: () => ({
      upload: async (path) => { window.__uploaded = path; return { error: null }; },
      createSignedUrl: async p => ({ data: { signedUrl: 'https://example.invalid/signed/' + p }, error: null }),
      getPublicUrl: p => ({ data: { publicUrl: 'https://fcinvuixymytouzgvzzi.supabase.co/storage/v1/object/public/doula-photos/' + p } }),
    }) },
    async rpc(name, args) {
      window.__rpc = [name, args];
      if (name === 'search_doulas') return { data: store.directory.filter(d => !args.p_state || d.state === args.p_state), error: null };
      if (name === 'get_doula') return { data: store.directory.filter(d => d.id === args.p_id), error: null };
      if (name === 'verify_certificate') {
        const c = store.lms_certificates.find(x => x.verify_code === String(args.p_code).toUpperCase());
        return { data: c ? [{ learner_name: c.learner_name, course_title: c.course_title, issued_at: c.issued_at, expires_at: c.expires_at, valid: true }] : [], error: null };
      }
      if (name === 'lms_issue_certificate') {
        const course = store.lms_courses.find(c => c.id === args.p_course);
        const done = store.lms_sco_progress.filter(p => p.course_id === args.p_course && ['completed', 'passed'].includes(p.lesson_status)).length;
        if (done < course.sco_count) return { data: null, error: { message: `Not finished yet: ${done} of ${course.sco_count} lessons complete.` } };
        const cert = { user_id: 'u1', course_id: course.id, verify_code: 'TESTCODE01', learner_name: 'Test Doula', course_title: course.title, issued_at: new Date().toISOString(), expires_at: new Date(Date.now() + 63072000000).toISOString() };
        store.lms_certificates.push(cert); save();
        return { data: cert, error: null };
      }
      const me = 'u1';
      const ok = v => ({ data: v, error: null });
      const ob = () => store.doula_onboarding.find(o => o.user_id === me) || (store.doula_onboarding.push({ user_id: me }), store.doula_onboarding.at(-1));
      if (name === 'submit_doula_screening') {
        const a = args.p_answers;
        const must = { age_18: 'yes', has_gov_id: 'yes', agrees_background: 'yes', agrees_monitoring: 'yes', agrees_nonmedical: 'yes',
          conviction_7yr: 'no', pending_charge: 'no', registry_listing: 'no', abuse_finding: 'no', truthful: 'yes' };
        if (!args.p_refund_terms) return { data: null, error: { message: 'Please accept the refund terms.' } };
        const flags = Object.entries(must).filter(([k, v]) => a[k] !== v).map(([k]) => k);
        const row = { user_id: me, answers: a, eligible: !flags.length, flags, signed_name: args.p_signed_name, created_at: new Date().toISOString() };
        store.doula_screenings.push(row); save();
        return ok({ eligible: row.eligible, flags });
      }
      if (name === 'my_certification_status') return ok(store.cert_status || { checklist: { training_detail: [] }, cert_status: 'applicant', certified: false });
      if (name === 'mwda_background_consent') { const o = ob(); o.bg_status = 'consented'; save(); return ok(null); }
      if (name === 'mwda_submit_for_review') { store.cert_status = { ...(store.cert_status || {}), cert_status: 'submitted' }; save(); return ok({}); }
      if (name === 'submit_care_request') { store.care_requests.push(args.p); save(); return ok('r1'); }
      if (name === 'my_care_requests') return ok(store.care_requests.filter(r => r.consent_share_with_doula && (r.requested_doula_id === me || r.assigned_doula_id === me)));
      if (name === 'am_i_mwda_staff') return ok(!!store.admin);
      if (!store.admin && name.startsWith('mwda_admin')) return { data: null, error: { message: 'MWDA reviewers only.' } };
      if (name === 'mwda_admin_list') return ok(store.admin.list);
      if (name === 'mwda_admin_detail') return ok(store.admin.detail);
      if (name === 'mwda_admin_screenings') return ok(store.doula_screenings);
      if (name === 'mwda_admin_care_requests') return ok(store.care_requests.map((r, i) => ({ id: 'r' + i, status: 'new', created_at: new Date().toISOString(), ...r })));
      if (name === 'mwda_admin_staff_list') return ok(store.admin.staff || []);
      if (name.startsWith('mwda_admin_')) {
        (store.admin.calls ||= []).push([name, args]); save();
        if (name === 'mwda_admin_decide' && args.p_decision === 'certify' && !store.admin.ready) return { data: null, error: { message: 'Not every requirement is complete yet' } };
        return ok(null);
      }
      return { data: null, error: { message: 'unknown rpc' } };
    },
    from(table) {
      const filters = [];
      const rows = () => {
        const r = (store[table] || []).filter(x => filters.every(([c, v]) => x[c] === v));
        if (q._order) { const [c, asc] = q._order; r.sort((a, b) => (a[c] > b[c] ? 1 : a[c] < b[c] ? -1 : 0) * (asc ? 1 : -1)); }
        return r;
      };
      let pending = null;
      const q = {
        select() { return q; },
        order(col, o = {}) { q._order = [col, o.ascending !== false]; return q; },
        limit() { return q; },
        insert(row) {
          window.__lastInsert = { table, row };
          (store[table] || (store[table] = [])).push({ ...row, signed_at: new Date().toISOString(), created_at: new Date().toISOString() });
          save();
          return Promise.resolve({ data: null, error: null });
        },
        update(patch) { q._patch = patch; return q; },
        eq(col, val) { filters.push([col, val]); return q; },
        async maybeSingle() { return { data: pending ?? rows()[0] ?? null, error: null }; },
        async single() { return { data: pending ?? rows()[0] ?? null, error: null }; },
        then(res, rej) {
          if (q._patch) { for (const r of rows()) Object.assign(r, q._patch); window.__lastUpdate = { table, patch: q._patch }; q._patch = null; save(); return Promise.resolve({ data: null, error: null }).then(res, rej); }
          return Promise.resolve({ data: pending ? [pending] : rows(), error: null }).then(res, rej); },
        upsert(row, opts = {}) {
          window.__lastUpsert = { table, row };
          const list = store[table] || (store[table] = []);
          const k = keys[table] || ['id'];
          const i = list.findIndex(r => k.every(c => r[c] === row[c]));
          if (i >= 0 && opts.ignoreDuplicates) pending = list[i];
          else if (i >= 0) { list[i] = { ...list[i], ...row, updated_at: new Date().toISOString() }; pending = list[i]; }
          else { list.push({ ...row, updated_at: new Date().toISOString() }); pending = list[list.length - 1]; }
          save();
          return q;
        },
      };
      return q;
    },
  };
}
