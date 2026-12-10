// PDF delivery: email (Resend) is sent immediately; WhatsApp jobs are queued for the WhatsApp helper app.
import { all, first, run, getSettings } from './db.js';

export function normalizePhone(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length === 10) d = '91' + d;
  return d.length >= 11 && d.length <= 15 ? d : null;
}

const now = () => new Date().toISOString().replace('T', ' ').slice(0, 19);

async function sendEmail(env, s, job) {
  if (!env.RESEND_API_KEY) throw new Error('Email sending is not set up yet. Add the RESEND_API_KEY secret in Cloudflare (see README).');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from: `${s.email.from_name} <${s.email.from_address}>`,
      to: [job.to_addr],
      reply_to: s.email.reply_to || s.business.email || undefined,
      subject: job.subject,
      text: job.message,
      attachments: [{ filename: job.filename, content: job.pdf }],
    }),
  });
  if (!res.ok) {
    let msg = `Email provider error (${res.status})`;
    try { const j = await res.json(); if (j.message) msg = j.message; } catch { /* ignore */ }
    throw new Error(msg);
  }
}

export function registerSending(app, { staffOnly, adminOnly, fail }) {
  // Send or queue a PDF. The person has already checked recipient and message in the Send dialog.
  app.post('/api/send', staffOnly, async (c) => {
    const db = c.env.DB;
    const b = await c.req.json();
    if (!['whatsapp', 'email'].includes(b.channel)) fail(400, 'Choose WhatsApp or email.');
    if (!['document', 'receipt'].includes(b.ref_type)) fail(400, 'Unknown item.');
    if (!b.pdf || b.pdf.length < 100) fail(400, 'The PDF was not attached. Please try again.');
    if (b.pdf.length > 1_800_000) fail(400, 'The PDF is too large to send.');
    const ref = b.ref_type === 'document'
      ? await first(db, 'SELECT id, number, is_demo FROM documents WHERE id = ?', b.ref_id)
      : await first(db, "SELECT id, number, is_demo FROM payments WHERE id = ? AND direction = 'in'", b.ref_id);
    if (!ref) fail(404, 'Not found.');
    let to = String(b.to || '').trim();
    if (b.channel === 'whatsapp') {
      to = normalizePhone(to);
      if (!to) fail(400, 'Enter a valid WhatsApp number.');
    } else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) fail(400, 'Enter a valid email address.');
    const job = { channel: b.channel, ref_type: b.ref_type, ref_id: ref.id, number: ref.number, to_addr: to, subject: b.subject || null,
      message: b.message || '', filename: b.filename || `${ref.number}.pdf`, pdf: b.pdf, user_id: c.get('user').id, is_demo: ref.is_demo };
    const keys = Object.keys(job);
    const r = await run(db, `INSERT INTO outbox (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, ...keys.map((k) => job[k]));
    const id = r.meta.last_row_id;

    if (b.ref_type === 'document') {
      await run(db, `UPDATE documents SET sent_at = datetime('now'),
        status = CASE WHEN status = 'draft' THEN (CASE type WHEN 'sale_order' THEN 'confirmed' ELSE 'sent' END) ELSE status END WHERE id = ?`, ref.id);
    }
    if (b.channel === 'email') {
      const s = await getSettings(db);
      try {
        await sendEmail(c.env, s, job);
        await run(db, "UPDATE outbox SET status = 'sent', sent_at = ?, pdf = NULL, attempts = 1 WHERE id = ?", now(), id);
        return c.json({ id, status: 'sent' });
      } catch (e) {
        await run(db, "UPDATE outbox SET status = 'failed', error = ?, attempts = 1 WHERE id = ?", e.message, id);
        fail(502, e.message);
      }
    }
    return c.json({ id, status: 'queued' });
  });

  app.get('/api/outbox', staffOnly, async (c) => {
    const { ref_type, ref_id } = c.req.query();
    const cols = 'o.id, o.channel, o.ref_type, o.ref_id, o.number, o.to_addr, o.subject, o.message, o.filename, o.status, o.error, o.attempts, o.sent_at, o.created_at, u.name user_name';
    const rows = ref_type
      ? await all(c.env.DB, `SELECT ${cols} FROM outbox o LEFT JOIN users u ON u.id = o.user_id WHERE o.ref_type = ? AND o.ref_id = ? ORDER BY o.id DESC`, ref_type, ref_id)
      : await all(c.env.DB, `SELECT ${cols} FROM outbox o LEFT JOIN users u ON u.id = o.user_id ORDER BY o.id DESC LIMIT 50`);
    return c.json(rows);
  });

  app.post('/api/outbox/:id/retry', staffOnly, async (c) => {
    const db = c.env.DB;
    const job = await first(db, 'SELECT * FROM outbox WHERE id = ?', c.req.param('id'));
    if (!job) fail(404, 'Not found.');
    if (!job.pdf) fail(400, 'This message was already sent. Use Send again to send a fresh copy.');
    if (job.channel === 'email') {
      try {
        await sendEmail(c.env, await getSettings(db), job);
        await run(db, "UPDATE outbox SET status = 'sent', sent_at = ?, pdf = NULL, error = NULL, attempts = attempts + 1 WHERE id = ?", now(), job.id);
      } catch (e) {
        await run(db, "UPDATE outbox SET status = 'failed', error = ?, attempts = attempts + 1 WHERE id = ?", e.message, job.id);
        fail(502, e.message);
      }
    } else {
      await run(db, "UPDATE outbox SET status = 'queued', error = NULL, attempts = 0 WHERE id = ?", job.id);
    }
    return c.json({ ok: true });
  });

  app.delete('/api/outbox/:id', staffOnly, async (c) => {
    await run(c.env.DB, "DELETE FROM outbox WHERE id = ? AND status IN ('queued','failed')", c.req.param('id'));
    return c.json({ ok: true });
  });

  // ---- status for the app
  app.get('/api/sending/status', staffOnly, async (c) => {
    const db = c.env.DB;
    const b = await first(db, 'SELECT * FROM bridge_state WHERE id = 1');
    const q = await first(db, `SELECT SUM(status IN ('queued','sending')) pending, SUM(status = 'failed') failed FROM outbox WHERE channel = 'whatsapp'`);
    const online = !!(b?.last_seen && Date.now() - new Date(b.last_seen.replace(' ', 'T') + 'Z').getTime() < 45000);
    return c.json({
      email: { configured: !!c.env.RESEND_API_KEY },
      whatsapp: {
        configured: !!c.env.WA_BRIDGE_TOKEN, online, state: online ? b.state : 'offline', qr: online && b.state === 'needs_qr' ? b.qr : null,
        linked_as: online ? b.linked_as : null, last_seen: b?.last_seen, pending: q.pending || 0, failed: q.failed || 0,
      },
    });
  });

  app.post('/api/sending/whatsapp/relink', adminOnly, async (c) => {
    await run(c.env.DB, "UPDATE bridge_state SET command = 'relink' WHERE id = 1");
    return c.json({ ok: true });
  });

  // ---- endpoints for the WhatsApp helper app (shared secret)
  const bridgeAuth = async (c, next) => {
    const token = c.env.WA_BRIDGE_TOKEN;
    if (!token) fail(503, 'WA_BRIDGE_TOKEN is not set on the server.');
    if (c.req.header('authorization') !== `Bearer ${token}`) fail(401, 'Wrong helper token.');
    await next();
  };

  app.post('/api/wa/bridge/poll', bridgeAuth, async (c) => {
    const db = c.env.DB;
    const { state, qr, linked_as } = await c.req.json();
    const prev = await first(db, 'SELECT command FROM bridge_state WHERE id = 1');
    await run(db, 'UPDATE bridge_state SET state = ?, qr = ?, linked_as = ?, last_seen = ?, command = NULL WHERE id = 1',
      state || 'connecting', qr || null, linked_as || null, now());
    // Jobs stuck in "sending" for 5 minutes go back to the queue (up to 3 attempts).
    await run(db, `UPDATE outbox SET status = CASE WHEN attempts >= 3 THEN 'failed' ELSE 'queued' END,
      error = CASE WHEN attempts >= 3 THEN 'WhatsApp helper did not confirm sending' ELSE error END
      WHERE channel = 'whatsapp' AND status = 'sending' AND claimed_at < datetime('now', '-5 minutes')`);
    let jobs = [];
    if (state === 'connected') {
      jobs = await all(db, `UPDATE outbox SET status = 'sending', attempts = attempts + 1, claimed_at = datetime('now')
        WHERE id IN (SELECT id FROM outbox WHERE channel = 'whatsapp' AND status = 'queued' ORDER BY id LIMIT 3)
        RETURNING id, to_addr, message, filename, pdf`);
    }
    return c.json({ command: prev?.command || null, jobs });
  });

  app.post('/api/wa/bridge/result', bridgeAuth, async (c) => {
    const { id, ok, error } = await c.req.json();
    if (ok) await run(c.env.DB, "UPDATE outbox SET status = 'sent', sent_at = ?, pdf = NULL, error = NULL WHERE id = ?", now(), id);
    else await run(c.env.DB, "UPDATE outbox SET status = CASE WHEN attempts >= 3 THEN 'failed' ELSE 'queued' END, error = ? WHERE id = ?", String(error || 'Failed').slice(0, 300), id);
    return c.json({ ok: true });
  });
}
