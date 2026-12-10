// Real records that are already live (not demo). Inserted once at setup, never touched by "Clear demo data".
import { first, run } from './db.js';
import { computeTotals } from '../shared/calc.js';
import { randomToken } from './auth.js';
import { DEFAULT_SETTINGS } from './defaults.js';

export async function seedRealData(db, userId) {
  const exists = await first(db, "SELECT id FROM documents WHERE number = 'WS-Q-2026-001'");
  if (exists) return;
  const c = await run(db, `INSERT INTO clients (name, contact_person, city, state, notes, is_demo)
    VALUES ('Josh Tech', 'Mrs. Nandhini', 'Hosur', 'Tamil Nadu', 'Quotation WS-Q-2026-001 shared on 10 December 2026.', 0)`);
  const clientId = c.meta.last_row_id;

  const services = (await db.prepare('SELECT * FROM services ORDER BY id').all()).results;
  const items = services.slice(0, 7).map((s) => ({ service_id: s.id, name: s.name, description: '', kind: s.kind, sac: s.sac,
    qty: 1, market_price: s.market_price, rate: s.price, gst_rate: s.gst_rate }));
  const t = computeTotals({ items, discount: 0, apply_gst: 0 });
  await run(db, `INSERT INTO documents (type, number, client_id, date, due_date, status, attn, items, apply_gst, gst_mode, discount, subtotal,
      tax_total, round_off, total, package_note, terms, share_token, sent_at, extra, created_by, is_demo)
    VALUES ('quotation', 'WS-Q-2026-001', ?, '2026-12-10', '2026-12-25', 'sent', 'Mrs. Nandhini', ?, 0, 'intra', 0, ?, 0, ?, ?, ?, ?, ?, '2026-12-10', ?, ?, 0)`,
  clientId, JSON.stringify(t.items), t.subtotal, t.round_off, t.total,
  'Website (1) + GMB setup (4) + AI Search (5)\n₹32,000 (market ₹56,000)\n\nMonthly care: Website SEO (6) + GMB SEO (7)\n₹14,000 /month (market ₹25,000)',
  DEFAULT_SETTINGS.terms.quotation, randomToken(16), JSON.stringify({ show_savings: true, hide_total: true }), userId);

  const src = await first(db, "SELECT id FROM categories WHERE module = 'lead_source' AND name = 'Referral'");
  const l = await run(db, `INSERT INTO leads (name, company, city, source_id, service_interest, status, value, follow_up_date, owner_id, client_id, notes, is_demo)
    VALUES ('Mrs. Nandhini', 'Josh Tech', 'Hosur', ?, 'Website + GMB setup + AI Search, with monthly Website SEO and GMB SEO', 'proposal', 32000, '2026-12-15', ?, ?, ?, 0)`,
  src?.id ?? null, userId, clientId, 'Recommended package ₹32,000 one-time + ₹14,000/month. Quotation valid until 25 December 2026.');
  await run(db, "INSERT INTO lead_activities (lead_id, kind, body, user_id, is_demo) VALUES (?, 'note', 'Quotation WS-Q-2026-001 shared with Mrs. Nandhini.', ?, 0)",
    l.meta.last_row_id, userId);
}
