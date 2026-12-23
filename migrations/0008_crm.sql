-- CRM: a fuller lead-to-conversion pipeline, tele-calling and lead capture.
-- SQLite can't change a CHECK constraint in place, so the two lead tables are rebuilt.
-- Every existing row is copied across unchanged (same ids, same stage names), then the copies are dropped.
-- The children table is copied and dropped first, so dropping leads can never cascade into activities.

CREATE TABLE crm_leads_copy AS SELECT * FROM leads;
CREATE TABLE crm_acts_copy AS SELECT * FROM lead_activities;

DROP TABLE lead_activities;
DROP TABLE leads;

CREATE TABLE leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  company TEXT,
  phone TEXT,
  email TEXT,
  city TEXT,
  source_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  service_interest TEXT,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','discovery','qualified','demo','proposal','concept','negotiation','won','lost')),
  value REAL NOT NULL DEFAULT 0,
  follow_up_date TEXT,
  owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
  notes TEXT,
  extra TEXT NOT NULL DEFAULT '{}',
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  -- new in 0008
  priority TEXT NOT NULL DEFAULT 'warm' CHECK (priority IN ('hot','warm','cold')),
  follow_up_time TEXT,
  last_call_at TEXT,
  last_call_outcome TEXT,
  call_attempts INTEGER NOT NULL DEFAULT 0,
  lost_reason TEXT,
  stage_changed_at TEXT,
  channel TEXT NOT NULL DEFAULT 'manual'
);

CREATE TABLE lead_activities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'note',
  body TEXT NOT NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  outcome TEXT
);

INSERT INTO leads (id, name, company, phone, email, city, source_id, service_interest, status, value, follow_up_date, owner_id,
                   client_id, notes, extra, is_demo, created_at, updated_at, stage_changed_at)
SELECT id, name, company, phone, email, city, source_id, service_interest, status, value, follow_up_date, owner_id,
       client_id, notes, extra, is_demo, created_at, updated_at, updated_at
FROM crm_leads_copy;

INSERT INTO lead_activities (id, lead_id, kind, body, user_id, is_demo, created_at)
SELECT id, lead_id, kind, body, user_id, is_demo, created_at FROM crm_acts_copy;

DROP TABLE crm_acts_copy;
DROP TABLE crm_leads_copy;

CREATE INDEX idx_leads_status ON leads(status);
CREATE INDEX idx_leads_owner ON leads(owner_id, follow_up_date);
CREATE INDEX idx_leads_phone ON leads(phone);
CREATE INDEX idx_lead_acts_lead ON lead_activities(lead_id, created_at);
CREATE INDEX idx_lead_acts_kind ON lead_activities(kind, created_at);

-- Bulk imports (spreadsheet uploads and the lead API), so each batch can be traced.
CREATE TABLE lead_imports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  channel TEXT NOT NULL,
  label TEXT,
  added INTEGER NOT NULL DEFAULT 0,
  duplicates INTEGER NOT NULL DEFAULT 0,
  skipped INTEGER NOT NULL DEFAULT 0,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Throttle for the public website form endpoint.
CREATE TABLE IF NOT EXISTS capture_hits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ip TEXT,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_capture_hits ON capture_hits(ip, at);

-- Secrets and sync state for lead capture, kept out of the settings table (which staff can read).
CREATE TABLE crm_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  api_key_hash TEXT,
  api_key_hint TEXT,
  sheet_synced_at TEXT,
  sheet_result TEXT,
  rr_last_user INTEGER
);
INSERT INTO crm_state (id) VALUES (1);
