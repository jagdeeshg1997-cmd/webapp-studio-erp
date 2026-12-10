-- Outgoing PDFs on WhatsApp and email. WhatsApp jobs wait here until the WhatsApp helper picks them up.
CREATE TABLE outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp','email')),
  ref_type TEXT NOT NULL CHECK (ref_type IN ('document','receipt')),
  ref_id INTEGER NOT NULL,
  number TEXT,
  to_addr TEXT NOT NULL,
  subject TEXT,
  message TEXT,
  filename TEXT NOT NULL,
  pdf TEXT,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sending','sent','failed')),
  error TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  claimed_at TEXT,
  sent_at TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_outbox_ref ON outbox(ref_type, ref_id);
CREATE INDEX idx_outbox_status ON outbox(channel, status);

CREATE TABLE bridge_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  state TEXT NOT NULL DEFAULT 'offline',
  qr TEXT,
  linked_as TEXT,
  command TEXT,
  last_seen TEXT
);
INSERT INTO bridge_state (id) VALUES (1);
