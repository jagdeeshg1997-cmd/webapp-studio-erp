// Demo data. Every row is tagged is_demo = 1 so "Clear demo data" removes only these.
import { all, first, run, today, addDays, addMonths, nextNumber } from './db.js';
import { computeTotals } from '../shared/calc.js';
import { randomToken } from './auth.js';
import { DEFAULT_SETTINGS } from './defaults.js';

const DEMO_TABLES = ['subscription_invoices', 'outbox', 'payments', 'expenses', 'documents', 'tasks', 'projects', 'lead_activities', 'commitments', 'leads', 'subscriptions', 'clients'];

export async function demoCounts(db) {
  const out = {};
  for (const t of DEMO_TABLES.filter((t) => !['subscription_invoices', 'outbox'].includes(t))) {
    out[t] = (await first(db, `SELECT COUNT(*) n FROM ${t} WHERE is_demo = 1`)).n;
  }
  out.total = Object.values(out).reduce((a, b) => a + b, 0);
  return out;
}

export async function clearDemo(db) {
  // A demo record that real work now depends on (a real payment on a demo invoice, a real task in a demo project,
  // a real invoice for a demo client...) is kept and becomes a normal record, so clearing never deletes real data.
  await db.batch([
    db.prepare(`UPDATE documents SET is_demo = 0 WHERE is_demo = 1 AND (
      id IN (SELECT document_id FROM payments WHERE is_demo = 0 AND document_id IS NOT NULL)
      OR id IN (SELECT source_id FROM documents WHERE is_demo = 0 AND source_id IS NOT NULL))`),
    db.prepare(`UPDATE projects SET is_demo = 0 WHERE is_demo = 1 AND (
      id IN (SELECT project_id FROM tasks WHERE is_demo = 0 AND project_id IS NOT NULL)
      OR id IN (SELECT project_id FROM documents WHERE is_demo = 0 AND project_id IS NOT NULL)
      OR id IN (SELECT project_id FROM payments WHERE is_demo = 0 AND project_id IS NOT NULL)
      OR id IN (SELECT project_id FROM expenses WHERE is_demo = 0 AND project_id IS NOT NULL))`),
    db.prepare(`UPDATE leads SET is_demo = 0 WHERE is_demo = 1 AND id IN (SELECT lead_id FROM lead_activities WHERE is_demo = 0)`),
    db.prepare(`UPDATE subscriptions SET is_demo = 0 WHERE is_demo = 1 AND id IN (
      SELECT si.subscription_id FROM subscription_invoices si JOIN documents d ON d.id = si.document_id WHERE d.is_demo = 0)`),
    db.prepare(`UPDATE clients SET is_demo = 0 WHERE is_demo = 1 AND (
      id IN (SELECT client_id FROM documents WHERE is_demo = 0 AND client_id IS NOT NULL)
      OR id IN (SELECT client_id FROM payments WHERE is_demo = 0 AND client_id IS NOT NULL)
      OR id IN (SELECT client_id FROM projects WHERE is_demo = 0 AND client_id IS NOT NULL)
      OR id IN (SELECT client_id FROM subscriptions WHERE is_demo = 0)
      OR id IN (SELECT client_id FROM leads WHERE is_demo = 0 AND client_id IS NOT NULL)
      OR id IN (SELECT client_id FROM users WHERE client_id IS NOT NULL))`),
  ]);
  await db.batch([
    db.prepare('DELETE FROM subscription_invoices WHERE document_id IN (SELECT id FROM documents WHERE is_demo = 1) OR subscription_id IN (SELECT id FROM subscriptions WHERE is_demo = 1)'),
    db.prepare('UPDATE documents SET source_id = NULL WHERE source_id IN (SELECT id FROM documents WHERE is_demo = 1)'),
    ...DEMO_TABLES.slice(1).map((t) => db.prepare(`DELETE FROM ${t} WHERE is_demo = 1`)),
  ]);
}

async function insert(db, table, row) {
  const keys = Object.keys(row);
  const r = await run(db, `INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`,
    ...keys.map((k) => (row[k] !== null && typeof row[k] === 'object' ? JSON.stringify(row[k]) : row[k])));
  return r.meta.last_row_id;
}

export async function loadDemo(db) {
  const existing = await first(db, 'SELECT COUNT(*) n FROM clients WHERE is_demo = 1');
  if (existing.n) return;
  const t = today();
  const d = (n) => addDays(t, n);
  const cats = await all(db, 'SELECT id, module, name FROM categories');
  const cat = (module, name) => cats.find((c) => c.module === module && c.name === name)?.id ?? null;
  const services = await all(db, 'SELECT * FROM services ORDER BY id');
  const svc = (i) => services[i];
  const admin = await first(db, "SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1");
  const demo = { is_demo: 1 };

  // Clients
  const C = {};
  const clients = [
    ['balaji', 'Sri Balaji Textiles', 'Mr. Ramesh Kumar', '9876500011', 'ramesh@balajitextiles.example', 'Bagalur Road', 'Hosur', 'Tamil Nadu', 'Retail'],
    ['green', 'GreenLeaf Organics', 'Ms. Priya Nair', '9876500022', 'priya@greenleaf.example', 'HSR Layout', 'Bengaluru', 'Karnataka', 'Retail'],
    ['dental', 'Arun Dental Care', 'Dr. Arun Prakash', '9876500033', 'clinic@arundental.example', 'Gandhi Road', 'Krishnagiri', 'Tamil Nadu', 'Healthcare'],
    ['school', 'Kaveri Public School', 'Mrs. Lakshmi Devi', '9876500044', 'office@kaverischool.example', 'Mathigiri', 'Hosur', 'Tamil Nadu', 'Education'],
    ['nova', 'Nova Auto Components', 'Mr. Suresh Babu', '9876500055', 'purchase@novaauto.example', 'SIPCOT Phase 1', 'Hosur', 'Tamil Nadu', 'Manufacturing'],
  ];
  for (const [key, name, contact, phone, email, address, city, state, category] of clients) {
    C[key] = await insert(db, 'clients', { name, contact_person: contact, phone, email, address, city, state,
      pincode: city === 'Hosur' ? '635109' : null, category_id: cat('client', category), ...demo });
  }

  // Leads (pipeline)
  const leads = [
    ['Karthik S', 'Karthik Sweets & Bakery', '9876511101', 'Hosur', 'Instagram', 'Website + GMB setup', 'new', 23500, d(1)],
    ['Meena R', 'Meena Boutique', '9876511102', 'Hosur', 'Referral', 'E-commerce website', 'contacted', 55000, d(0)],
    ['Vignesh P', 'VP Constructions', '9876511103', 'Krishnagiri', 'Google Business', 'Website with admin dashboard', 'qualified', 55000, d(2)],
    ['Dr. Kavya', 'Smile Kids Clinic', '9876511104', 'Bengaluru', 'Website', 'Website + Monthly SEO', 'proposal', 29000, d(-1)],
    ['Anand M', 'Anand Logistics', '9876511105', 'Hosur', 'WhatsApp', 'Google Forms automation', 'new', 4500, d(3)],
    ['Farhan A', 'Hosur Fitness Hub', '9876511106', 'Hosur', 'Walk-in', 'GMB SEO (monthly)', 'contacted', 18000, d(5)],
    ['Ramesh Kumar', 'Sri Balaji Textiles', '9876500011', 'Hosur', 'Referral', 'Website + AI Search', 'won', 32000, null, 'balaji'],
    ['Deepak J', 'DJ Events', '9876511108', 'Hosur', 'Instagram', 'Landing page', 'lost', 12000, null],
  ];
  for (const [name, company, phone, city, source, interest, status, value, follow, clientKey] of leads) {
    const id = await insert(db, 'leads', { name, company, phone, city, source_id: cat('lead_source', source), service_interest: interest,
      status, value, follow_up_date: follow, owner_id: admin?.id ?? null, client_id: clientKey ? C[clientKey] : null,
      notes: status === 'lost' ? 'Went with a cheaper freelancer.' : null, ...demo });
    await insert(db, 'lead_activities', { lead_id: id, kind: 'note', body: `Enquiry received via ${source}. Interested in ${interest}.`, user_id: admin?.id ?? null, ...demo });
    if (['proposal', 'qualified'].includes(status)) {
      await insert(db, 'lead_activities', { lead_id: id, kind: 'call', body: 'Called and discussed requirements. Sharing quotation.', user_id: admin?.id ?? null, ...demo });
    }
  }

  // Projects and tasks (timeline)
  const P = {};
  const projects = [
    ['balaji', 'Balaji Textiles website + AI Search', 'active', -24, 18, 32000, '#2F80ED', 'build', { idea: d(-24), input: d(-22), concept: d(-8) }, { domain: d(-7), hosting: d(-6), design: d(-2) }],
    ['dental', 'Arun Dental clinic website', 'active', -10, 25, 20000, '#16A34A', 'concept', { idea: d(-10), input: d(-6) }],
    ['nova', 'Nova Auto admin dashboard', 'planning', 3, 60, 55000, '#7C3AED'],
    ['school', 'Kaveri School website & GMB', 'completed', -95, -40, 23500, '#F59E0B', 'done', { delivery: d(-40) }],
  ];
  for (const [ck, name, status, s, e, budget, color, stage = 'idea', stage_log = {}, build_steps = {}] of projects) {
    P[ck] = await insert(db, 'projects', { name, client_id: C[ck], status, start_date: d(s), end_date: d(e), budget, color, description: null, stage, stage_log, build_steps, ...demo });
  }
  const tasks = [
    ['balaji', 'Kick-off and requirement gathering', 'Development', 'done', 'high', -24, -22, 100],
    ['balaji', 'Sitemap and wireframes', 'Design', 'done', 'medium', -21, -16, 100],
    ['balaji', 'Home and product page design', 'Design', 'done', 'high', -15, -8, 100],
    ['balaji', 'Development (5 pages)', 'Development', 'in_progress', 'high', -7, 5, 60],
    ['balaji', 'On-page SEO and AI search schema', 'SEO', 'todo', 'medium', 4, 10, 0],
    ['balaji', 'Testing and go-live', 'Deployment', 'todo', 'high', 11, 18, 0],
    ['dental', 'Content collection from clinic', 'Content', 'done', 'medium', -10, -6, 100],
    ['dental', 'Design mockup', 'Design', 'review', 'high', -5, 1, 90],
    ['dental', 'Appointment form with Google Sheets', 'Development', 'todo', 'medium', 2, 12, 0],
    ['dental', 'GMB profile setup', 'SEO', 'todo', 'low', 10, 15, 0],
    ['dental', 'Launch', 'Deployment', 'todo', 'high', 20, 25, 0],
    ['nova', 'Requirement workshop', 'Development', 'todo', 'high', 3, 6, 0],
    ['nova', 'Database and dashboard design', 'Design', 'todo', 'medium', 7, 20, 0],
    ['nova', 'Build admin dashboard', 'Development', 'todo', 'high', 21, 50, 0],
    ['school', 'Website build', 'Development', 'done', 'high', -95, -60, 100],
    ['school', 'GMB setup', 'SEO', 'done', 'medium', -58, -45, 100],
    ['balaji', 'Fix contact form email (overdue example)', 'Testing', 'in_progress', 'urgent', -6, -2, 40],
  ];
  let sort = 0;
  for (const [pk, title, category, status, priority, s, e, progress] of tasks) {
    await insert(db, 'tasks', { title, project_id: P[pk], category_id: cat('task', category), status, priority, start_date: d(s), due_date: d(e),
      progress, completed_at: status === 'done' ? d(e) : null, assignee_id: admin?.id ?? null, client_visible: 1, sort: sort++, ...demo });
  }

  // Documents
  const settings = DEFAULT_SETTINGS;
  const item = (s, qty = 1) => ({ service_id: s.id, name: s.name, description: '', kind: s.kind, sac: s.sac, qty, market_price: s.market_price, rate: s.price, gst_rate: s.gst_rate });
  async function doc(type, clientKey, dateOffset, items, extra = {}) {
    const date = d(dateOffset);
    const totals = computeTotals({ items, discount: extra.discount || 0, apply_gst: 0 });
    const due = type === 'quotation' ? addDays(date, 15) : type === 'invoice' ? addDays(date, 7) : null;
    return insert(db, 'documents', {
      type, number: await nextNumber(db, type, date), client_id: C[clientKey], project_id: P[clientKey] ?? null, date, due_date: due,
      status: extra.status || 'sent', title: extra.title || null, attn: extra.attn || null, items: totals.items, apply_gst: 0, gst_mode: 'intra',
      discount: totals.discount, subtotal: totals.subtotal, tax_total: 0, round_off: totals.round_off, total: totals.total,
      package_note: extra.package_note || null, terms: settings.terms[type], share_token: randomToken(16), source_id: extra.source_id || null,
      sent_at: extra.status === 'draft' ? null : date, created_by: admin?.id ?? null, ...demo,
    });
  }
  const inv3 = await doc('invoice', 'school', -90, [item(svc(0)), item(svc(3))], {});
  const q1 = await doc('quotation', 'balaji', -30, [item(svc(0)), item(svc(3)), item(svc(4)), item(svc(5)), item(svc(6))],
    { status: 'accepted', attn: 'Mr. Ramesh Kumar', package_note: 'Website (1) + GMB setup (4) + AI Search (5) at ₹32,000; monthly care ₹14,000/month' });
  const so1 = await doc('sale_order', 'balaji', -26, [item(svc(0)), item(svc(3)), item(svc(4))], { status: 'invoiced', source_id: q1 });
  const inv1 = await doc('invoice', 'balaji', -25, [item(svc(0)), item(svc(3)), item(svc(4))], { source_id: so1, title: 'Advance and delivery billing' });
  const inv4 = await doc('invoice', 'green', -20, [item(svc(6))], { title: 'Monthly services' });
  await doc('quotation', 'dental', -26, [item(svc(0)), item(svc(2)), item(svc(3))], { status: 'accepted', attn: 'Dr. Arun Prakash' });
  const inv2 = await doc('invoice', 'dental', -5, [item(svc(0)), item(svc(2))], {});
  await doc('quotation', 'nova', -3, [item(svc(1)), item(svc(5))], { status: 'sent', attn: 'Mr. Suresh Babu' });
  await doc('quotation', 'green', -1, [item(svc(1))], { status: 'draft', attn: 'Ms. Priya Nair' });

  // Payments in
  const pay = async (direction, docId, clientKey, offset, amount, mode, ref, category, extra = {}) => {
    const date = d(offset);
    return insert(db, 'payments', { direction, number: await nextNumber(db, direction === 'in' ? 'payment_in' : 'payment_out', date), date,
      client_id: clientKey ? C[clientKey] : null, document_id: docId, amount, mode, reference: ref,
      category_id: cat(direction === 'in' ? 'payment_in' : 'payment_out', category), share_token: randomToken(16), ...extra, ...demo });
  };
  await pay('in', inv3, 'school', -88, 11750, 'upi', 'UPI 4022 1187', 'Advance');
  await pay('in', inv3, 'school', -40, 11750, 'bank', 'NEFT N2026', 'Invoice payment');
  await pay('in', inv1, 'balaji', -24, 18000, 'upi', 'UPI 5521 0071', 'Advance');
  await pay('in', inv2, 'dental', -4, 12250, 'upi', 'UPI 7781 4410', 'Advance');
  await pay('in', inv4, 'green', -18, 6000, 'bank', 'IMPS 88123', 'Subscription');
  await pay('in', null, 'school', -150, 9000, 'cash', null, 'Subscription');
  await pay('in', null, 'school', -120, 9000, 'upi', null, 'Subscription');

  // Payments out
  await pay('out', null, null, -14, 8000, 'upi', 'Freelance designer', 'Vendor payment', { party: 'Pixel Craft (freelance design)' });
  await pay('out', null, null, -45, 5000, 'upi', null, 'Vendor payment', { party: 'Content writer' });
  await pay('out', null, null, -75, 3500, 'bank', null, 'Refund', { party: 'DJ Events' });

  // Expenses
  const expenses = [
    [-3, 'Domain & Hosting', 'Hostinger', 'Hosting renewal for Balaji Textiles', 3588, 'card', 'balaji'],
    [-8, 'Software & Tools', 'Figma', 'Figma Professional (monthly)', 1250, 'card', null],
    [-15, 'Marketing', 'Meta Ads', 'Instagram lead ads', 2500, 'card', null],
    [-35, 'Internet & Phone', 'Airtel', 'Broadband + mobile', 1499, 'upi', null],
    [-38, 'Office & Rent', 'Co-working', 'Desk rent', 6000, 'bank', null],
    [-66, 'Office & Rent', 'Co-working', 'Desk rent', 6000, 'bank', null],
    [-96, 'Office & Rent', 'Co-working', 'Desk rent', 6000, 'bank', null],
    [-110, 'Software & Tools', 'Google Workspace', 'Email accounts', 1380, 'card', null],
    [-130, 'Travel', 'Fuel', 'Client visits', 900, 'cash', null],
  ];
  for (const [o, category, vendor, description, amount, mode, pk] of expenses) {
    const date = d(o);
    await insert(db, 'expenses', { number: await nextNumber(db, 'expense', date), date, category_id: cat('expense', category), vendor, description,
      amount, mode, paid: 1, project_id: pk ? P[pk] : null, ...demo });
  }

  // Monthly service subscriptions (from the quotation's monthly services)
  const subs = [
    ['balaji', svc(5), 2, 8], ['balaji', svc(6), 2, 8],
    ['green', svc(6), -20, -20 + 30], ['school', svc(5), -150, -2],
  ];
  for (const [ck, s, start, next] of subs) {
    await insert(db, 'subscriptions', { client_id: C[ck], service_id: s.id, name: s.name, amount: s.price, market_price: s.market_price,
      billing_cycle: 1, start_date: d(start), next_due_date: d(next), min_months: 3, status: 'active', ...demo });
  }
  return true;
}

export { addMonths };
