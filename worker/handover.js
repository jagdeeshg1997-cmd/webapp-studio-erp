// When a lead is won, work starts: make sure the client exists, open a project with a kick-off task
// so it shows on the Projects timeline, and link the deal's documents to that project.
import { first, run, today, addDays } from './db.js';

const OPEN_PROJECT = "('planning','active','on_hold')";

export async function startProject(db, leadId, userId, docId = null) {
  const lead = await first(db, 'SELECT * FROM leads WHERE id = ?', leadId);
  if (!lead || lead.status !== 'won') return null;
  const doc = docId ? await first(db, 'SELECT id, client_id, project_id, total, title FROM documents WHERE id = ?', docId) : null;

  // Client
  let clientId = lead.client_id || doc?.client_id || null;
  if (!clientId) {
    const r = await run(db, 'INSERT INTO clients (name, contact_person, phone, email, city, is_demo) VALUES (?, ?, ?, ?, ?, ?)',
      lead.company || lead.name, lead.company ? lead.name : null, lead.phone, lead.email, lead.city, lead.is_demo);
    clientId = r.meta.last_row_id;
    await run(db, 'UPDATE leads SET client_id = ? WHERE id = ?', clientId, lead.id);
  }

  // Project: reuse the lead's, the document's, or the client's only open one; otherwise open a new one.
  let projectId = null;
  if (lead.project_id && await first(db, 'SELECT id FROM projects WHERE id = ?', lead.project_id)) projectId = lead.project_id;
  if (!projectId && doc?.project_id) projectId = doc.project_id;
  if (!projectId) {
    const open = await first(db, `SELECT COUNT(*) n, MIN(id) id FROM projects WHERE client_id = ? AND status IN ${OPEN_PROJECT}`, clientId);
    if (open.n === 1) projectId = open.id;
  }
  let created = false;
  if (!projectId) {
    const start = today();
    const name = `${lead.company || lead.name}${lead.service_interest ? ` – ${lead.service_interest}` : doc?.title ? ` – ${doc.title}` : ''}`.slice(0, 120);
    const r = await run(db, `INSERT INTO projects (name, client_id, status, start_date, end_date, budget, description, extra, is_demo)
      VALUES (?, ?, 'active', ?, ?, ?, ?, ?, ?)`, name, clientId, start, addDays(start, 30), doc?.total || lead.value || 0,
      [`Won from lead: ${lead.name}${lead.phone ? ` (${lead.phone})` : ''}`, lead.notes].filter(Boolean).join('\n\n'),
      JSON.stringify({ lead_id: lead.id }), lead.is_demo);
    projectId = r.meta.last_row_id;
    created = true;
    await run(db, `INSERT INTO tasks (title, description, project_id, assignee_id, status, priority, start_date, due_date, is_demo)
      VALUES ('Kick-off call and requirements', 'Confirm scope, timeline, content and access with the client.', ?, ?, 'todo', 'high', ?, ?, ?)`,
      projectId, lead.owner_id || userId || null, start, addDays(start, 2), lead.is_demo);
  }
  if (lead.project_id !== projectId) await run(db, 'UPDATE leads SET project_id = ? WHERE id = ?', projectId, lead.id);
  if (doc && !doc.project_id) await run(db, 'UPDATE documents SET project_id = ? WHERE id = ?', projectId, doc.id);
  if (created) await run(db, "INSERT INTO lead_activities (lead_id, kind, body, user_id, is_demo) VALUES (?, 'status', 'Project opened. Work starts on the Projects timeline.', ?, ?)",
    lead.id, userId || null, lead.is_demo);
  return projectId;
}

// A new sale order or invoice with no project goes to the client's only open project.
export async function linkDocToProject(db, docId) {
  const d = await first(db, 'SELECT id, client_id, project_id, type FROM documents WHERE id = ?', docId);
  if (!d || d.project_id || !d.client_id || d.type === 'quotation') return;
  const open = await first(db, `SELECT COUNT(*) n, MIN(id) id FROM projects WHERE client_id = ? AND status IN ${OPEN_PROJECT}`, d.client_id);
  if (open.n === 1) await run(db, 'UPDATE documents SET project_id = ? WHERE id = ?', open.id, d.id);
}
