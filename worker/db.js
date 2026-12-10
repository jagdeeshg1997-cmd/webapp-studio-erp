import { fyStartYear } from '../shared/calc.js';

export const all = async (db, sql, ...args) => (await db.prepare(sql).bind(...args).all()).results;
export const first = (db, sql, ...args) => db.prepare(sql).bind(...args).first();
export const run = (db, sql, ...args) => db.prepare(sql).bind(...args).run();

// The studio works in India, so "today" is the date in IST (UTC+5:30), not UTC.
export const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
export function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function addMonths(dateStr, n) {
  const d = new Date(dateStr + 'T00:00:00Z');
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString().slice(0, 10);
}

export async function getSettings(db) {
  const { DEFAULT_SETTINGS } = await import('./defaults.js');
  const rows = await all(db, 'SELECT key, value FROM settings');
  const out = structuredClone(DEFAULT_SETTINGS);
  for (const r of rows) {
    try { out[r.key] = { ...(out[r.key] || {}), ...JSON.parse(r.value) }; } catch { /* ignore */ }
  }
  return out;
}

const SEQ_SOURCES = {
  quotation: ['documents', "type = 'quotation'"],
  sale_order: ['documents', "type = 'sale_order'"],
  invoice: ['documents', "type = 'invoice'"],
  payment_in: ['payments', "direction = 'in'"],
  payment_out: ['payments', "direction = 'out'"],
  expense: ['expenses', '1=1'],
};

// Professional numbering: WS-Q-2026-001 (resets each financial year, April–March)
// A branch with a code gets its own series: WS-HSR-INV-2026-001. The main office keeps WS-INV-2026-001.
export async function nextNumber(db, kind, dateStr, branchCode = null) {
  const s = await getSettings(db);
  const n = s.numbering;
  const code = branchCode ? String(branchCode).toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
  const prefix = `${n.prefix ? n.prefix + '-' : ''}${code ? code + '-' : ''}${n[kind]}-${fyStartYear(dateStr)}-`;
  const [table, where] = SEQ_SOURCES[kind];
  const rows = await all(db, `SELECT number FROM ${table} WHERE ${where} AND number LIKE ?`, prefix + '%');
  let max = 0;
  for (const r of rows) {
    const k = parseInt(String(r.number).slice(prefix.length), 10);
    if (k > max) max = k;
  }
  return prefix + String(max + 1).padStart(3, '0');
}
