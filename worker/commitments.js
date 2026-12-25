// Commitments calendar: what was promised to a client or lead, when, and the reminders that stop it being missed.
import { all, first, run, addDays } from './db.js';
import { notify, pushKeys, validEndpoint } from './push.js';

export const KINDS = { demo: 'Demo', meeting: 'Meeting', call: 'Call back', quotation: 'Send quotation', delivery: 'Delivery', payment: 'Payment', other: 'Other' };
const REMIND = [0, 10, 30, 60, 180, 1440];
const DIGEST_AT = '08:30';

const nowSql = () => new Date().toISOString().replace('T', ' ').slice(0, 19);
const istNow = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 16).replace('T', ' ');
const plus = (stamp, min) => new Date(Date.parse(`${stamp.replace(' ', 'T')}:00Z`) + min * 60000).toISOString().slice(0, 16).replace('T', ' ');
const validDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && addDays(d, 0) === d;
const validTime = (t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t || '');
const time12 = (t) => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const dayText = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const whenText = (c) => `${dayText(c.date)}${c.time ? `, ${time12(c.time)}` : ''}`;

/**
 * When to remind. With a time: before it (as chosen) and again 30 minutes after it if still open.
 * Without a time: the morning summary covers the day itself, plus the day before if chosen, and 5 PM if still open.
 */
export function plan({ date, time, remind_before }, now = istNow()) {
  if (time) {
    const due = `${date} ${time}`;
    if (due <= now) return { remind_at: null, nudge_at: null };
    let at = plus(due, -remind_before);
    if (at <= now) at = remind_before > 30 && plus(due, -30) > now ? plus(due, -30) : due;
    return { remind_at: at, nudge_at: plus(due, 30) };
  }
  const before = `${addDays(date, -1)} 10:00`;
  const evening = `${date} 17:00`;
  return { remind_at: remind_before >= 1440 && before > now ? before : null, nudge_at: evening > now ? evening : null };
}

const SELECT = `SELECT c.*, u.name owner_name, cl.name client_name, l.name lead_name, l.company lead_company, l.status lead_status,
    COALESCE(cl.phone, l.phone, c.phone) call_phone
  FROM commitments c LEFT JOIN users u ON u.id = c.owner_id LEFT JOIN clients cl ON cl.id = c.client_id LEFT JOIN leads l ON l.id = c.lead_id`;

const decorate = (now) => (c) => {
  const late = c.status === 'open' && (c.time ? `${c.date} ${c.time}` : `${c.date} 23:59`) < now;
  return { ...c, late, remind_now: c.status === 'open' && !!c.time && c.date === now.slice(0, 10) && plus(`${c.date} ${c.time}`, -Math.min(c.remind_before, 60)) <= now };
};

async function log(db, c, text, userId) {
  if (!c.lead_id) return;
  await run(db, "INSERT INTO lead_activities (lead_id, kind, body, user_id, is_demo) VALUES (?, 'meeting', ?, ?, ?)", c.lead_id, text, userId || null, c.is_demo);
}

async function insert(db, row, userId) {
  const full = { ...row, ...plan(row), created_by: userId || null };
  const keys = Object.keys(full);
  const r = await run(db, `INSERT INTO commitments (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, ...keys.map((k) => full[k]));
  await log(db, full, `Commitment added: ${full.title}, ${whenText(full)}`, userId);
  return r.meta.last_row_id;
}

/** A call logged as "meeting / demo booked" goes on the calendar by itself. An open demo for that lead is moved, not doubled. */
export async function bookFromCall(db, lead, { date, time, notes }, userId) {
  if (!validDate(date)) return;
  const t = validTime(time) ? time : null;
  const old = await first(db, "SELECT * FROM commitments WHERE lead_id = ? AND kind = 'demo' AND status = 'open' ORDER BY id DESC LIMIT 1", lead.id);
  if (old) {
    if (old.date === date && old.time === t) return;
    const p = plan({ date, time: t, remind_before: old.remind_before });
    await run(db, 'UPDATE commitments SET date = ?, time = ?, moved_count = moved_count + 1, remind_at = ?, nudge_at = ? WHERE id = ?', date, t, p.remind_at, p.nudge_at, old.id);
    return;
  }
  await insert(db, { kind: 'demo', title: 'Meeting / demo', contact: lead.company || lead.name, lead_id: lead.id, client_id: lead.client_id || null, date, time: t,
    remind_before: 60, owner_id: lead.owner_id || userId, notes: notes ? String(notes).slice(0, 2000) : null, is_demo: lead.is_demo }, userId);
}

export function registerCommitments(app, { staffOnly, fail }) {
  const clean = async (db, b, user, old) => {
    const v = { ...(old || { kind: 'other', remind_before: 60, owner_id: user.id }), ...b };
    const kind = KINDS[v.kind] ? v.kind : 'other';
    if (!validDate(v.date)) fail(400, 'Choose a date.');
    if (v.time && !validTime(v.time)) fail(400, 'Choose a valid time.');
    const client = v.client_id ? await first(db, 'SELECT id, name, is_demo FROM clients WHERE id = ?', v.client_id) : null;
    const lead = !client && v.lead_id ? await first(db, 'SELECT id, name, company, is_demo FROM leads WHERE id = ?', v.lead_id) : null;
    // A lead that became a client keeps its lead link, so the history still shows on the lead.
    const keepLead = client && old?.lead_id && Number(v.lead_id) === old.lead_id ? old.lead_id : null;
    const owner = v.owner_id ? await first(db, "SELECT id FROM users WHERE id = ? AND active = 1 AND role IN ('admin','staff')", v.owner_id) : null;
    const project = v.project_id ? await first(db, 'SELECT id, client_id FROM projects WHERE id = ?', v.project_id) : null;
    const title = String(v.title || '').trim().slice(0, 200) || (kind === 'other' ? '' : KINDS[kind]);
    if (!title) fail(400, 'Write what was promised.');
    return {
      kind, title,
      contact: client?.name || lead?.company || lead?.name || (String(v.contact || '').trim().slice(0, 120) || null),
      phone: client || lead ? null : (String(v.phone || '').trim().slice(0, 30) || null),
      client_id: client?.id || null, lead_id: lead?.id || keepLead,
      project_id: project && (!project.client_id || project.client_id === client?.id) ? project.id : null,
      date: v.date, time: v.time || null,
      remind_before: REMIND.includes(Number(v.remind_before)) ? Number(v.remind_before) : 60,
      owner_id: owner?.id || null, notes: String(v.notes || '').trim().slice(0, 4000) || null,
      is_demo: client?.is_demo || lead?.is_demo ? 1 : 0,
    };
  };
  const load = async (c) => {
    const row = await first(c.env.DB, 'SELECT * FROM commitments WHERE id = ?', c.req.param('id'));
    if (!row) fail(404, 'This commitment was not found. It may have been deleted.');
    return row;
  };
  const one = async (db, id) => decorate(istNow())(await first(db, `${SELECT} WHERE c.id = ?`, id));

  app.get('/api/commitments', staffOnly, async (c) => {
    const only = c.req.query('open') ? "WHERE c.status = 'open'" : '';
    return c.json((await all(c.env.DB, `${SELECT} ${only} ORDER BY c.date, c.time IS NULL, c.time, c.id`)).map(decorate(istNow())));
  });

  app.post('/api/commitments', staffOnly, async (c) => {
    const db = c.env.DB;
    const row = await clean(db, await c.req.json(), c.get('user'), null);
    return c.json(await one(db, await insert(db, row, c.get('user').id)));
  });

  app.put('/api/commitments/:id', staffOnly, async (c) => {
    const db = c.env.DB;
    const old = await load(c);
    const row = await clean(db, await c.req.json(), c.get('user'), old);
    const moved = row.date !== old.date || row.time !== old.time;
    if (moved || row.remind_before !== old.remind_before) Object.assign(row, plan(row));
    if (moved) row.moved_count = old.moved_count + 1;
    const keys = Object.keys(row);
    await run(db, `UPDATE commitments SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...keys.map((k) => row[k]), old.id);
    if (moved) await log(db, row, `Commitment moved: ${row.title}, ${whenText(old)} → ${whenText(row)}`, c.get('user').id);
    return c.json(await one(db, old.id));
  });

  // done | cancelled | open (undo)
  app.post('/api/commitments/:id/status', staffOnly, async (c) => {
    const db = c.env.DB;
    const { status } = await c.req.json();
    if (!['open', 'done', 'cancelled'].includes(status)) fail(400, 'Unknown status.');
    const old = await load(c);
    if (old.status !== status) {
      const p = status === 'open' ? plan(old) : { remind_at: null, nudge_at: null };
      await run(db, 'UPDATE commitments SET status = ?, closed_at = ?, remind_at = ?, nudge_at = ? WHERE id = ?', status, status === 'open' ? null : nowSql(), p.remind_at, p.nudge_at, old.id);
      await log(db, old, `Commitment ${status === 'done' ? 'kept' : status === 'open' ? 'reopened' : 'cancelled'}: ${old.title}`, c.get('user').id);
    }
    return c.json(await one(db, old.id));
  });

  app.post('/api/commitments/:id/snooze', staffOnly, async (c) => {
    const old = await load(c);
    if (old.status !== 'open') fail(400, 'This commitment is already closed.');
    const { minutes } = await c.req.json();
    const m = Math.min(1440, Math.max(5, Number(minutes) || 15));
    await run(c.env.DB, 'UPDATE commitments SET remind_at = ? WHERE id = ?', plus(istNow(), m), old.id);
    return c.json({ ok: true });
  });

  app.delete('/api/commitments/:id', staffOnly, async (c) => {
    await run(c.env.DB, 'DELETE FROM commitments WHERE id = ?', c.req.param('id'));
    return c.json({ ok: true });
  });

  // ------------------------------------------------ notifications on this phone or computer
  app.get('/api/push/key', staffOnly, async (c) => c.json({ key: (await pushKeys(c.env.DB)).public_key }));

  app.post('/api/push/subscribe', staffOnly, async (c) => {
    const db = c.env.DB;
    const { endpoint } = await c.req.json();
    if (!validEndpoint(endpoint)) fail(400, 'This browser cannot receive notifications.');
    const uid = c.get('user').id;
    const last = (await first(db, 'SELECT COALESCE(MAX(id), 0) n FROM push_alerts')).n;
    await run(db, `INSERT INTO push_subscriptions (user_id, endpoint, seen_id) VALUES (?, ?, ?)
      ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, seen_id = excluded.seen_id WHERE user_id != excluded.user_id`, uid, endpoint, last);
    return c.json({ ok: true });
  });

  app.post('/api/push/unsubscribe', staffOnly, async (c) => {
    const { endpoint } = await c.req.json();
    await run(c.env.DB, 'DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?', String(endpoint || ''), c.get('user').id);
    return c.json({ ok: true });
  });

  app.post('/api/push/test', staffOnly, async (c) => {
    const sent = await notify(c.env.DB, c.get('user').id, { title: 'Reminders are on', body: 'You will be reminded here before every commitment.' });
    if (!sent) fail(502, 'The test notification could not be sent. Please try again.');
    return c.json({ sent });
  });

  // Called by the service worker when a push arrives.
  app.post('/api/push/pending', staffOnly, async (c) => {
    const db = c.env.DB;
    const { endpoint } = await c.req.json();
    const sub = await first(db, 'SELECT id, seen_id FROM push_subscriptions WHERE endpoint = ? AND user_id = ?', String(endpoint || ''), c.get('user').id);
    if (!sub) return c.json([]);
    const rows = await all(db, `SELECT id, commitment_id, title, body FROM push_alerts WHERE user_id = ? AND id > ? AND created_at > datetime('now', '-1 day') ORDER BY id DESC LIMIT 5`, c.get('user').id, sub.seen_id);
    if (rows.length) await run(db, 'UPDATE push_subscriptions SET seen_id = ? WHERE id = ?', rows[0].id, sub.id);
    return c.json(rows.reverse());
  });
}

// ---------------------------------------------------------------- every minute
export async function sendReminders(db, now = istNow()) {
  const staff = await all(db, "SELECT id FROM users WHERE active = 1 AND role IN ('admin','staff')");
  // Someone's commitment reminds them; one with no (active) owner reminds everyone.
  const people = (ownerId) => (staff.some((u) => u.id === ownerId) ? [ownerId] : staff.map((u) => u.id));
  const who = (c) => (c.contact ? ` · ${c.contact}` : '');

  const due = await all(db, "SELECT * FROM commitments WHERE status = 'open' AND remind_at IS NOT NULL AND remind_at <= ?", now);
  for (const c of due) {
    // A reminder hours or a day ahead is followed by another one 30 minutes before.
    const last = c.time ? plus(`${c.date} ${c.time}`, -30) : null;
    const next = last && plus(now, 90) <= last ? last : null;
    const claim = await run(db, 'UPDATE commitments SET remind_at = ? WHERE id = ? AND remind_at = ?', next, c.id, c.remind_at);
    if (!claim.meta.changes) continue;
    const day = c.date === now.slice(0, 10) ? 'Today' : c.date === addDays(now.slice(0, 10), 1) ? 'Tomorrow' : dayText(c.date);
    for (const u of people(c.owner_id)) await notify(db, u, { title: `${c.title}${who(c)}`, body: `${day}${c.time ? ` at ${time12(c.time)}` : ''}${c.notes ? `\n${c.notes.slice(0, 120)}` : ''}`, commitmentId: c.id });
  }

  const open = await all(db, "SELECT * FROM commitments WHERE status = 'open' AND nudge_at IS NOT NULL AND nudge_at <= ?", now);
  for (const c of open) {
    const claim = await run(db, 'UPDATE commitments SET nudge_at = NULL WHERE id = ? AND nudge_at = ?', c.id, c.nudge_at);
    if (!claim.meta.changes) continue;
    for (const u of people(c.owner_id)) await notify(db, u, { title: `Still open: ${c.title}${who(c)}`, body: `It was due ${whenText(c)}. Mark it done or move it to a new time.`, commitmentId: c.id });
  }

  // Morning summary, once a day. Overdue commitments come back in it every morning until they are closed or moved.
  const day = now.slice(0, 10);
  if (now.slice(11) >= DIGEST_AT && now.slice(11) < '12:00') {
    const claim = await run(db, 'UPDATE push_state SET last_digest = ? WHERE id = 1 AND COALESCE(last_digest, \'\') != ?', day, day);
    if (claim.meta.changes) {
      const list = await all(db, "SELECT * FROM commitments WHERE status = 'open' AND date <= ? ORDER BY date, time IS NULL, time", day);
      const leads = await all(db, "SELECT owner_id FROM leads WHERE status NOT IN ('won','lost') AND follow_up_date IS NOT NULL AND follow_up_date <= ?", day);
      for (const u of staff) {
        const mine = list.filter((c) => people(c.owner_id).includes(u.id));
        const calls = leads.filter((l) => people(l.owner_id).includes(u.id)).length;
        if (!mine.length && !calls) continue;
        const late = mine.filter((c) => c.date < day).length;
        const n = mine.length - late;
        const title = mine.length ? [n && `${n} commitment${n === 1 ? '' : 's'} today`, late && `${late} overdue`].filter(Boolean).join(', ') : `${calls} lead follow-up${calls === 1 ? '' : 's'} due`;
        const lines = mine.slice(0, 4).map((c) => `${c.date < day ? 'Overdue' : c.time ? time12(c.time) : 'Today'}: ${c.title}${who(c)}`);
        if (mine.length > 4) lines.push(`and ${mine.length - 4} more`);
        if (mine.length && calls) lines.push(`${calls} lead follow-up${calls === 1 ? '' : 's'} due`);
        await notify(db, u.id, { title, body: lines.join('\n') });
      }
    }
  }
}
