// PDF delivery by email (Resend), with the PDF attached. WhatsApp and other apps use the device share menu in the browser.
import { all, first, run, getSettings } from './db.js';

// Keep attachment names plain: letters, numbers, dash, dot, underscore. Always ends in .pdf.
const safeName = (name, fallback) => {
  const base = String(name || fallback).replace(/\.pdf$/i, '').replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 80) || 'document';
  return `${base}.pdf`;
};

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

export function registerSending(app, { staffOnly, fail }) {
  // Send or queue a PDF. The person has already checked recipient and message in the Send dialog.
  app.post('/api/send', staffOnly, async (c) => {
    const db = c.env.DB;
    const b = await c.req.json();
    if (b.channel !== 'email') fail(400, 'Only email is sent from the server. Use Share via app for WhatsApp.');
    if (!['document', 'receipt'].includes(b.ref_type)) fail(400, 'Unknown item.');
    if (!b.pdf || b.pdf.length < 100) fail(400, 'The PDF was not attached. Please try again.');
    if (b.pdf.length > 1_800_000) fail(400, 'The PDF is too large to send.');
    const ref = b.ref_type === 'document'
      ? await first(db, 'SELECT id, number, is_demo FROM documents WHERE id = ?', b.ref_id)
      : await first(db, "SELECT id, number, is_demo FROM payments WHERE id = ? AND direction = 'in'", b.ref_id);
    if (!ref) fail(404, 'Not found.');
    const to = String(b.to || '').trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) fail(400, 'Enter a valid email address.');
    if (typeof b.pdf !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(b.pdf.slice(0, 2000))) fail(400, 'The PDF was not attached. Please try again.');
    const job = { channel: b.channel, ref_type: b.ref_type, ref_id: ref.id, number: ref.number, to_addr: to, subject: String(b.subject || ref.number).replace(/[\r\n]+/g, ' ').slice(0, 200),
      message: String(b.message || '').slice(0, 5000), filename: safeName(b.filename, ref.number), pdf: b.pdf, user_id: c.get('user').id, is_demo: ref.is_demo };
    const keys = Object.keys(job);
    const r = await run(db, `INSERT INTO outbox (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, ...keys.map((k) => job[k]));
    const id = r.meta.last_row_id;

    if (b.ref_type === 'document') {
      await run(db, `UPDATE documents SET sent_at = datetime('now'),
        status = CASE WHEN status = 'draft' THEN (CASE type WHEN 'sale_order' THEN 'confirmed' ELSE 'sent' END) ELSE status END WHERE id = ?`, ref.id);
    }
    {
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
    {
      try {
        await sendEmail(c.env, await getSettings(db), job);
        await run(db, "UPDATE outbox SET status = 'sent', sent_at = ?, pdf = NULL, error = NULL, attempts = attempts + 1 WHERE id = ?", now(), job.id);
      } catch (e) {
        await run(db, "UPDATE outbox SET status = 'failed', error = ?, attempts = attempts + 1 WHERE id = ?", e.message, job.id);
        fail(502, e.message);
      }
    }
    return c.json({ ok: true });
  });

  app.delete('/api/outbox/:id', staffOnly, async (c) => {
    await run(c.env.DB, "DELETE FROM outbox WHERE id = ? AND status IN ('queued','failed')", c.req.param('id'));
    return c.json({ ok: true });
  });

  // ---- status for the app
  app.get('/api/sending/status', staffOnly, async (c) => {
    return c.json({
      email: { configured: !!c.env.RESEND_API_KEY },
    });
  });

}
