// Stand-in for supabase-js used only in local MWDA browser tests (no live data touched).
// State lives in sessionStorage so it survives page navigation.
const load = () => JSON.parse(sessionStorage.getItem('mockdb') || 'null') || {};
const store = Object.assign({ doula_profiles: [], doula_memberships: [], lms_courses: [], lms_sco_progress: [], lms_certificates: [], tenants: [], directory: [] }, load());
const save = () => sessionStorage.setItem('mockdb', JSON.stringify(store));
window.__mockdb = store;
const keys = { doula_profiles: ['id'], doula_memberships: ['user_id'], lms_sco_progress: ['user_id', 'course_id', 'sco_id'], lms_certificates: ['user_id', 'course_id'] };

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
      upload: async () => ({ error: null }),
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
      return { data: null, error: { message: 'unknown rpc' } };
    },
    from(table) {
      const filters = [];
      const rows = () => (store[table] || []).filter(r => filters.every(([c, v]) => r[c] === v));
      let pending = null;
      const q = {
        select() { return q; },
        order() { return q; },
        eq(col, val) { filters.push([col, val]); return q; },
        async maybeSingle() { return { data: pending ?? rows()[0] ?? null, error: null }; },
        async single() { return { data: pending ?? rows()[0] ?? null, error: null }; },
        then(res, rej) { return Promise.resolve({ data: pending ? [pending] : rows(), error: null }).then(res, rej); },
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
