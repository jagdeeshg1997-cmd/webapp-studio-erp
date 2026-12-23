-- A won lead opens a project. The link stops a second project being made for the same lead.
ALTER TABLE leads ADD COLUMN project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL;
