import { Hono } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { hashPassword, verifyPassword, randomToken, sha256, DUMMY_HASH } from './auth.js';
import { all, first, run, today, addDays, addMonths, getSettings, nextNumber } from './db.js';
import { DEFAULT_SETTINGS, DEFAULT_CATEGORIES, DEFAULT_SERVICES } from './defaults.js';
import { computeTotals, r2 } from '../shared/calc.js';
import { loadDemo, clearDemo, demoCounts } from './demo.js';
import { seedRealData } from './realdata.js';
import { registerSending } from './sending.js';
import { startProject, linkDocToProject } from './handover.js';
import { registerBackup, runBackup } from './backup.js';
import { registerCommitments, sendReminders } from './commitments.js';
import { registerProjects } from './projects.js';
import { registerCrm, syncSheet, LEAD_STAGES } from './crm.js';

const app = new Hono();
const COOKIE = 'ws_session';
const SESSION_DAYS = 30;
const STAFF = ['admin', 'staff'];
const BACKUP_CRON = '30 20 * * *';
const MINUTE_CRON = '* * * * *';
const ACTIVE_PROJECT = "('planning','active','on_hold')";

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };

app.onError((err, c) => {
  if (err instanceof HttpError) return c.json({ error: err.message }, err.status);
  if (err instanceof SyntaxError) return c.json({ error: 'The request was not valid.' }, 400);
  console.error(err);
  const msg = String(err.message || err);
  if (msg.includes('UNIQUE')) return c.json({ error: 'That value already exists. Please use a different one.' }, 409);
  if (msg.includes('FOREIGN KEY')) return c.json({ error: 'This record is linked to other records and cannot be removed.' }, 409);
  return c.json({ error: 'Something went wrong. Please try again.' }, 500);
});

// ---------------------------------------------------------------- request guards
app.use('/api/*', async (c, next) => {
  // Block cross-site writes (CSRF): a browser always sends Origin on POST/PUT/DELETE.
  // /api/public/* is the lead capture endpoint for websites and the lead API; it does its own origin / key checks.
  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method) && !c.req.path.startsWith('/api/public/')) {
    const origin = c.req.header('origin');
    const host = new URL(c.req.url).host;
    let originHost = null;
    try { originHost = origin ? new URL(origin).host : host; } catch { /* "null" or malformed */ }
    if (originHost !== host) return c.json({ error: 'Cross-site request blocked.' }, 403);
    const ct = c.req.header('content-type') || '';
    const hasBody = Number(c.req.header('content-length') || 0) > 0 || !!c.req.header('transfer-encoding');
    if (hasBody && !ct.includes('application/json')) return c.json({ error: 'The request was not valid.' }, 415);
  }
  await next();
  c.header('Cache-Control', 'no-store');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'no-referrer');
});

// ---------------------------------------------------------------- auth
// The session travels in a cookie. The single-file HTML version runs this same code inside the browser,
// where cookies can't be set on a made-up response, so there (env.STANDALONE) it travels in an x-session header.
const sessionToken = (c) => getCookie(c, COOKIE) || (c.env.STANDALONE ? c.req.header('x-session') : undefined);

async function loadUser(c) {
  const token = sessionToken(c);
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const u = await first(c.env.DB,
    `SELECT u.id, u.name, u.email, u.phone, u.role, u.client_id, u.active, s.expires_at
     FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`, await sha256(token));
  if (!u || !u.active || u.expires_at < new Date().toISOString()) return null;
  return u;
}

const requireRole = (...roles) => async (c, next) => {
  const user = c.get('user') || (await loadUser(c));
  if (!user) fail(401, 'Please sign in.');
  if (roles.length && !roles.includes(user.role)) fail(403, 'You do not have access to this.');
  c.set('user', user);
  await next();
};
const staffOnly = requireRole(...STAFF);
const adminOnly = requireRole('admin');

async function startSession(c, userId) {
  const token = randomToken(32);
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  await run(c.env.DB, 'INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)', await sha256(token), userId, expires);
  await run(c.env.DB, "UPDATE users SET last_login_at = datetime('now') WHERE id = ?", userId);
  if (c.env.STANDALONE) c.header('x-session', token);
  setCookie(c, COOKIE, token, {
    httpOnly: true, sameSite: 'Lax', path: '/', maxAge: SESSION_DAYS * 86400,
    secure: new URL(c.req.url).protocol === 'https:',
  });
}

async function clientHasActiveProject(db, clientId) {
  if (!clientId) return false;
  const r = await first(db, `SELECT COUNT(*) n FROM projects WHERE client_id = ? AND status IN ${ACTIVE_PROJECT}`, clientId);
  return r.n > 0;
}

async function seedBasics(db) {
  const cats = await first(db, 'SELECT COUNT(*) n FROM categories');
  if (!cats.n) {
    await db.batch(DEFAULT_CATEGORIES.map(([m, n, col], i) =>
      db.prepare('INSERT INTO categories (module, name, color, sort) VALUES (?, ?, ?, ?)').bind(m, n, col, i)));
  }
  const svc = await first(db, 'SELECT COUNT(*) n FROM services');
  if (!svc.n) {
    const catRows = await all(db, "SELECT id, name FROM categories WHERE module = 'service'");
    const catId = (name) => catRows.find((r) => r.name === name)?.id ?? null;
    await db.batch(DEFAULT_SERVICES.map(([name, kind, mp, p, cat]) =>
      db.prepare('INSERT INTO services (name, kind, market_price, price, category_id) VALUES (?, ?, ?, ?, ?)')
        .bind(name, kind, mp, p, catId(cat))));
  }
}

app.get('/api/auth/state', async (c) => {
  const n = await first(c.env.DB, 'SELECT COUNT(*) n FROM users');
  const user = await loadUser(c);
  const s = await getSettings(c.env.DB);
  return c.json({
    needsSetup: n.n === 0,
    user: user && { id: user.id, name: user.name, email: user.email, role: user.role, client_id: user.client_id },
    business: { name: s.business.name, phone: s.business.phone, email: s.business.email },
  });
});

app.post('/api/auth/setup', async (c) => {
  const n = await first(c.env.DB, 'SELECT COUNT(*) n FROM users');
  if (n.n > 0) fail(403, 'Setup is already complete.');
  const { name, email, password, phone, demo } = await c.req.json();
  checkUserInput({ name, email, password }, true);
  // Insert only if there is still no user, so two setup requests at once can't both create an admin.
  const r = await run(c.env.DB, `INSERT INTO users (name, email, phone, password_hash, role)
    SELECT ?, ?, ?, ?, 'admin' WHERE NOT EXISTS (SELECT 1 FROM users)`,
    name.trim(), email.trim().toLowerCase(), phone || null, await hashPassword(password));
  if (!r.meta.changes) fail(403, 'Setup is already complete.');
  await seedBasics(c.env.DB);
  if (!c.env.STANDALONE) await seedRealData(c.env.DB, r.meta.last_row_id); // client records stay out of the HTML version
  if (demo) await loadDemo(c.env.DB);
  await startSession(c, r.meta.last_row_id);
  return c.json({ ok: true });
});

const LOGIN_WINDOW = "datetime('now', '-15 minutes')";
const MAX_PER_EMAIL = 5;
const MAX_PER_IP = 20;

app.post('/api/auth/login', async (c) => {
  const db = c.env.DB;
  const { email: rawEmail, password } = await c.req.json();
  const email = String(rawEmail || '').trim().toLowerCase().slice(0, 200);
  const ip = c.req.header('cf-connecting-ip') || 'unknown';
  const [byEmail, byIp] = await Promise.all([
    first(db, `SELECT COUNT(*) n FROM login_attempts WHERE email = ? AND at > ${LOGIN_WINDOW}`, email),
    first(db, `SELECT COUNT(*) n FROM login_attempts WHERE ip = ? AND at > ${LOGIN_WINDOW}`, ip),
  ]);
  if (byEmail.n >= MAX_PER_EMAIL || byIp.n >= MAX_PER_IP) fail(429, 'Too many wrong attempts. Please wait 15 minutes and try again.');
  const u = await first(db, 'SELECT * FROM users WHERE email = ?', email);
  const ok = await verifyPassword(String(password || '').slice(0, 200), u ? u.password_hash : DUMMY_HASH);
  if (!u || !ok) {
    await run(db, 'INSERT INTO login_attempts (email, ip) VALUES (?, ?)', email, ip);
    fail(401, 'Email or password is incorrect.');
  }
  await run(db, 'DELETE FROM login_attempts WHERE email = ?', email);
  if (!u.active) fail(403, 'This account is disabled. Please contact Webapp Studio.');
  if (u.role === 'client') {
    const s = await getSettings(c.env.DB);
    if (!s.portal.enabled) fail(403, 'The client portal is currently closed.');
    if (!(await clientHasActiveProject(c.env.DB, u.client_id))) fail(403, 'Your portal opens while you have an active project with us.');
  }
  await startSession(c, u.id);
  return c.json({ ok: true });
});

app.post('/api/auth/logout', async (c) => {
  const token = sessionToken(c);
  if (token) await run(c.env.DB, 'DELETE FROM sessions WHERE id = ?', await sha256(token));
  deleteCookie(c, COOKIE, { path: '/' });
  return c.json({ ok: true });
});

app.post('/api/auth/password', requireRole(), async (c) => {
  const { current, next } = await c.req.json();
  const u = await first(c.env.DB, 'SELECT * FROM users WHERE id = ?', c.get('user').id);
  if (!(await verifyPassword(current || '', u.password_hash))) fail(400, 'Current password is incorrect.');
  checkUserInput({ password: next });
  await run(c.env.DB, 'UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(next), u.id);
  // Sign out every other device that was using the old password.
  await run(c.env.DB, 'DELETE FROM sessions WHERE user_id = ? AND id != ?', u.id, await sha256(sessionToken(c)));
  return c.json({ ok: true });
});

function checkUserInput({ name, email, password }, all = false) {
  if ((all || name !== undefined) && (!name || String(name).trim().length > 100)) fail(400, 'Enter a name (up to 100 characters).');
  if ((all || email !== undefined) && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(email || '').trim())) fail(400, 'Enter a valid email address.');
  if ((all || password !== undefined) && (typeof password !== 'string' || password.length < 8 || password.length > 200)) fail(400, 'Password must be 8 to 200 characters.');
}
const ROLES = ['admin', 'staff', 'client'];

// ---------------------------------------------------------------- users (admin)
app.get('/api/users', adminOnly, async (c) => c.json(await all(c.env.DB,
  `SELECT u.id, u.name, u.email, u.phone, u.role, u.client_id, u.active, u.last_login_at, u.created_at, cl.name client_name
   FROM users u LEFT JOIN clients cl ON cl.id = u.client_id ORDER BY u.role, u.name`)));

app.post('/api/users', adminOnly, async (c) => {
  const b = await c.req.json();
  checkUserInput(b, true);
  if (!ROLES.includes(b.role)) fail(400, 'Choose a role.');
  if (b.role === 'client' && !b.client_id) fail(400, 'Pick the client this login belongs to.');
  const r = await run(c.env.DB, 'INSERT INTO users (name, email, phone, password_hash, role, client_id, active) VALUES (?, ?, ?, ?, ?, ?, ?)',
    b.name.trim(), b.email.trim().toLowerCase(), b.phone || null, await hashPassword(b.password), b.role,
    b.role === 'client' ? b.client_id : null, b.active === false ? 0 : 1);
  return c.json({ id: r.meta.last_row_id });
});

app.put('/api/users/:id', adminOnly, async (c) => {
  const id = Number(c.req.param('id'));
  const b = await c.req.json();
  const me = c.get('user');
  if (id === me.id && (b.role && b.role !== 'admin' || b.active === false)) fail(400, 'You cannot demote or disable your own account.');
  const u = await first(c.env.DB, 'SELECT * FROM users WHERE id = ?', id);
  if (!u) fail(404, 'User not found.');
  if (b.role !== undefined && !ROLES.includes(b.role)) fail(400, 'Choose a role.');
  checkUserInput({ name: b.name, email: b.email, password: b.password || undefined });
  const role = b.role || u.role;
  if (role === 'client' && !(b.client_id ?? u.client_id)) fail(400, 'Pick the client this login belongs to.');
  await run(c.env.DB, 'UPDATE users SET name = ?, email = ?, phone = ?, role = ?, client_id = ?, active = ? WHERE id = ?',
    b.name ?? u.name, (b.email ?? u.email).trim().toLowerCase(), b.phone ?? u.phone, role,
    role === 'client' ? (b.client_id ?? u.client_id) : null, b.active === undefined ? u.active : (b.active ? 1 : 0), id);
  if (b.password) {
    await run(c.env.DB, 'UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(b.password), id);
    await run(c.env.DB, 'DELETE FROM sessions WHERE user_id = ?', id);
  }
  if (b.active === false || role !== u.role) await run(c.env.DB, 'DELETE FROM sessions WHERE user_id = ?', id);
  return c.json({ ok: true });
});

app.delete('/api/users/:id', adminOnly, async (c) => {
  const id = Number(c.req.param('id'));
  if (id === c.get('user').id) fail(400, 'You cannot delete your own account.');
  await run(c.env.DB, 'DELETE FROM users WHERE id = ?', id);
  return c.json({ ok: true });
});

// ---------------------------------------------------------------- settings
app.get('/api/settings', staffOnly, async (c) => c.json(await getSettings(c.env.DB)));

app.put('/api/settings/:key', adminOnly, async (c) => {
  const key = c.req.param('key');
  if (!(key in DEFAULT_SETTINGS)) fail(400, 'Unknown settings section.');
  const value = await c.req.json();
  await run(c.env.DB, 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key, JSON.stringify(value));
  return c.json(await getSettings(c.env.DB));
});

// ---------------------------------------------------------------- lookups
app.get('/api/lookups', staffOnly, async (c) => {
  const db = c.env.DB;
  const [clients, projects, users, categories, services, custom_fields] = await Promise.all([
    all(db, 'SELECT id, name, contact_person, phone, email, state, city FROM clients ORDER BY name'),
    all(db, 'SELECT id, name, client_id, status, color FROM projects ORDER BY name'),
    all(db, "SELECT id, name, role FROM users WHERE active = 1 AND role IN ('admin','staff') ORDER BY name"),
    all(db, 'SELECT * FROM categories ORDER BY module, sort, name'),
    all(db, 'SELECT * FROM services ORDER BY kind, id'),
    all(db, 'SELECT * FROM custom_fields ORDER BY module, sort, id'),
  ]);
  return c.json({ clients, projects, users, categories, services, custom_fields });
});

// ---------------------------------------------------------------- generic CRUD
const RESOURCES = {
  clients: {
    alias: 'c',
    cols: ['name', 'contact_person', 'phone', 'email', 'address', 'city', 'state', 'pincode', 'gstin', 'category_id', 'notes', 'extra'],
    required: ['name'],
    list: `SELECT c.*, cat.name category_name, cat.color category_color,
             (SELECT COUNT(*) FROM projects p WHERE p.client_id = c.id AND p.status IN ${ACTIVE_PROJECT}) active_projects,
             (SELECT COALESCE(SUM(d.total),0) FROM documents d WHERE d.client_id = c.id AND d.status NOT IN ('draft','cancelled')
                AND (d.type = 'invoice' OR (d.type = 'sale_order' AND d.status = 'confirmed'))) billed,
             (SELECT COALESCE(SUM(p.amount),0) FROM payments p WHERE p.client_id = c.id AND p.direction='in') received
           FROM clients c LEFT JOIN categories cat ON cat.id = c.category_id`,
    order: 'c.name',
  },
  leads: {
    alias: 'l',
    cols: ['name', 'company', 'phone', 'email', 'city', 'source_id', 'service_interest', 'status', 'value', 'follow_up_date', 'follow_up_time', 'priority', 'lost_reason', 'lead_type', 'owner_id', 'client_id', 'notes', 'extra'],
    required: ['name'],
    touch: true,
    before: (row, old) => {
      if (row.status !== undefined && !LEAD_STAGES.includes(row.status)) row.status = old?.status || 'new';
      if (row.priority !== undefined && !['hot', 'warm', 'cold'].includes(row.priority)) row.priority = 'warm';
      if (row.lead_type !== undefined && !['enquiry', 'prospect'].includes(row.lead_type)) row.lead_type = 'enquiry';
      if (row.status && (!old || row.status !== old.status)) row.stage_changed_at = new Date().toISOString().replace('T', ' ').slice(0, 19);
      if (row.status && row.status !== 'lost') row.lost_reason = null;
    },
    after: async (c, id, old) => {
      const l = await first(c.env.DB, 'SELECT status FROM leads WHERE id = ?', id);
      if (l?.status === 'won' && old?.status !== 'won') await startProject(c.env.DB, Number(id), c.get('user').id);
    },
    list: `SELECT l.*, cat.name source_name, cat.color source_color, u.name owner_name
           FROM leads l LEFT JOIN categories cat ON cat.id = l.source_id LEFT JOIN users u ON u.id = l.owner_id`,
    order: 'l.updated_at DESC',
  },
  projects: {
    alias: 'p',
    cols: ['name', 'client_id', 'status', 'start_date', 'end_date', 'budget', 'description', 'color', 'extra'],
    required: ['name'],
    list: `SELECT p.*, cl.name client_name,
             (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id) task_count,
             (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND t.status = 'done') done_count,
             (SELECT COALESCE(AVG(CASE WHEN t.status='done' THEN 100 ELSE t.progress END),0) FROM tasks t WHERE t.project_id = p.id) progress
           FROM projects p LEFT JOIN clients cl ON cl.id = p.client_id`,
    order: "CASE p.status WHEN 'active' THEN 0 WHEN 'planning' THEN 1 WHEN 'on_hold' THEN 2 ELSE 3 END, p.end_date",
  },
  tasks: {
    alias: 't',
    cols: ['title', 'description', 'project_id', 'assignee_id', 'category_id', 'status', 'priority', 'start_date', 'due_date', 'progress', 'completed_at', 'client_visible', 'sort', 'extra'],
    required: ['title'],
    list: `SELECT t.*, p.name project_name, p.color project_color, p.client_id, cl.name client_name,
             u.name assignee_name, cat.name category_name, cat.color category_color
           FROM tasks t LEFT JOIN projects p ON p.id = t.project_id LEFT JOIN clients cl ON cl.id = p.client_id
           LEFT JOIN users u ON u.id = t.assignee_id LEFT JOIN categories cat ON cat.id = t.category_id`,
    order: "CASE t.status WHEN 'done' THEN 1 ELSE 0 END, t.due_date IS NULL, t.due_date, t.sort",
    before: (row, old) => {
      if (row.status === 'done' && (!old || old.status !== 'done')) {
        row.completed_at = row.completed_at || today();
        row.progress = 100;
      } else if (row.status && row.status !== 'done') {
        row.completed_at = null;
        if (Number(row.progress) === 100) row.progress = 90;
      }
    },
  },
  services: {
    alias: 's',
    cols: ['name', 'description', 'kind', 'sac', 'market_price', 'price', 'gst_rate', 'category_id', 'active'],
    required: ['name'],
    list: 'SELECT s.*, cat.name category_name FROM services s LEFT JOIN categories cat ON cat.id = s.category_id',
    order: 's.kind, s.id',
  },
  categories: {
    alias: 'c',
    cols: ['module', 'name', 'color', 'sort'],
    required: ['module', 'name'],
    list: 'SELECT * FROM categories c',
    order: 'c.module, c.sort, c.name',
  },
  custom_fields: {
    alias: 'f',
    cols: ['module', 'label', 'type', 'options', 'required', 'sort'],
    required: ['module', 'label'],
    list: 'SELECT * FROM custom_fields f',
    order: 'f.module, f.sort, f.id',
  },
  expenses: {
    alias: 'e',
    cols: ['date', 'category_id', 'vendor', 'description', 'amount', 'gst_amount', 'mode', 'paid', 'project_id', 'reference', 'extra'],
    required: ['date', 'amount'],
    number: 'expense',
    list: `SELECT e.*, cat.name category_name, cat.color category_color, p.name project_name
           FROM expenses e LEFT JOIN categories cat ON cat.id = e.category_id LEFT JOIN projects p ON p.id = e.project_id`,
    order: 'e.date DESC, e.id DESC',
  },
  subscriptions: {
    alias: 's',
    cols: ['client_id', 'service_id', 'name', 'amount', 'market_price', 'billing_cycle', 'start_date', 'next_due_date', 'min_months', 'status', 'notes', 'extra'],
    required: ['client_id', 'name', 'amount', 'start_date'],
    list: `SELECT s.*, cl.name client_name, cl.phone client_phone, cl.email client_email,
             (SELECT COUNT(*) FROM subscription_invoices si WHERE si.subscription_id = s.id) invoices_count
           FROM subscriptions s LEFT JOIN clients cl ON cl.id = s.client_id`,
    order: "CASE s.status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END, s.next_due_date",
    before: (row, old) => { if (!old && !row.next_due_date) row.next_due_date = row.start_date; },
  },
};

const META_TABLES = ['services', 'categories', 'custom_fields'];

function cleanRow(cfg, body) {
  const row = {};
  for (const k of cfg.cols) {
    if (!(k in body)) continue;
    let v = body[k];
    if (k === 'extra') v = JSON.stringify(v && typeof v === 'object' ? v : {});
    else if (v === '' || v === undefined) v = null;
    else if (typeof v === 'boolean') v = v ? 1 : 0;
    row[k] = v;
  }
  return row;
}

const JSON_COLS = ['extra', 'stage_log', 'build_steps'];
const parseExtra = (r) => {
  if (!r) return r;
  const out = { ...r };
  for (const k of JSON_COLS) if (typeof out[k] === 'string') out[k] = JSON.parse(out[k] || '{}');
  return out;
};

for (const [name, cfg] of Object.entries(RESOURCES)) {
  const alias = cfg.alias;
  const writeGuard = META_TABLES.includes(name) ? adminOnly : staffOnly;

  app.get(`/api/${name}`, staffOnly, async (c) => {
    const rows = await all(c.env.DB, `${cfg.list} ORDER BY ${cfg.order}`);
    return c.json(rows.map(parseExtra));
  });

  app.get(`/api/${name}/:id`, staffOnly, async (c) => {
    const row = await first(c.env.DB, `${cfg.list} WHERE ${alias}.id = ?`, c.req.param('id'));
    if (!row) fail(404, 'Not found.');
    return c.json(parseExtra(row));
  });

  app.post(`/api/${name}`, writeGuard, async (c) => {
    const body = await c.req.json();
    const row = cleanRow(cfg, body);
    for (const req of cfg.required) if (row[req] === null || row[req] === undefined) fail(400, `Please fill in ${req.replace('_id', '').replace('_', ' ')}.`);
    cfg.before?.(row, null);
    let newId;
    if (cfg.number) newId = await insertNumbered(c.env.DB, name, row, cfg.number);
    else {
      const keys = Object.keys(row);
      newId = (await run(c.env.DB, `INSERT INTO ${name} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, ...keys.map((k) => row[k]))).meta.last_row_id;
    }
    await cfg.after?.(c, newId, null);
    const created = await first(c.env.DB, `${cfg.list} WHERE ${alias}.id = ?`, newId);
    return c.json(parseExtra(created));
  });

  app.put(`/api/${name}/:id`, writeGuard, async (c) => {
    const id = c.req.param('id');
    const old = await first(c.env.DB, `SELECT * FROM ${name} WHERE id = ?`, id);
    if (!old) fail(404, 'Not found.');
    const row = cleanRow(cfg, await c.req.json());
    cfg.before?.(row, old);
    if (cfg.touch) row.updated_at = new Date().toISOString().replace('T', ' ').slice(0, 19);
    const keys = Object.keys(row);
    if (keys.length) await run(c.env.DB, `UPDATE ${name} SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => row[k]), id);
    await cfg.after?.(c, id, old);
    return c.json(parseExtra(await first(c.env.DB, `${cfg.list} WHERE ${alias}.id = ?`, id)));
  });

  app.delete(`/api/${name}/:id`, writeGuard, async (c) => {
    await run(c.env.DB, `DELETE FROM ${name} WHERE id = ?`, c.req.param('id'));
    return c.json({ ok: true });
  });
}

// ---------------------------------------------------------------- lead extras
app.get('/api/leads/:id/activities', staffOnly, async (c) => c.json(await all(c.env.DB,
  `SELECT a.*, u.name user_name FROM lead_activities a LEFT JOIN users u ON u.id = a.user_id
   WHERE a.lead_id = ? ORDER BY a.created_at DESC, a.id DESC`, c.req.param('id'))));

app.post('/api/leads/:id/activities', staffOnly, async (c) => {
  const { kind, body } = await c.req.json();
  if (!body) fail(400, 'Write a note first.');
  await run(c.env.DB, 'INSERT INTO lead_activities (lead_id, kind, body, user_id) VALUES (?, ?, ?, ?)',
    c.req.param('id'), kind || 'note', body, c.get('user').id);
  await run(c.env.DB, "UPDATE leads SET updated_at = datetime('now') WHERE id = ?", c.req.param('id'));
  return c.json({ ok: true });
});

// Convert a lead into a client (and mark it won)
app.post('/api/leads/:id/convert', staffOnly, async (c) => {
  const db = c.env.DB;
  const lead = await first(db, 'SELECT * FROM leads WHERE id = ?', c.req.param('id'));
  if (!lead) fail(404, 'Lead not found.');
  let clientId = lead.client_id;
  if (!clientId) {
    const r = await run(db, 'INSERT INTO clients (name, contact_person, phone, email, city, is_demo) VALUES (?, ?, ?, ?, ?, ?)',
      lead.company || lead.name, lead.company ? lead.name : null, lead.phone, lead.email, lead.city, lead.is_demo);
    clientId = r.meta.last_row_id;
  }
  // { won: true } converts the lead (stage Won). Without it the client record is only linked, e.g. before sending a quotation,
  // and the lead keeps its stage so the quotation can move it to Proposal sent.
  const body = await c.req.json().catch(() => ({}));
  const won = body?.won === true;
  if (won) await run(db, "UPDATE leads SET client_id = ?, status = 'won', stage_changed_at = CASE WHEN status != 'won' THEN datetime('now') ELSE stage_changed_at END, updated_at = datetime('now') WHERE id = ?", clientId, lead.id);
  else await run(db, "UPDATE leads SET client_id = ?, updated_at = datetime('now') WHERE id = ?", clientId, lead.id);
  await run(db, "INSERT INTO lead_activities (lead_id, kind, body, user_id, is_demo) VALUES (?, 'status', ?, ?, ?)", lead.id,
    won ? 'Converted to client (Won)' : 'Client record created', c.get('user').id, lead.is_demo);
  const project_id = won ? await startProject(db, lead.id, c.get('user').id) : null;
  return c.json({ client_id: clientId, project_id });
});

// ---------------------------------------------------------------- documents
const DOC_SELECT = `SELECT d.*, cl.name client_name, cl.phone client_phone, cl.email client_email,
    (SELECT COALESCE(SUM(p.amount),0) FROM payments p WHERE p.document_id = d.id AND p.direction = 'in') paid
  FROM documents d LEFT JOIN clients cl ON cl.id = d.client_id`;

function docStatus(d) {
  const t = today();
  if (d.type === 'invoice') {
    if (['draft', 'cancelled'].includes(d.status)) return d.status;
    if (d.paid >= d.total - 0.5) return 'paid';
    if (d.due_date && d.due_date < t) return 'overdue';
    if (d.paid > 0) return 'partial';
    return 'unpaid';
  }
  if (d.type === 'quotation' && d.status === 'sent' && d.due_date && d.due_date < t) return 'expired';
  return d.status;
}
const decorate = (d) => ({ ...parseExtra(d), items: JSON.parse(d.items || '[]'), state: docStatus(d), balance: r2(d.total - (d.paid || 0)) });

app.get('/api/documents', staffOnly, async (c) => {
  const type = c.req.query('type');
  const rows = type
    ? await all(c.env.DB, `${DOC_SELECT} WHERE d.type = ? ORDER BY d.date DESC, d.id DESC`, type)
    : await all(c.env.DB, `${DOC_SELECT} ORDER BY d.date DESC, d.id DESC`);
  return c.json(rows.map(decorate));
});

async function fullDoc(db, where, arg) {
  const d = await first(db, `${DOC_SELECT} WHERE ${where}`, arg);
  if (!d) return null;
  const [client, payments, source, children] = await Promise.all([
    d.client_id ? first(db, 'SELECT * FROM clients WHERE id = ?', d.client_id) : null,
    all(db, "SELECT id, number, date, amount, mode, reference, share_token FROM payments WHERE document_id = ? AND direction = 'in' ORDER BY date", d.id),
    d.source_id ? first(db, 'SELECT id, type, number FROM documents WHERE id = ?', d.source_id) : null,
    all(db, 'SELECT id, type, number FROM documents WHERE source_id = ?', d.id),
  ]);
  return { ...decorate(d), client, payments, source, children };
}

app.get('/api/documents/:id', staffOnly, async (c) => {
  const d = await fullDoc(c.env.DB, 'd.id = ?', c.req.param('id'));
  if (!d) fail(404, 'Document not found.');
  return c.json(d);
});

const DOC_STATUSES = {
  quotation: ['draft', 'sent', 'accepted', 'declined'],
  sale_order: ['draft', 'confirmed', 'invoiced', 'cancelled'],
  invoice: ['draft', 'sent', 'cancelled'],
};

function docRow(b) {
  const t = computeTotals(b);
  return {
    client_id: b.client_id || null, project_id: b.project_id || null, date: b.date || today(), due_date: b.due_date || null,
    title: b.title || null, attn: b.attn || null, items: JSON.stringify(t.items), apply_gst: b.apply_gst ? 1 : 0,
    gst_mode: b.gst_mode === 'inter' ? 'inter' : 'intra', discount: t.discount, subtotal: t.subtotal,
    tax_total: t.tax_total, round_off: t.round_off, total: t.total, package_note: b.package_note || null,
    notes: b.notes || null, terms: b.terms ?? null, extra: JSON.stringify(b.extra || {}),
  };
}

// Inserts a numbered row. If two people save at the same moment and get the same number, it takes the next one.
async function insertNumbered(db, table, row, kind) {
  for (let attempt = 0; ; attempt++) {
    row.number = await nextNumber(db, kind, row.date || today());
    const keys = Object.keys(row);
    try {
      const r = await run(db, `INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, ...keys.map((k) => row[k]));
      return r.meta.last_row_id;
    } catch (e) {
      if (attempt < 3 && String(e.message).includes('UNIQUE') && String(e.message).includes('number')) continue;
      throw e;
    }
  }
}

async function insertDoc(db, type, b, userId, extra = {}) {
  const row = { ...docRow(b), type, status: b.status || 'draft',
    share_token: randomToken(16), created_by: userId, source_id: b.source_id || null, ...extra };
  if (!DOC_STATUSES[type].includes(row.status)) row.status = 'draft';
  return insertNumbered(db, 'documents', row, type);
}

// Keeps the leads pipeline in step with documents: a quotation moves the client's open lead to Proposal,
// a sale order or invoice marks it Won. A client with no lead gets one, so every deal shows in the funnel.
const STAGE_ORDER = LEAD_STAGES;
async function syncLead(db, docId, userId) {
  const d = await first(db, 'SELECT d.id, d.type, d.number, d.total, d.client_id, d.is_demo, c.name client_name, c.contact_person, c.phone, c.email, c.city FROM documents d JOIN clients c ON c.id = d.client_id WHERE d.id = ?', docId);
  if (!d) return;
  const won = d.type !== 'quotation';
  const open = await first(db, "SELECT * FROM leads WHERE client_id = ? AND status NOT IN ('won','lost') ORDER BY updated_at DESC, id DESC LIMIT 1", d.client_id);
  const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
  let leadId;
  if (open) {
    leadId = open.id;
    const status = won ? 'won' : (STAGE_ORDER.indexOf(open.status) < STAGE_ORDER.indexOf('proposal') ? 'proposal' : open.status);
    const value = won || !open.value ? d.total : open.value;
    if (status === open.status && value === open.value) return;
    await run(db, 'UPDATE leads SET status = ?, value = ?, updated_at = ?, stage_changed_at = CASE WHEN status != ? THEN ? ELSE stage_changed_at END WHERE id = ?', status, value, now, status, now, open.id);
  } else {
    const any = await first(db, 'SELECT id FROM leads WHERE client_id = ? LIMIT 1', d.client_id);
    if (any && won) return; // already won (or lost) earlier: nothing to move
    if (any && !won) return;
    const r = await run(db, `INSERT INTO leads (name, company, phone, email, city, status, value, client_id, owner_id, notes, is_demo, stage_changed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`, d.contact_person || d.client_name, d.contact_person ? d.client_name : null,
      d.phone, d.email, d.city, won ? 'won' : 'proposal', d.total, d.client_id, userId, `Added from ${d.number}.`, d.is_demo);
    leadId = r.meta.last_row_id;
  }
  await run(db, "INSERT INTO lead_activities (lead_id, kind, body, user_id, is_demo) VALUES (?, 'status', ?, ?, ?)",
    leadId, won ? `Won: ${d.number} (₹${Math.round(d.total).toLocaleString('en-IN')})` : `Proposal sent: ${d.number}`, userId, d.is_demo);
  if (won) await startProject(db, leadId, userId, d.id);
}

app.post('/api/documents', staffOnly, async (c) => {
  const b = await c.req.json();
  if (!DOC_STATUSES[b.type]) fail(400, 'Unknown document type.');
  if (!b.client_id) fail(400, 'Choose a client.');
  if (!b.items?.length) fail(400, 'Add at least one item.');
  const id = await insertDoc(c.env.DB, b.type, b, c.get('user').id);
  await syncLead(c.env.DB, id, c.get('user').id);
  await linkDocToProject(c.env.DB, id);
  return c.json(await fullDoc(c.env.DB, 'd.id = ?', id));
});

app.put('/api/documents/:id', staffOnly, async (c) => {
  const id = c.req.param('id');
  const old = await first(c.env.DB, 'SELECT * FROM documents WHERE id = ?', id);
  if (!old) fail(404, 'Document not found.');
  const b = await c.req.json();
  const row = { ...docRow({ ...JSON.parse(JSON.stringify({ ...old, items: JSON.parse(old.items), extra: JSON.parse(old.extra || '{}') })), ...b }) };
  if (b.status && DOC_STATUSES[old.type].includes(b.status)) row.status = b.status;
  row.updated_at = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const keys = Object.keys(row);
  await run(c.env.DB, `UPDATE documents SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => row[k]), id);
  return c.json(await fullDoc(c.env.DB, 'd.id = ?', id));
});

app.delete('/api/documents/:id', staffOnly, async (c) => {
  const id = c.req.param('id');
  const paid = await first(c.env.DB, 'SELECT COUNT(*) n FROM payments WHERE document_id = ?', id);
  if (paid.n) fail(409, 'This invoice has payments recorded. Delete the payments first, or cancel the invoice instead.');
  await run(c.env.DB, 'DELETE FROM documents WHERE id = ?', id);
  return c.json({ ok: true });
});

app.post('/api/documents/:id/sent', staffOnly, async (c) => {
  const id = c.req.param('id');
  await run(c.env.DB, `UPDATE documents SET sent_at = datetime('now'),
     status = CASE WHEN status = 'draft' THEN (CASE type WHEN 'sale_order' THEN 'confirmed' ELSE 'sent' END) ELSE status END WHERE id = ?`, id);
  return c.json(await fullDoc(c.env.DB, 'd.id = ?', id));
});

// Quotation -> Sale Order -> Invoice
app.post('/api/documents/:id/convert', staffOnly, async (c) => {
  const db = c.env.DB;
  const { to } = await c.req.json();
  const src = await first(db, 'SELECT * FROM documents WHERE id = ?', c.req.param('id'));
  if (!src) fail(404, 'Document not found.');
  if (!DOC_STATUSES[to] || to === src.type) fail(400, 'Choose what to convert into.');
  const s = await getSettings(db);
  const date = today();
  const due = to === 'invoice' ? addDays(date, Number(s.documents.invoice_due_days) || 7) : null;
  const id = await insertDoc(db, to, {
    ...src, items: JSON.parse(src.items), extra: { ...JSON.parse(src.extra || '{}'), show_savings: false, hide_total: false }, date, due_date: due, status: 'draft',
    terms: s.terms[to], source_id: src.id, apply_gst: s.gst.registered ? 1 : src.apply_gst,
  }, c.get('user').id, { is_demo: src.is_demo });
  // Advances taken against a sale order move to its invoice, so the invoice shows them as received.
  if (to === 'invoice' && src.type === 'sale_order') {
    await run(db, "UPDATE payments SET document_id = ? WHERE document_id = ? AND direction = 'in'", id, src.id);
  }
  await syncLead(db, id, c.get('user').id);
  await linkDocToProject(db, id);
  const newStatus = src.type === 'quotation' ? 'accepted' : src.type === 'sale_order' && to === 'invoice' ? 'invoiced' : src.status;
  await run(db, 'UPDATE documents SET status = ? WHERE id = ?', newStatus, src.id);
  return c.json({ id });
});

// ---------------------------------------------------------------- payments in / out
const PAY_SELECT = `SELECT p.*, cl.name client_name, cl.phone client_phone, cl.email client_email, d.number document_number,
    cat.name category_name, cat.color category_color
  FROM payments p LEFT JOIN clients cl ON cl.id = p.client_id LEFT JOIN documents d ON d.id = p.document_id
  LEFT JOIN categories cat ON cat.id = p.category_id`;

app.get('/api/payments', staffOnly, async (c) => {
  const dir = c.req.query('direction');
  const rows = dir
    ? await all(c.env.DB, `${PAY_SELECT} WHERE p.direction = ? ORDER BY p.date DESC, p.id DESC`, dir)
    : await all(c.env.DB, `${PAY_SELECT} ORDER BY p.date DESC, p.id DESC`);
  return c.json(rows.map(parseExtra));
});

app.get('/api/payments/:id', staffOnly, async (c) => {
  const p = await first(c.env.DB, `${PAY_SELECT} WHERE p.id = ?`, c.req.param('id'));
  if (!p) fail(404, 'Payment not found.');
  return c.json(parseExtra(p));
});

const PAY_COLS = ['date', 'client_id', 'party', 'document_id', 'expense_id', 'amount', 'mode', 'reference', 'category_id', 'project_id', 'notes', 'extra'];

async function payRow(db, b) {
  const row = cleanRow({ cols: PAY_COLS }, b);
  if (!(Number(row.amount) > 0)) fail(400, 'Enter an amount greater than zero.');
  if (row.document_id) {
    const d = await first(db, 'SELECT client_id, project_id FROM documents WHERE id = ?', row.document_id);
    if (d) row.client_id = d.client_id;
    if (d?.project_id) row.project_id = d.project_id;
  }
  return row;
}

app.post('/api/payments', staffOnly, async (c) => {
  const b = await c.req.json();
  if (!['in', 'out'].includes(b.direction)) fail(400, 'Choose Payment In or Payment Out.');
  const row = await payRow(c.env.DB, b);
  row.date = row.date || today();
  row.direction = b.direction;
  row.share_token = randomToken(16);
  const id = await insertNumbered(c.env.DB, 'payments', row, b.direction === 'in' ? 'payment_in' : 'payment_out');
  return c.json(parseExtra(await first(c.env.DB, `${PAY_SELECT} WHERE p.id = ?`, id)));
});

app.put('/api/payments/:id', staffOnly, async (c) => {
  const id = c.req.param('id');
  const row = await payRow(c.env.DB, await c.req.json());
  const keys = Object.keys(row);
  await run(c.env.DB, `UPDATE payments SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => row[k]), id);
  return c.json(parseExtra(await first(c.env.DB, `${PAY_SELECT} WHERE p.id = ?`, id)));
});

app.delete('/api/payments/:id', staffOnly, async (c) => {
  await run(c.env.DB, 'DELETE FROM payments WHERE id = ?', c.req.param('id'));
  return c.json({ ok: true });
});

// ---------------------------------------------------------------- subscriptions billing
async function invoiceSubscription(db, sub, userId) {
  const s = await getSettings(db);
  const date = today();
  const periodEnd = addDays(addMonths(sub.next_due_date, sub.billing_cycle), -1);
  const fmt = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const client = await first(db, 'SELECT state FROM clients WHERE id = ?', sub.client_id);
  const id = await insertDoc(db, 'invoice', {
    client_id: sub.client_id, date, due_date: addDays(date, Number(s.documents.invoice_due_days) || 7),
    title: 'Monthly services', apply_gst: s.gst.registered ? 1 : 0,
    gst_mode: client?.state && client.state !== s.business.state ? 'inter' : 'intra',
    items: [{ name: sub.name, description: `Service period ${fmt(sub.next_due_date)} – ${fmt(periodEnd)}`, kind: 'monthly',
      sac: s.gst.sac, qty: sub.billing_cycle, market_price: sub.market_price, rate: sub.amount, gst_rate: s.gst.default_rate }],
    terms: s.terms.invoice,
  }, userId, { is_demo: sub.is_demo });
  await run(db, 'INSERT INTO subscription_invoices (subscription_id, document_id, period_start) VALUES (?, ?, ?)', sub.id, id, sub.next_due_date);
  await run(db, 'UPDATE subscriptions SET next_due_date = ? WHERE id = ?', addMonths(sub.next_due_date, sub.billing_cycle), sub.id);
  return id;
}

app.post('/api/subscriptions/:id/invoice', staffOnly, async (c) => {
  const sub = await first(c.env.DB, 'SELECT * FROM subscriptions WHERE id = ?', c.req.param('id'));
  if (!sub) fail(404, 'Subscription not found.');
  if (sub.status !== 'active') fail(400, 'Only active subscriptions can be billed.');
  return c.json({ id: await invoiceSubscription(c.env.DB, sub, c.get('user').id) });
});

app.post('/api/subscriptions/bill-due', staffOnly, async (c) => {
  const due = await all(c.env.DB, "SELECT * FROM subscriptions WHERE status = 'active' AND next_due_date <= ?", today());
  const ids = [];
  for (const sub of due) ids.push(await invoiceSubscription(c.env.DB, sub, c.get('user').id));
  return c.json({ created: ids.length, ids });
});

app.get('/api/subscriptions/:id/invoices', staffOnly, async (c) => c.json((await all(c.env.DB,
  `${DOC_SELECT} JOIN subscription_invoices si ON si.document_id = d.id WHERE si.subscription_id = ? ORDER BY d.date DESC`,
  c.req.param('id'))).map(decorate)));

// ---------------------------------------------------------------- dashboard
app.get('/api/dashboard', staffOnly, async (c) => {
  const db = c.env.DB;
  const t = today();
  const monthStart = t.slice(0, 8) + '01';
  const sixAgo = addMonths(monthStart, -5);
  const [invoices, orders, inMonth, outMonth, expMonth, subs, leads, tasks, payIn, payOut, exps, renewals, followUps, projects, recentDocs] = await Promise.all([
    all(db, `${DOC_SELECT} WHERE d.type = 'invoice' AND d.status NOT IN ('draft','cancelled')`),
    // Confirmed sale orders not yet invoiced: their balance is still to be collected (an advance may already be in).
    all(db, `${DOC_SELECT} WHERE d.type = 'sale_order' AND d.status = 'confirmed'`),
    first(db, "SELECT COALESCE(SUM(amount),0) v FROM payments WHERE direction='in' AND date >= ?", monthStart),
    first(db, "SELECT COALESCE(SUM(amount),0) v FROM payments WHERE direction='out' AND date >= ?", monthStart),
    first(db, 'SELECT COALESCE(SUM(amount),0) v FROM expenses WHERE date >= ?', monthStart),
    first(db, "SELECT COALESCE(SUM(amount),0) mrr, COUNT(*) n FROM subscriptions WHERE status='active'"),
    all(db, 'SELECT status, COUNT(*) n, COALESCE(SUM(value),0) v, COALESCE(SUM(CASE WHEN updated_at >= ? THEN value END),0) v_month FROM leads GROUP BY status', monthStart),
    first(db, `SELECT SUM(status != 'done') open, SUM(status != 'done' AND due_date < ?) overdue, SUM(status = 'done' AND completed_at >= ?) done_month FROM tasks`, t, monthStart),
    all(db, "SELECT substr(date,1,7) m, SUM(amount) v FROM payments WHERE direction='in' AND date >= ? GROUP BY m", sixAgo),
    all(db, "SELECT substr(date,1,7) m, SUM(amount) v FROM payments WHERE direction='out' AND date >= ? GROUP BY m", sixAgo),
    all(db, 'SELECT substr(date,1,7) m, SUM(amount) v FROM expenses WHERE date >= ? GROUP BY m', sixAgo),
    all(db, `SELECT s.*, cl.name client_name FROM subscriptions s JOIN clients cl ON cl.id = s.client_id
             WHERE s.status = 'active' AND s.next_due_date <= ? ORDER BY s.next_due_date LIMIT 8`, addDays(t, 14)),
    all(db, `SELECT id, name, company, phone, follow_up_date, status FROM leads
             WHERE status NOT IN ('won','lost') AND follow_up_date IS NOT NULL AND follow_up_date <= ? ORDER BY follow_up_date LIMIT 8`, addDays(t, 3)),
    all(db, `${RESOURCES.projects.list} WHERE p.status IN ${ACTIVE_PROJECT} ORDER BY p.end_date LIMIT 6`),
    all(db, `${DOC_SELECT} ORDER BY d.created_at DESC, d.id DESC LIMIT 6`),
  ]);
  const inv = invoices.map(decorate);
  const months = [];
  for (let i = 0; i < 6; i++) {
    const m = addMonths(sixAgo, i).slice(0, 7);
    const get = (arr) => arr.find((r) => r.m === m)?.v || 0;
    months.push({ month: m, income: r2(get(payIn)), outflow: r2(get(payOut) + get(exps)) });
  }
  const openLeads = leads.filter((l) => !['won', 'lost'].includes(l.status));
  return c.json({
    receivable: r2(inv.reduce((s, d) => s + Math.max(0, d.balance), 0) + orders.reduce((s, d) => s + Math.max(0, d.total - d.paid), 0)),
    order_balance: r2(orders.reduce((s, d) => s + Math.max(0, d.total - d.paid), 0)),
    overdue: r2(inv.filter((d) => d.state === 'overdue').reduce((s, d) => s + d.balance, 0)),
    overdue_count: inv.filter((d) => d.state === 'overdue').length,
    collected_month: r2(inMonth.v),
    spent_month: r2(outMonth.v + expMonth.v),
    mrr: r2(subs.mrr), subs_active: subs.n,
    leads_open: openLeads.reduce((s, l) => s + l.n, 0),
    pipeline_value: r2(openLeads.reduce((s, l) => s + l.v, 0)),
    won_month: r2(leads.find((l) => l.status === 'won')?.v_month || 0),
    lead_funnel: leads,
    tasks_open: tasks.open || 0, tasks_overdue: tasks.overdue || 0, tasks_done_month: tasks.done_month || 0,
    months, renewals, followUps, projects, recentDocs: recentDocs.map(decorate),
  });
});

// ---------------------------------------------------------------- demo data (admin)
app.get('/api/admin/demo', adminOnly, async (c) => c.json(await demoCounts(c.env.DB)));
app.post('/api/admin/demo/load', adminOnly, async (c) => { await seedBasics(c.env.DB); await loadDemo(c.env.DB); return c.json(await demoCounts(c.env.DB)); });
app.post('/api/admin/demo/clear', adminOnly, async (c) => { await clearDemo(c.env.DB); return c.json(await demoCounts(c.env.DB)); });

// ---------------------------------------------------------------- client portal
app.get('/api/portal', requireRole('client'), async (c) => {
  const db = c.env.DB;
  const u = c.get('user');
  const s = await getSettings(db);
  if (!s.portal.enabled || !(await clientHasActiveProject(db, u.client_id))) fail(403, 'Your portal opens while you have an active project with us.');
  const [client, projects, tasks, documents, payments, subscriptions] = await Promise.all([
    first(db, 'SELECT id, name, contact_person, phone, email, city FROM clients WHERE id = ?', u.client_id),
    all(db, `${RESOURCES.projects.list} WHERE p.client_id = ? AND p.status != 'cancelled' ORDER BY p.start_date`, u.client_id),
    s.portal.show_tasks ? all(db, `SELECT t.id, t.title, t.description, t.project_id, t.status, t.start_date, t.due_date, t.progress, t.completed_at
      FROM tasks t JOIN projects p ON p.id = t.project_id WHERE p.client_id = ? AND t.client_visible = 1 ORDER BY t.start_date, t.sort`, u.client_id) : [],
    s.portal.show_documents ? all(db, `${DOC_SELECT} WHERE d.client_id = ? AND d.status != 'draft' ORDER BY d.date DESC`, u.client_id) : [],
    all(db, "SELECT id, number, date, amount, mode, share_token FROM payments WHERE client_id = ? AND direction = 'in' ORDER BY date DESC", u.client_id),
    all(db, "SELECT id, name, amount, billing_cycle, next_due_date, status FROM subscriptions WHERE client_id = ? AND status != 'cancelled'", u.client_id),
  ]);
  // The workflow stages are for the studio, not the client.
  return c.json({ client, projects: projects.map(({ stage, stage_log, build_steps, ...p }) => p), tasks, documents: documents.map(decorate), payments, subscriptions,
    business: { name: s.business.name, phone: s.business.phone, email: s.business.email, website: s.business.website } });
});

// ---------------------------------------------------------------- public share links
function publicSettings(s) {
  return { business: s.business, gst: s.gst, bank: s.bank };
}
// Only what is printed on the document. Internal notes and other links stay private.
const publicClient = (cl) => cl && {
  name: cl.name, contact_person: cl.contact_person, phone: cl.phone, email: cl.email, address: cl.address,
  city: cl.city, state: cl.state, pincode: cl.pincode, gstin: cl.gstin,
};
const TOKEN_RE = /^[0-9a-f]{32}$/;

app.get('/api/public/documents/:token', async (c) => {
  if (!TOKEN_RE.test(c.req.param('token'))) fail(404, 'This document is not available.');
  const d = await fullDoc(c.env.DB, 'd.share_token = ?', c.req.param('token'));
  if (!d || d.status === 'draft') fail(404, 'This document is not available.');
  const { created_by, source, children, is_demo, ...rest } = d;
  const doc = { ...rest, source: source && { number: source.number }, client: publicClient(d.client), payments: d.payments.map(({ share_token, ...p }) => p) };
  return c.json({ doc, settings: publicSettings(await getSettings(c.env.DB)) });
});

app.get('/api/public/receipts/:token', async (c) => {
  if (!TOKEN_RE.test(c.req.param('token'))) fail(404, 'This receipt is not available.');
  const p = await first(c.env.DB, `${PAY_SELECT} WHERE p.share_token = ? AND p.direction = 'in'`, c.req.param('token'));
  if (!p) fail(404, 'This receipt is not available.');
  const client = p.client_id ? await first(c.env.DB, 'SELECT * FROM clients WHERE id = ?', p.client_id) : null;
  const { notes, category_name, category_color, expense_id, is_demo, ...pay } = parseExtra(p);
  return c.json({ payment: { ...pay, client: publicClient(client) }, settings: publicSettings(await getSettings(c.env.DB)) });
});

registerSending(app, { staffOnly, fail });
registerBackup(app, { adminOnly, fail });
registerCrm(app, { staffOnly, adminOnly, fail });
registerCommitments(app, { staffOnly, fail });
registerProjects(app, { staffOnly, fail, DOC_SELECT, PAY_SELECT, EXPENSE_SELECT: RESOURCES.expenses.list, decorate, parseExtra });

app.all('/api/*', (c) => c.json({ error: 'Not found.' }, 404));

export default {
  fetch: app.fetch,
  // Optional daily job (see wrangler.jsonc "triggers"): drafts invoices for subscriptions that are due.
  async scheduled(event, env) {
    if (event.cron === MINUTE_CRON) {
      await sendReminders(env.DB).catch((e) => console.error('Reminders failed:', e.message));
      // Once an hour, at quarter past: pull new rows from the linked Google lead sheet.
      if (new Date(event.scheduledTime).getUTCMinutes() !== 15) return;
      const s = await getSettings(env.DB);
      if (s.crm.sheet_url && s.crm.sheet_auto) await syncSheet(env.DB).catch((e) => console.error('Sheet sync failed:', e.message));
      await run(env.DB, "DELETE FROM capture_hits WHERE at < datetime('now', '-1 day')");
      return;
    }
    // 2:00 AM IST: automatic Google Drive backup, every day, whenever Drive is connected. No switch to remember.
    if (event.cron === BACKUP_CRON) {
      const st = await first(env.DB, 'SELECT refresh_token FROM backup_state WHERE id = 1');
      if (st?.refresh_token) await runBackup(env).catch((e) => console.error('Backup failed:', e.message));
      return;
    }
    await run(env.DB, "DELETE FROM sessions WHERE expires_at < ?", new Date().toISOString());
    await run(env.DB, "DELETE FROM login_attempts WHERE at < datetime('now', '-1 day')");
    await run(env.DB, "DELETE FROM push_alerts WHERE created_at < datetime('now', '-3 days')").catch((e) => console.error(e.message));
    const s = await getSettings(env.DB);
    if (s.automation.auto_draft_subscriptions) {
      const due = await all(env.DB, "SELECT * FROM subscriptions WHERE status = 'active' AND next_due_date <= ?", today());
      for (const sub of due) await invoiceSubscription(env.DB, sub, null);
    }

  },
};
