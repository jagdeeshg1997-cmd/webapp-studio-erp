-- Branches / franchises. Nothing changes until a branch is added: records without a branch belong to the main office.
CREATE TABLE IF NOT EXISTS branches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  code TEXT UNIQUE,              -- short code used in numbering, e.g. HSR -> WS-HSR-INV-2026-001
  kind TEXT NOT NULL DEFAULT 'branch' CHECK (kind IN ('branch','franchise')),
  address TEXT, city TEXT, state TEXT, pincode TEXT,
  phone TEXT, whatsapp TEXT, email TEXT, gstin TEXT,
  upi_id TEXT, account_name TEXT, bank_name TEXT, account_no TEXT, ifsc TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
ALTER TABLE users ADD COLUMN branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL;
ALTER TABLE documents ADD COLUMN branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL;
ALTER TABLE payments ADD COLUMN branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL;
ALTER TABLE expenses ADD COLUMN branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL;
ALTER TABLE leads ADD COLUMN branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL;
ALTER TABLE projects ADD COLUMN branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_documents_branch ON documents (branch_id);
CREATE INDEX IF NOT EXISTS idx_payments_branch ON payments (branch_id);
