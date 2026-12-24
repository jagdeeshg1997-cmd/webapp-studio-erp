// CRM: stage changes, tele-calling, assignment, and lead capture (website forms, spreadsheets, Google Sheet, API).
import { all, first, run, today, getSettings } from './db.js';
import { randomToken, sha256 } from './auth.js';
import { bookFromCall } from './commitments.js';
import { startProject } from './handover.js';
import { rowToLead, phoneKey, parseTable, sheetCsvUrl } from '../shared/leadmap.js';

export const LEAD_STAGES = ['new', 'contacted', 'discovery', 'qualified', 'demo', 'proposal', 'concept', 'negotiation', 'won', 'lost'];
export const OPEN_STAGES = LEAD_STAGES.filter((s) => !['won', 'lost'].includes(s));
const STAGE_NAMES = {
  prospect: 'New lead', new: 'Enquiry', contacted: 'Contacted', discovery: 'Discovery call', qualified: 'Qualified', demo: 'Demo',
  proposal: 'Proposal sent', concept: 'Concept & design', negotiation: 'Negotiation & finalisation', won: 'Won', lost: 'Lost',
};
export const stageName = (s) => STAGE_NAMES[s] || s;

export const CALL_OUTCOMES = {
  interested: 'Connected: interested',
  callback: 'Connected: call back later',
  meeting: 'Connected: meeting / demo booked',
  no_answer: 'No answer / busy',
  unreachable: 'Switched off / not reachable',
  not_interested: 'Not interested',
  wrong_number: 'Wrong / invalid number',
};
const CONNECTED = ['interested', 'callback', 'meeting', 'not_interested'];

const nowSql = () => new Date().toISOString().replace('T', ' ').slice(0, 19);
const addDaysIso = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
// Start of today in IST, as a UTC "YYYY-MM-DD HH:MM:SS" string (activities are stored in UTC).
const istDayStartUtc = () => new Date(Date.parse(`${today()}T00:00:00+05:30`)).toISOString().replace('T', ' ').slice(0, 19);

async function sourceId(db, name) {
  if (!name) return null;
  const n = String(name).trim().slice(0, 60);
  const hit = await first(db, "SELECT id FROM categories WHERE module = 'lead_source' AND name = ? COLLATE NOCASE", n);
  if (hit) return hit.id;
  const r = await run(db, "INSERT INTO categories (module, name, color) VALUES ('lead_source', ?, '#64748B')", n);
  return r.meta.last_row_id;
}

async function staffPool(db, ids) {
  const users = await all(db, "SELECT id, name FROM users WHERE active = 1 AND role IN ('admin','staff') ORDER BY id");
  const pool = ids?.length ? users.filter((u) => ids.map(Number).includes(u.id)) : users;
  return pool.length ? pool : users;
}

/** Works out who a captured lead goes to. mode: '' | 'round_robin' | user id. */
export async function makeAssigner(db, mode, poolIds) {
  if (!mode) return async () => null;
  if (mode !== 'round_robin') {
    const u = await first(db, "SELECT id FROM users WHERE id = ? AND active = 1 AND role IN ('admin','staff')", Number(mode));
    return async () => u?.id ?? null;
  }
  const pool = await staffPool(db, poolIds);
  const st = await first(db, 'SELECT rr_last_user FROM crm_state WHERE id = 1');
  let idx = pool.findIndex((u) => u.id === st?.rr_last_user);
  return async () => {
    if (!pool.length) return null;
    idx = (idx + 1) % pool.length;
    await run(db, 'UPDATE crm_state SET rr_last_user = ? WHERE id = 1', pool[idx].id);
    return pool[idx].id;
  };
}

async function findDuplicate(db, lead, openOnly) {
  const pk = phoneKey(lead.phone);
  const where = openOnly ? "AND status NOT IN ('won','lost')" : '';
  if (pk) {
    const hit = await first(db, `SELECT id, status FROM leads WHERE replace(replace(replace(replace(replace(phone,' ',''),'-',''),'+',''),'(',''),')','') LIKE ? ${where} ORDER BY id DESC LIMIT 1`, `%${pk}`);
    if (hit) return hit;
  }
  if (lead.email) return first(db, `SELECT id, status FROM leads WHERE email = ? COLLATE NOCASE ${where} ORDER BY id DESC LIMIT 1`, lead.email);
  return null;
}

/**
 * Adds one captured lead. channel: website | sheet | import | api.
 * Website: a repeat enquiry from someone with an open lead is added to that lead's history (and it is pulled to today).
 * Sheet / import / API: a phone or email already in the CRM is skipped, so the same sheet can be synced again safely.
 */
export async function captureLead(db, raw, { channel, defaultSource, assign, userId, label, leadType }) {
  const lead = rowToLead(raw);
  if (!lead) return { skipped: true };
  const t = today();
  const dup = await findDuplicate(db, lead, channel === 'website');
  if (dup) {
    if (channel === 'website') {
      await run(db, "UPDATE leads SET follow_up_date = ?, updated_at = ? WHERE id = ?", t, nowSql(), dup.id);
      await run(db, "INSERT INTO lead_activities (lead_id, kind, body) VALUES (?, 'note', ?)", dup.id,
        `Enquired again via ${label || 'the website'}.${lead.service_interest ? ` Interested in ${lead.service_interest}.` : ''}${lead.notes ? `\n${lead.notes}` : ''}`.slice(0, 4000));
    }
    return { duplicate: true, id: dup.id };
  }
  const owner = await assign();
  const src = await sourceId(db, lead.source || defaultSource);
  const r = await run(db, `INSERT INTO leads (name, company, phone, email, city, source_id, service_interest, status, value, priority,
      follow_up_date, owner_id, notes, channel, stage_changed_at, lead_type) VALUES (?, ?, ?, ?, ?, ?, ?, 'new', ?, ?, ?, ?, ?, ?, ?, ?)`,
    lead.name, lead.company && lead.company !== lead.name ? lead.company : null, lead.phone || null, lead.email || null, lead.city || null, src,
    lead.service_interest || null, lead.value || 0, lead.priority || (channel === 'website' ? 'hot' : 'warm'), t, owner, lead.notes || null, channel, nowSql(),
    leadType || (channel === 'website' ? 'enquiry' : 'prospect'));
  const id = r.meta.last_row_id;
  const who = owner ? (await first(db, 'SELECT name FROM users WHERE id = ?', owner))?.name : null;
  await run(db, "INSERT INTO lead_activities (lead_id, kind, body, user_id) VALUES (?, 'status', ?, ?)", id,
    `${(leadType || (channel === 'website' ? 'enquiry' : 'prospect')) === 'prospect' ? 'New lead' : 'Enquiry'} added via ${label || channel}${who ? `, assigned to ${who}` : ''}.`, userId || null);
  return { added: true, id };
}

async function importRows(db, rows, opts) {
  const res = { added: 0, duplicates: 0, skipped: 0 };
  const assign = await makeAssigner(db, opts.assignMode, opts.pool);
  for (const row of rows.slice(0, 2000)) {
    const r = await captureLead(db, row, { ...opts, assign });
    if (r.added) res.added++; else if (r.duplicate) res.duplicates++; else res.skipped++;
  }
  await run(db, 'INSERT INTO lead_imports (channel, label, added, duplicates, skipped, user_id) VALUES (?, ?, ?, ?, ?, ?)',
    opts.channel, opts.label || null, res.added, res.duplicates, res.skipped, opts.userId || null);
  return res;
}

export async function syncSheet(db) {
  const s = await getSettings(db);
  const url = sheetCsvUrl(s.crm.sheet_url);
  if (!url) return { error: 'Add a Google Sheet link first.' };
  let text;
  try {
    const res = await fetch(url, { redirect: 'follow', headers: { accept: 'text/csv' } });
    text = await res.text();
    if (!res.ok || /^\s*<(!doctype|html)/i.test(text)) throw new Error('not shared');
  } catch {
    const out = { error: 'Could not read the sheet. In Google Sheets, click Share and set "Anyone with the link" to Viewer.' };
    await run(db, 'UPDATE crm_state SET sheet_synced_at = ?, sheet_result = ? WHERE id = 1', nowSql(), JSON.stringify(out));
    return out;
  }
  const res = await importRows(db, parseTable(text), { channel: 'sheet', defaultSource: 'Lead sheet', label: 'the lead sheet', assignMode: s.crm.assign, pool: s.crm.assign_pool });
  await run(db, 'UPDATE crm_state SET sheet_synced_at = ?, sheet_result = ? WHERE id = 1', nowSql(), JSON.stringify(res));
  return res;
}

const originList = (s) => String(s.crm.website_origins || '').split(/[\s,]+/).map((o) => o.trim().replace(/\/+$/, '').toLowerCase()).filter(Boolean);

export function registerCrm(app, { staffOnly, adminOnly, fail }) {
  // ------------------------------------------------ public capture (website forms, the AI agent, scripts)
  const cors = async (c) => {
    const origin = (c.req.header('origin') || '').toLowerCase();
    const s = await getSettings(c.env.DB);
    return origin && originList(s).includes(origin) ? origin : null;
  };
  app.options('/api/public/leads', async (c) => {
    const o = await cors(c);
    if (!o) return c.body(null, 403);
    return c.body(null, 204, { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' });
  });

  app.post('/api/public/leads', async (c) => {
    const db = c.env.DB;
    const key = c.req.header('x-api-key') || '';
    let viaKey = false;
    if (key) {
      const st = await first(db, 'SELECT api_key_hash FROM crm_state WHERE id = 1');
      viaKey = !!st?.api_key_hash && st.api_key_hash === (await sha256(key));
      if (!viaKey) return c.json({ error: 'Invalid API key.' }, 401);
    }
    const origin = viaKey ? null : await cors(c);
    const headers = origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {};
    if (!viaKey && !origin) return c.json({ error: 'This website is not allowed to send leads.' }, 403);

    // Body: JSON (also when sent as text/plain to skip the CORS pre-flight) or a normal HTML form post.
    const ct = c.req.header('content-type') || '';
    let body;
    try {
      if (ct.includes('form')) body = Object.fromEntries([...(await c.req.formData()).entries()].filter(([, v]) => typeof v === 'string'));
      else body = JSON.parse((await c.req.text()) || '{}');
    } catch { return c.json({ error: 'The request was not valid.' }, 400, headers); }
    if (!body || typeof body !== 'object') return c.json({ error: 'The request was not valid.' }, 400, headers);

    const s = await getSettings(db);
    if (viaKey) {
      const rows = Array.isArray(body) ? body : Array.isArray(body.leads) ? body.leads : [body];
      if (rows.length > 500) return c.json({ error: 'Send at most 500 leads per request.' }, 400);
      const res = await importRows(db, rows, { channel: 'api', defaultSource: body.source_name || 'AI lead agent', label: 'the lead API', assignMode: s.crm.assign, pool: s.crm.assign_pool,
        leadType: body.lead_type === 'enquiry' ? 'enquiry' : 'prospect' });
      return c.json(res);
    }

    // Website: honeypot, size and rate limits.
    if (body._honey || body.website_url) return c.json({ ok: true }, 200, headers);
    if (JSON.stringify(body).length > 20000) return c.json({ error: 'Too long.' }, 413, headers);
    const ip = c.req.header('cf-connecting-ip') || 'unknown';
    const hits = await first(db, "SELECT COUNT(*) n FROM capture_hits WHERE ip = ? AND at > datetime('now', '-10 minutes')", ip);
    if (hits.n >= 8) return c.json({ error: 'Too many enquiries. Please try again in a few minutes.' }, 429, headers);
    await run(db, 'INSERT INTO capture_hits (ip) VALUES (?)', ip);
    const form = body._form ? String(body._form).slice(0, 60) : '';
    const { _form, _page, ...fields } = body;
    if (_page) fields['Page'] = String(_page).slice(0, 200);
    const assign = await makeAssigner(db, s.crm.assign, s.crm.assign_pool);
    const r = await captureLead(db, fields, { channel: 'website', defaultSource: 'Website', assign, label: form ? `the website (${form})` : 'the website' });
    if (r.skipped) return c.json({ error: 'Please include a phone number or email.' }, 400, headers);
    return c.json({ ok: true }, 200, headers);
  });

  // ------------------------------------------------ stage, assignment, calls
  app.post('/api/leads/:id/stage', staffOnly, async (c) => {
    const db = c.env.DB;
    const { status: target, lost_reason, note } = await c.req.json();
    // "prospect" is the New lead column (stage New, lead type prospect). "new" is the Enquiry column.
    if (target !== 'prospect' && !LEAD_STAGES.includes(target)) fail(400, 'Unknown stage.');
    const status = target === 'prospect' ? 'new' : target;
    const lead = await first(db, 'SELECT * FROM leads WHERE id = ?', c.req.param('id'));
    if (!lead) fail(404, 'Lead not found.');
    const type = target === 'prospect' ? 'prospect' : target === 'new' ? 'enquiry' : lead.lead_type;
    const from = lead.status === 'new' && lead.lead_type === 'prospect' ? 'prospect' : lead.status;
    if (from === target) return c.json({ ok: true });
    await run(db, 'UPDATE leads SET status = ?, lead_type = ?, lost_reason = ?, stage_changed_at = ?, updated_at = ? WHERE id = ?',
      status, type, status === 'lost' ? (String(lost_reason || '').slice(0, 200) || null) : null, nowSql(), nowSql(), lead.id);
    await run(db, "INSERT INTO lead_activities (lead_id, kind, body, user_id, is_demo) VALUES (?, 'status', ?, ?, ?)", lead.id,
      `${stageName(from)} → ${stageName(target)}${status === 'lost' && lost_reason ? ` (${String(lost_reason).slice(0, 200)})` : ''}${note ? `. ${String(note).slice(0, 1000)}` : ''}`,
      c.get('user').id, lead.is_demo);
    const project_id = status === 'won' ? await startProject(db, lead.id, c.get('user').id) : null;
    return c.json({ ok: true, project_id });
  });

  app.post('/api/leads/:id/assign', staffOnly, async (c) => {
    const db = c.env.DB;
    const { owner_id } = await c.req.json();
    const lead = await first(db, 'SELECT * FROM leads WHERE id = ?', c.req.param('id'));
    if (!lead) fail(404, 'Lead not found.');
    let who = null;
    if (owner_id) {
      who = await first(db, "SELECT id, name FROM users WHERE id = ? AND active = 1 AND role IN ('admin','staff')", owner_id);
      if (!who) fail(400, 'Choose an active team member.');
    }
    if ((lead.owner_id || null) === (who?.id || null)) return c.json({ ok: true });
    await run(db, 'UPDATE leads SET owner_id = ?, updated_at = ? WHERE id = ?', who?.id || null, nowSql(), lead.id);
    await run(db, "INSERT INTO lead_activities (lead_id, kind, body, user_id, is_demo) VALUES (?, 'assign', ?, ?, ?)", lead.id,
      who ? `Assigned to ${who.name} for follow-up (at ${stageName(lead.status)})` : 'Unassigned', c.get('user').id, lead.is_demo);
    return c.json({ ok: true });
  });

  app.post('/api/leads/:id/call', staffOnly, async (c) => {
    const db = c.env.DB;
    const b = await c.req.json();
    if (!CALL_OUTCOMES[b.outcome]) fail(400, 'Choose how the call went.');
    const lead = await first(db, 'SELECT * FROM leads WHERE id = ?', c.req.param('id'));
    if (!lead) fail(404, 'Lead not found.');
    const t = today();
    let status = LEAD_STAGES.includes(b.status) ? b.status : lead.status;
    if (status === 'new' && CONNECTED.includes(b.outcome)) status = 'contacted';
    let lostReason = null;
    if (b.outcome === 'not_interested' || b.outcome === 'wrong_number') { status = 'lost'; lostReason = b.lost_reason || CALL_OUTCOMES[b.outcome]; }
    let follow = b.follow_up_date || null;
    if (!follow && status !== 'lost' && status !== 'won') follow = addDaysIso(t, b.outcome === 'no_answer' || b.outcome === 'unreachable' ? 1 : 2);
    const priority = ['hot', 'warm', 'cold'].includes(b.priority) ? b.priority : lead.priority;
    const now = nowSql();
    await run(db, `UPDATE leads SET status = ?, follow_up_date = ?, follow_up_time = ?, priority = ?, last_call_at = ?, last_call_outcome = ?,
        call_attempts = call_attempts + 1, lost_reason = ?, stage_changed_at = CASE WHEN status != ? THEN ? ELSE stage_changed_at END, updated_at = ? WHERE id = ?`,
      status, status === 'lost' || status === 'won' ? null : follow, b.follow_up_time || null, priority, now, b.outcome,
      status === 'lost' ? lostReason : null, status, now, now, lead.id);
    const parts = [CALL_OUTCOMES[b.outcome]];
    if (b.notes) parts.push(String(b.notes).slice(0, 2000));
    if (status !== lead.status) parts.push(`Stage: ${stageName(lead.status)} → ${stageName(status)}`);
    if (follow && status !== 'lost' && status !== 'won') parts.push(`Next follow-up ${follow}${b.follow_up_time ? ` ${b.follow_up_time}` : ''}`);
    await run(db, "INSERT INTO lead_activities (lead_id, kind, body, user_id, is_demo, outcome) VALUES (?, 'call', ?, ?, ?, ?)",
      lead.id, parts.join('. '), c.get('user').id, lead.is_demo, b.outcome);
    if (b.outcome === 'meeting' && b.follow_up_date && !['won', 'lost'].includes(status)) await bookFromCall(db, lead, { date: b.follow_up_date, time: b.follow_up_time, notes: b.notes }, c.get('user').id);
    const project_id = status === 'won' && lead.status !== 'won' ? await startProject(db, lead.id, c.get('user').id) : null;
    return c.json({ ok: true, status, project_id });
  });

  // ------------------------------------------------ numbers for the tele-calling desk and conversion report
  app.get('/api/crm/stats', staffOnly, async (c) => {
    const db = c.env.DB;
    const dayStart = istDayStartUtc();
    const monthStart = new Date(Date.parse(`${today().slice(0, 8)}01T00:00:00+05:30`)).toISOString().replace('T', ' ').slice(0, 19);
    const [calls, perUser, bySource, byStage, conv, lost, byType, imports] = await Promise.all([
      all(db, `SELECT user_id, COUNT(*) n, SUM(outcome IN ('interested','callback','meeting','not_interested')) connected
               FROM lead_activities WHERE kind = 'call' AND created_at >= ? GROUP BY user_id`, dayStart),
      all(db, `SELECT u.id, u.name,
                 (SELECT COUNT(*) FROM leads l WHERE l.owner_id = u.id AND l.status NOT IN ('won','lost')) open,
                 (SELECT COUNT(*) FROM leads l WHERE l.owner_id = u.id AND l.status NOT IN ('won','lost') AND l.follow_up_date <= ?) due,
                 (SELECT COUNT(*) FROM lead_activities a WHERE a.user_id = u.id AND a.kind = 'call' AND a.created_at >= ?) calls_month,
                 (SELECT COUNT(*) FROM leads l WHERE l.owner_id = u.id AND l.status = 'won' AND l.stage_changed_at >= ?) won_month,
                 (SELECT COALESCE(SUM(value),0) FROM leads l WHERE l.owner_id = u.id AND l.status = 'won' AND l.stage_changed_at >= ?) won_value
               FROM users u WHERE u.active = 1 AND u.role IN ('admin','staff') ORDER BY u.name`, today(), monthStart, monthStart, monthStart),
      all(db, `SELECT COALESCE(cat.name, 'Unknown') source, COUNT(*) n, SUM(l.status = 'won') won, SUM(l.status = 'lost') lost,
                 COALESCE(SUM(CASE WHEN l.status = 'won' THEN l.value END),0) won_value
               FROM leads l LEFT JOIN categories cat ON cat.id = l.source_id GROUP BY source ORDER BY n DESC`),
      all(db, 'SELECT status, COUNT(*) n, COALESCE(SUM(value),0) v FROM leads GROUP BY status'),
      first(db, `SELECT COUNT(*) n, AVG(julianday(stage_changed_at) - julianday(created_at)) days FROM leads WHERE status = 'won' AND stage_changed_at IS NOT NULL`),
      all(db, "SELECT COALESCE(lost_reason, 'Not recorded') reason, COUNT(*) n FROM leads WHERE status = 'lost' GROUP BY reason ORDER BY n DESC LIMIT 8"),
      all(db, "SELECT lead_type, COUNT(*) n, SUM(status = 'won') won, SUM(status = 'lost') lost FROM leads GROUP BY lead_type"),
      all(db, 'SELECT i.*, u.name user_name FROM lead_imports i LEFT JOIN users u ON u.id = i.user_id ORDER BY i.id DESC LIMIT 5'),
    ]);
    return c.json({ calls_today: calls, team: perUser, by_source: bySource, by_stage: byStage,
      avg_days_to_win: conv?.days != null ? Math.round(conv.days * 10) / 10 : null, lost_reasons: lost, by_type: byType, imports, outcomes: CALL_OUTCOMES });
  });

  // ------------------------------------------------ spreadsheet import (Excel / CSV / pasted rows)
  app.post('/api/leads/import', staffOnly, async (c) => {
    const b = await c.req.json();
    if (!Array.isArray(b.rows) || !b.rows.length) fail(400, 'No rows to import.');
    if (b.rows.length > 2000) fail(400, 'Import at most 2,000 rows at a time.');
    const res = await importRows(c.env.DB, b.rows, { channel: 'import', defaultSource: b.source || 'Lead sheet', label: String(b.label || 'a spreadsheet import').slice(0, 80),
      assignMode: b.assign ?? '', pool: b.pool || [], userId: c.get('user').id, leadType: b.lead_type === 'enquiry' ? 'enquiry' : 'prospect' });
    return c.json(res);
  });

  // ------------------------------------------------ admin: Google Sheet link and API key
  app.get('/api/crm/capture', adminOnly, async (c) => {
    const st = await first(c.env.DB, 'SELECT api_key_hint, sheet_synced_at, sheet_result FROM crm_state WHERE id = 1');
    return c.json({ api_key_hint: st?.api_key_hint || null, sheet_synced_at: st?.sheet_synced_at || null,
      sheet_result: st?.sheet_result ? JSON.parse(st.sheet_result) : null });
  });
  app.post('/api/crm/sheet/sync', staffOnly, async (c) => {
    const r = await syncSheet(c.env.DB);
    if (r.error) fail(400, r.error);
    return c.json(r);
  });
  app.post('/api/crm/api-key', adminOnly, async (c) => {
    const key = `wsk_${randomToken(24)}`;
    await run(c.env.DB, 'UPDATE crm_state SET api_key_hash = ?, api_key_hint = ? WHERE id = 1', await sha256(key), `${key.slice(0, 8)}…${key.slice(-4)}`);
    return c.json({ key });
  });
  app.delete('/api/crm/api-key', adminOnly, async (c) => {
    await run(c.env.DB, 'UPDATE crm_state SET api_key_hash = NULL, api_key_hint = NULL WHERE id = 1');
    return c.json({ ok: true });
  });
}
