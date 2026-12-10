-- Google Drive backup connection and last-run status (one row). Never included in backups or sent to the browser in full.
CREATE TABLE IF NOT EXISTS backup_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  refresh_token TEXT,
  folder_id TEXT,
  account_email TEXT,
  connected_at TEXT,
  last_at TEXT,
  last_status TEXT,
  last_error TEXT,
  last_file TEXT,
  last_size INTEGER
);
INSERT OR IGNORE INTO backup_state (id) VALUES (1);
