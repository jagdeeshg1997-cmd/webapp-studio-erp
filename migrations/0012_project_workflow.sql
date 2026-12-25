-- Project workflow: the stage a project is in, the Build checklist, and an updates feed.
-- stage_log and build_steps are JSON objects of { stage or step: date it was finished }.
ALTER TABLE projects ADD COLUMN stage TEXT NOT NULL DEFAULT 'idea';
ALTER TABLE projects ADD COLUMN stage_log TEXT NOT NULL DEFAULT '{}';
ALTER TABLE projects ADD COLUMN build_steps TEXT NOT NULL DEFAULT '{}';
-- Projects already completed went through the whole workflow.
UPDATE projects SET stage = 'done' WHERE status = 'completed';

CREATE TABLE project_updates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'note',   -- note: written by a person; stage: added when the workflow moves
  body TEXT NOT NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_project_updates ON project_updates(project_id, id);

-- Payments out, and advances with no invoice, can belong to a project. A payment on a document follows the document's project.
ALTER TABLE payments ADD COLUMN project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL;
-- Follow-ups set from a project page show there as well as on the calendar.
ALTER TABLE commitments ADD COLUMN project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL;
