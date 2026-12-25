// Project page: workflow stages, the Build checklist, updates, and everything billed or spent on the project.
import { all, first, run, today } from './db.js';
import { STAGES, BUILD_STEPS, DONE, stageIndex, stageName } from '../shared/workflow.js';

const parse = (s) => { try { return JSON.parse(s || '{}') || {}; } catch { return {}; } };

// The project's documents, plus the ones they were converted from or into that carry no project of their own
// (a quotation is often made before the project exists).
const CHAIN = `WITH RECURSIVE chain(id) AS (
    SELECT id FROM documents WHERE project_id = ?1
    UNION
    SELECT x.id FROM chain JOIN documents d ON d.id = chain.id JOIN documents x ON x.id = d.source_id OR x.source_id = d.id
    WHERE x.project_id IS NULL OR x.project_id = ?1
  )`;

export function registerProjects(app, { staffOnly, fail, DOC_SELECT, PAY_SELECT, EXPENSE_SELECT, decorate, parseExtra }) {
  const load = async (c) => {
    const p = await first(c.env.DB, 'SELECT * FROM projects WHERE id = ?', c.req.param('id'));
    if (!p) fail(404, 'This project was not found. It may have been deleted.');
    return p;
  };
  const log = (db, p, kind, body, userId) => run(db, 'INSERT INTO project_updates (project_id, kind, body, user_id, is_demo) VALUES (?, ?, ?, ?, ?)', p.id, kind, body, userId, p.is_demo);

  app.get('/api/projects/:id/page', staffOnly, async (c) => {
    const db = c.env.DB;
    const p = await load(c);
    const [documents, payments, expenses, updates, unlinked] = await Promise.all([
      all(db, `${CHAIN} ${DOC_SELECT} WHERE d.id IN (SELECT id FROM chain) ORDER BY d.date, d.id`, p.id),
      all(db, `${CHAIN} ${PAY_SELECT} WHERE p.document_id IN (SELECT id FROM chain) OR (p.project_id = ?1 AND d.project_id IS NULL) ORDER BY p.date DESC, p.id DESC`, p.id),
      all(db, `${EXPENSE_SELECT} WHERE e.project_id = ? ORDER BY e.date DESC, e.id DESC`, p.id),
      all(db, `SELECT a.*, u.name user_name FROM project_updates a LEFT JOIN users u ON u.id = a.user_id WHERE a.project_id = ? ORDER BY a.id DESC`, p.id),
      p.client_id ? all(db, `${CHAIN} SELECT d.id, d.type, d.number, d.total, d.date FROM documents d
        WHERE d.client_id = ?2 AND d.project_id IS NULL AND d.status NOT IN ('declined','cancelled') AND d.id NOT IN (SELECT id FROM chain)
          AND d.id NOT IN (SELECT document_id FROM subscription_invoices WHERE document_id IS NOT NULL)
        ORDER BY d.date DESC, d.id DESC LIMIT 20`, p.id, p.client_id) : [],
    ]);
    return c.json({ documents: documents.map(decorate), payments: payments.map(parseExtra), expenses: expenses.map(parseExtra), updates, unlinked });
  });

  // Move to a stage, forwards or back. 'done' means delivered.
  app.post('/api/projects/:id/stage', staffOnly, async (c) => {
    const db = c.env.DB;
    const { stage } = await c.req.json();
    if (stage !== DONE && !STAGES.some((s) => s.id === stage)) fail(400, 'Unknown stage.');
    const p = await load(c);
    if (p.stage === stage) return c.json({ ok: true });
    const from = stageIndex(p.stage);
    const to = stageIndex(stage);
    const dates = parse(p.stage_log);
    if (to > from) dates[STAGES[from].id] = today();
    else STAGES.slice(to).forEach((s) => { delete dates[s.id]; });
    // Only if nobody else moved it in the meantime.
    const r = await run(db, 'UPDATE projects SET stage = ?, stage_log = ? WHERE id = ? AND stage = ?', stage, JSON.stringify(dates), p.id, p.stage);
    if (!r.meta.changes) fail(409, 'This project was just moved by someone else. Please refresh.');
    await log(db, p, 'stage', stage === DONE ? 'Delivered. All stages finished' : to > from ? `${stageName(p.stage)} finished. Now in ${stageName(stage)}` : `Moved back to ${stageName(stage)}`, c.get('user').id);
    return c.json({ ok: true });
  });

  app.post('/api/projects/:id/build', staffOnly, async (c) => {
    const db = c.env.DB;
    const { step, done } = await c.req.json();
    const s = BUILD_STEPS.find((x) => x.id === step);
    if (!s) fail(400, 'Unknown step.');
    const p = await load(c);
    if (!!parse(p.build_steps)[s.id] === !!done) return c.json({ ok: true });
    // Changes one key inside the JSON, so two people ticking different steps don't undo each other.
    if (done) await run(db, 'UPDATE projects SET build_steps = json_set(build_steps, ?, ?) WHERE id = ?', `$.${s.id}`, today(), p.id);
    else await run(db, 'UPDATE projects SET build_steps = json_remove(build_steps, ?) WHERE id = ?', `$.${s.id}`, p.id);
    await log(db, p, 'stage', `Build: ${s.name} ${done ? 'done' : 'opened again'}`, c.get('user').id);
    return c.json({ ok: true });
  });

  app.post('/api/projects/:id/updates', staffOnly, async (c) => {
    const { body } = await c.req.json();
    const text = String(body || '').trim().slice(0, 4000);
    if (!text) fail(400, 'Write an update first.');
    await log(c.env.DB, await load(c), 'note', text, c.get('user').id);
    return c.json({ ok: true });
  });

  app.delete('/api/projects/:id/updates/:update', staffOnly, async (c) => {
    await run(c.env.DB, "DELETE FROM project_updates WHERE id = ? AND project_id = ? AND kind = 'note'", c.req.param('update'), c.req.param('id'));
    return c.json({ ok: true });
  });

  // Put one of the client's documents that has no project under this one.
  app.post('/api/projects/:id/link', staffOnly, async (c) => {
    const { document_id } = await c.req.json();
    const p = await load(c);
    const r = await run(c.env.DB, 'UPDATE documents SET project_id = ? WHERE id = ? AND client_id = ? AND project_id IS NULL', p.id, Number(document_id) || 0, p.client_id);
    if (!r.meta.changes) fail(400, 'This document is already on a project, or belongs to another client.');
    return c.json({ ok: true });
  });
}
