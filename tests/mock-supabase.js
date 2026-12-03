// Stand-in for supabase-js used only in local browser tests.
const store = JSON.parse(sessionStorage.getItem('mockdb') || 'null') || { modules_data: [], tenants: [] };
const save = () => sessionStorage.setItem('mockdb', JSON.stringify(store));
window.__mockdb = store;
export function createClient() {
  const session = () => JSON.parse(sessionStorage.getItem('mocksession') || 'null');
  return {
    auth: {
      getSession: async () => ({ data: { session: session() } }),
      signOut: async () => sessionStorage.removeItem('mocksession'),
      signInWithPassword: async ({ email, password }) => {
        if (password === 'wrong-password') return { data: {}, error: { message: 'Invalid login credentials' } };
        const s = { user: { id: 'u1', email } }; sessionStorage.setItem('mocksession', JSON.stringify(s)); return { data: { session: s }, error: null };
      },
      signUp: async ({ email, options }) => {
        // Mirrors the handle_new_user trigger: account row from sign-up metadata, tier 0.
        sessionStorage.setItem('__signup', JSON.stringify({ email, options }));
        store.tenants = [{ id: 'u1', tier: 0, legacy_forever_credits: 0, ...options.data }]; save();
        const s = { user: { id: 'u1', email } }; sessionStorage.setItem('mocksession', JSON.stringify(s));
        return { data: { session: s }, error: null };
      },
    },
    functions: {
      async invoke(fn, { body } = {}) {
        sessionStorage.setItem('__invoked', JSON.stringify({ fn, body }));
        return { data: { url: '/index.html?stripe=' + fn }, error: null };
      },
    },
    from(table) {
      const filters = [];
      const q = {
        select() { return q; },
        eq(col, val) { filters.push([col, val]); return q; },
        async maybeSingle() {
          const row = (store[table] || []).find(r => filters.every(([c, v]) => r[c] === v));
          return { data: row || null, error: null };
        },
        async upsert(row) {
          window.__lastUpsert = row;
          const list = store[table];
          const i = list.findIndex(r => r.tenant_id === row.tenant_id && r.module_number === row.module_number);
          if (i >= 0) list[i] = row; else list.push(row);
          save(); return { error: null };
        },
      };
      return q;
    },
  };
}
