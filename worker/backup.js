// Daily backup of all ERP data to the admin's Google Drive, plus download and restore.
// Google access uses the drive.file scope: the app can only see the backup files it created itself.
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { all, first, run, getSettings } from './db.js';
import { randomToken } from './auth.js';

// Parents before children, so a restore can insert in this order and delete in reverse.
export const BACKUP_TABLES = ['users', 'settings', 'categories', 'custom_fields', 'services', 'clients', 'leads', 'lead_activities',
  'projects', 'project_updates', 'commitments', 'tasks', 'documents', 'expenses', 'payments', 'subscriptions', 'subscription_invoices', 'outbox'];
const FORMAT = 'webapp-studio-erp-backup';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FOLDER_NAME = 'Webapp Studio ERP Backups';
const STATE_COOKIE = 'ws_gstate';

const istStamp = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 16).replace('T', '-').replace(':', '');
const nowSql = () => new Date().toISOString().replace('T', ' ').slice(0, 19);

// ---------------------------------------------------------------- export
export async function exportData(db) {
  const tables = {};
  for (const t of BACKUP_TABLES) {
    // Email PDFs in the outbox are only kept for retries, so they are left out.
    tables[t] = await all(db, t === 'outbox' ? 'SELECT id, channel, ref_type, ref_id, number, to_addr, subject, message, filename, status, error, attempts, sent_at, user_id, is_demo, created_at FROM outbox' : `SELECT * FROM ${t}`);
  }
  return { format: FORMAT, version: 1, created_at: new Date().toISOString(), tables };
}

async function gzip(text) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function backupFile(db) {
  const data = await exportData(db);
  return { name: `webapp-studio-erp-${istStamp()}.json.gz`, bytes: await gzip(JSON.stringify(data)) };
}

// ---------------------------------------------------------------- restore
const lit = (v) => {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NULL';
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (typeof v === 'object') v = JSON.stringify(v);
  return `'${String(v).replace(/'/g, "''")}'`;
};

export async function restoreData(db, data) {
  if (!data || data.format !== FORMAT || !data.tables || typeof data.tables !== 'object') throw new Error('This is not a Webapp Studio ERP backup file.');
  const stmts = [db.prepare('PRAGMA defer_foreign_keys = on')];
  for (const t of [...BACKUP_TABLES].reverse()) stmts.push(db.prepare(`DELETE FROM ${t}`));
  let rowsIn = 0;
  for (const t of BACKUP_TABLES) {
    const rows = Array.isArray(data.tables[t]) ? data.tables[t] : [];
    if (!rows.length) continue;
    // Only columns the table has today, so an older backup still restores after an update.
    const cols = (await all(db, `PRAGMA table_info(${t})`)).map((c) => c.name);
    const use = cols.filter((c) => rows.some((r) => r && Object.prototype.hasOwnProperty.call(r, c)));
    if (!use.length) continue;
    let chunk = [];
    let size = 0;
    const flush = () => {
      if (!chunk.length) return;
      stmts.push(db.prepare(`INSERT INTO ${t} (${use.join(', ')}) VALUES ${chunk.join(', ')}`));
      chunk = []; size = 0;
    };
    for (const r of rows) {
      const tuple = `(${use.map((c) => lit(r[c])).join(', ')})`;
      if (size + tuple.length > 80_000) flush();
      chunk.push(tuple); size += tuple.length; rowsIn++;
    }
    flush();
  }
  if (!(data.tables.users || []).some((u) => u.role === 'admin' && u.active)) throw new Error('The backup has no active admin login, so it was not restored.');
  await db.batch(stmts); // one transaction: all or nothing
  await run(db, 'DELETE FROM sessions');
  return rowsIn;
}

// ---------------------------------------------------------------- Google Drive
async function googleToken(env, refreshToken) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, refresh_token: refreshToken, grant_type: 'refresh_token' }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (j.error === 'invalid_grant') throw new Error('Google Drive access was removed or expired. Connect Google Drive again in Settings → Backup.');
    throw new Error(`Google sign-in failed (${j.error || res.status}).`);
  }
  return j.access_token;
}

async function drive(token, path, init = {}) {
  const res = await fetch(`https://www.googleapis.com${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers || {}) } });
  if (res.status === 204) return null;
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Google Drive error: ${j.error?.message || res.status}`);
  return j;
}

async function ensureFolder(token, state) {
  if (state.folder_id) {
    try {
      const f = await drive(token, `/drive/v3/files/${encodeURIComponent(state.folder_id)}?fields=id,trashed`);
      if (f && !f.trashed) return state.folder_id;
    } catch { /* folder deleted: make a new one */ }
  }
  const f = await drive(token, '/drive/v3/files?fields=id', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }),
  });
  return f.id;
}

async function uploadToDrive(token, folderId, file) {
  const boundary = `ws${randomToken(8)}`;
  const meta = JSON.stringify({ name: file.name, parents: [folderId], mimeType: 'application/gzip' });
  const enc = new TextEncoder();
  const body = new Blob([
    enc.encode(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: application/gzip\r\n\r\n`),
    file.bytes,
    enc.encode(`\r\n--${boundary}--`),
  ]);
  return drive(token, '/upload/drive/v3/files?uploadType=multipart&fields=id,name,size', {
    method: 'POST', headers: { 'content-type': `multipart/related; boundary=${boundary}` }, body,
  });
}

async function pruneOld(token, folderId, keep) {
  const q = encodeURIComponent(`'${folderId}' in parents and trashed = false and name contains 'webapp-studio-erp-'`);
  const list = await drive(token, `/drive/v3/files?q=${q}&orderBy=createdTime desc&pageSize=200&fields=files(id,name)`);
  const old = (list.files || []).slice(Math.max(1, keep));
  for (const f of old) await drive(token, `/drive/v3/files/${encodeURIComponent(f.id)}`, { method: 'DELETE' });
  return old.length;
}

export async function runBackup(env) {
  const db = env.DB;
  const state = await first(db, 'SELECT * FROM backup_state WHERE id = 1');
  if (!state?.refresh_token) throw new Error('Google Drive is not connected yet.');
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) throw new Error('Google sign-in is not set up on the server (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).');
  try {
    const s = await getSettings(db);
    const token = await googleToken(env, state.refresh_token);
    const folderId = await ensureFolder(token, state);
    const file = await backupFile(db);
    await uploadToDrive(token, folderId, file);
    await pruneOld(token, folderId, Math.min(365, Math.max(1, Number(s.backup.keep) || 30)));
    await run(db, "UPDATE backup_state SET folder_id = ?, last_at = ?, last_status = 'ok', last_error = NULL, last_file = ?, last_size = ? WHERE id = 1",
      folderId, nowSql(), file.name, file.bytes.length);
    return { file: file.name, size: file.bytes.length };
  } catch (e) {
    await run(db, "UPDATE backup_state SET last_at = ?, last_status = 'failed', last_error = ? WHERE id = 1", nowSql(), String(e.message).slice(0, 500));
    throw e;
  }
}

// ---------------------------------------------------------------- routes (admin only)
export function registerBackup(app, { adminOnly, fail }) {
  const redirectUri = (c) => `${new URL(c.req.url).origin}/api/backup/google/callback`;

  app.get('/api/backup/status', adminOnly, async (c) => {
    const st = await first(c.env.DB, 'SELECT * FROM backup_state WHERE id = 1');
    return c.json({
      google_ready: !!(c.env.GOOGLE_CLIENT_ID && c.env.GOOGLE_CLIENT_SECRET),
      redirect_uri: redirectUri(c),
      connected: !!st?.refresh_token, account_email: st?.account_email || null, connected_at: st?.connected_at || null,
      folder_url: st?.folder_id ? `https://drive.google.com/drive/folders/${st.folder_id}` : null,
      last_at: st?.last_at || null, last_status: st?.last_status || null, last_error: st?.last_error || null,
      last_file: st?.last_file || null, last_size: st?.last_size || null,
    });
  });

  // Step 1: send the admin to Google to allow access to backup files.
  app.get('/api/backup/google/start', adminOnly, async (c) => {
    if (!c.env.GOOGLE_CLIENT_ID) fail(400, 'Google sign-in is not set up yet. See the README under "Daily backup to Google Drive".');
    const state = randomToken(16);
    setCookie(c, STATE_COOKIE, state, { httpOnly: true, sameSite: 'Lax', path: '/api/backup', maxAge: 600, secure: new URL(c.req.url).protocol === 'https:' });
    const q = new URLSearchParams({
      client_id: c.env.GOOGLE_CLIENT_ID, redirect_uri: redirectUri(c), response_type: 'code', scope: SCOPE,
      access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state,
    });
    return c.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${q}`);
  });

  // Step 2: Google sends the admin back here with a one-time code.
  app.get('/api/backup/google/callback', adminOnly, async (c) => {
    const back = (msg) => c.redirect(`/#/settings/backup${msg ? `?msg=${encodeURIComponent(msg)}` : ''}`);
    const { code, state, error } = c.req.query();
    const expected = getCookie(c, STATE_COOKIE);
    deleteCookie(c, STATE_COOKIE, { path: '/api/backup' });
    if (error) return back('Google Drive was not connected.');
    if (!code || !state || state !== expected) return back('The Google sign-in expired. Please try again.');
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code, client_id: c.env.GOOGLE_CLIENT_ID, client_secret: c.env.GOOGLE_CLIENT_SECRET, redirect_uri: redirectUri(c), grant_type: 'authorization_code' }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.refresh_token) return back('Google did not give backup access. Please try again.');
    let email = null;
    try { email = (await drive(j.access_token, '/drive/v3/about?fields=user(emailAddress)')).user?.emailAddress || null; } catch { /* optional */ }
    await run(c.env.DB, 'UPDATE backup_state SET refresh_token = ?, account_email = ?, connected_at = ?, last_error = NULL WHERE id = 1', j.refresh_token, email, nowSql());
    // First backup straight away, so the admin sees it working.
    try { await runBackup(c.env); return back('connected'); } catch (e) { return back(`Connected, but the first backup failed: ${e.message}`); }
  });

  app.post('/api/backup/google/disconnect', adminOnly, async (c) => {
    const st = await first(c.env.DB, 'SELECT refresh_token FROM backup_state WHERE id = 1');
    if (st?.refresh_token) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(st.refresh_token)}`, { method: 'POST' }).catch(() => {});
    await run(c.env.DB, 'UPDATE backup_state SET refresh_token = NULL, account_email = NULL, connected_at = NULL WHERE id = 1');
    return c.json({ ok: true });
  });

  app.post('/api/backup/run', adminOnly, async (c) => {
    try { return c.json(await runBackup(c.env)); } catch (e) { fail(502, e.message); }
  });

  app.get('/api/backup/download', adminOnly, async (c) => {
    const file = await backupFile(c.env.DB);
    return new Response(file.bytes, { headers: {
      'content-type': 'application/gzip', 'content-disposition': `attachment; filename="${file.name}"`, 'cache-control': 'no-store',
    } });
  });

  // The browser unzips the file and sends the JSON. Everything is replaced in one transaction.
  app.post('/api/backup/restore', adminOnly, async (c) => {
    const b = await c.req.json();
    if (b.confirm !== 'RESTORE') fail(400, 'Type RESTORE to confirm.');
    try {
      const rows = await restoreData(c.env.DB, b.data);
      return c.json({ ok: true, rows });
    } catch (e) { fail(400, e.message); }
  });
}
