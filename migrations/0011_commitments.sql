-- Commitments given to clients and leads (demos, call backs, quotations to send, deliveries...) with reminders.
-- date/time, remind_at, nudge_at and the *_at markers below are India time, "YYYY-MM-DD HH:MM".
CREATE TABLE commitments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL DEFAULT 'other',
  title TEXT NOT NULL,
  contact TEXT,                  -- who it was promised to; kept even if the client or lead is deleted
  phone TEXT,                    -- only for someone who is not a client or lead
  client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
  lead_id INTEGER REFERENCES leads(id) ON DELETE SET NULL,
  date TEXT NOT NULL,
  time TEXT,
  remind_before INTEGER NOT NULL DEFAULT 60,  -- minutes
  owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','cancelled')),
  closed_at TEXT,
  moved_count INTEGER NOT NULL DEFAULT 0,
  remind_at TEXT,                -- next reminder to send; NULL when none is waiting
  nudge_at TEXT,                 -- "still open" reminder after the due time; NULL once sent
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_commitments_open ON commitments(status, date);

-- Phones and computers that switched notifications on.
CREATE TABLE push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  seen_id INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- What each notification says. The push itself carries no text, so client names never pass through Google or Apple;
-- the device fetches the text from the ERP with the user's own login.
CREATE TABLE push_alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  commitment_id INTEGER REFERENCES commitments(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_push_alerts_user ON push_alerts(user_id, id);
-- The server's own push key (made on first use) and the day the last morning summary went out.
CREATE TABLE push_state (id INTEGER PRIMARY KEY CHECK (id = 1), public_key TEXT, private_jwk TEXT, last_digest TEXT);
INSERT INTO push_state (id) VALUES (1);
