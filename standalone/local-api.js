// Runs the ERP's own server code (worker/index.js) inside the browser, on a SQLite database (sql.js)
// saved in this browser's storage. Every /api call the app makes is answered here, with no internet needed.
import sqlJsCode from 'sql.js/dist/sql-wasm-inline.js?raw';
import worker from '../worker/index.js';

// Same database migrations as the live site, except the ones that insert real client records.
const MIGRATIONS = import.meta.glob('../migrations/*.sql', { query: '?raw', import: 'default', eager: true });
const SKIP = ['0006_new_trends_salon.sql', '0007_new_trends_lead.sql'];

const IDB = 'webapp-studio-erp-html';
const SESSION_KEY = 'ws_html_session';

function idb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(IDB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function idbGet(key) {
  const d = await idb();
  return new Promise((resolve, reject) => {
    const q = d.transaction('kv').objectStore('kv').get(key);
    q.onsuccess = () => resolve(q.result);
    q.onerror = () => reject(q.error);
  });
}
async function idbPut(key, value) {
  const d = await idb();
  return new Promise((resolve, reject) => {
    const t = d.transaction('kv', 'readwrite');
    t.objectStore('kv').put(value, key);
    t.oncomplete = () => resolve();
    t.onerror = () => reject(t.error);
  });
}

// A small stand-in for Cloudflare D1 with the methods the server code uses.
function d1(sqlDb) {
  const clean = (v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v);
  const rows = (sql, args) => {
    const st = sqlDb.prepare(sql);
    try {
      if (args.length) st.bind(args.map(clean));
      const out = [];
      while (st.step()) out.push(st.getAsObject());
      return out;
    } finally { st.free(); }
  };
  const meta = () => ({ changes: sqlDb.getRowsModified(), last_row_id: sqlDb.exec('SELECT last_insert_rowid()')[0].values[0][0] });
  class Stmt {
    constructor(sql, args = []) { this.sql = sql; this.args = args; }
    bind(...args) { return new Stmt(this.sql, args); }
    async all() { return { success: true, results: rows(this.sql, this.args), meta: meta() }; }
    async first(col) { const r = rows(this.sql, this.args)[0]; return r ? (col ? r[col] : r) : null; }
    async run() { const results = rows(this.sql, this.args); return { success: true, results, meta: meta() }; }
  }
  return {
    prepare: (sql) => new Stmt(sql),
    async batch(stmts) {
      sqlDb.exec('BEGIN');
      try {
        const out = [];
        for (const s of stmts) out.push(await s.run());
        sqlDb.exec('COMMIT');
        return out;
      } catch (e) { sqlDb.exec('ROLLBACK'); throw e; }
    },
  };
}

export async function installLocalApi() {
  const initSqlJs = new Function(`${sqlJsCode}\nreturn initSqlJs;`)();
  const SQL = await initSqlJs();
  const saved = await idbGet('db').catch(() => null);
  const sqlDb = saved ? new SQL.Database(new Uint8Array(saved)) : new SQL.Database();
  sqlDb.exec('PRAGMA foreign_keys = ON');
  sqlDb.exec('CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY)');
  const done = new Set((sqlDb.exec('SELECT name FROM _migrations')[0]?.values || []).map((v) => v[0]));
  for (const path of Object.keys(MIGRATIONS).sort()) {
    const name = path.split('/').pop();
    if (done.has(name) || SKIP.includes(name)) continue;
    sqlDb.exec('BEGIN');
    try { sqlDb.exec(MIGRATIONS[path]); sqlDb.exec(`INSERT INTO _migrations VALUES ('${name}')`); sqlDb.exec('COMMIT'); }
    catch (e) { sqlDb.exec('ROLLBACK'); throw e; }
  }

  let saving = Promise.resolve();
  const persist = () => {
    saving = saving.then(() => {
      const bytes = sqlDb.export();
      sqlDb.exec('PRAGMA foreign_keys = ON');
      return idbPut('db', bytes.buffer);
    }).catch((e) => console.error('Could not save data:', e));
    return saving;
  };
  await persist();

  const env = { DB: d1(sqlDb), STANDALONE: '1' };
  const ctx = { waitUntil() {}, passThroughOnException() {} };
  const realFetch = window.fetch.bind(window);

  window.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url;
    if (!url.startsWith('/api/')) return realFetch(input, init);
    const method = (init.method || 'GET').toUpperCase();
    const headers = new Headers(init.headers || {});
    const token = localStorage.getItem(SESSION_KEY);
    if (token) headers.set('x-session', token);
    const res = await worker.fetch(new Request(`https://erp.local${url}`, { method, headers, body: init.body }), env, ctx);
    const issued = res.headers.get('x-session');
    if (issued) localStorage.setItem(SESSION_KEY, issued);
    if (url.startsWith('/api/auth/logout') || res.status === 401) localStorage.removeItem(SESSION_KEY);
    if (method !== 'GET') await persist();
    return res;
  };

  // Plain links to the API (the backup download) also go through the in-browser server.
  document.addEventListener('click', async (e) => {
    const a = e.target.closest?.('a[href^="/api/"]');
    if (!a) return;
    e.preventDefault();
    const res = await window.fetch(a.getAttribute('href'));
    const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') || '')?.[1] || 'download';
    const link = document.createElement('a');
    link.href = URL.createObjectURL(await res.blob());
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  });
}
