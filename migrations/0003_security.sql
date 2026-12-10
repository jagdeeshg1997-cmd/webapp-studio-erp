-- Login throttling and hashed session ids.
CREATE TABLE IF NOT EXISTS login_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT,
  ip TEXT,
  at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_login_attempts_email ON login_attempts (email, at);
CREATE INDEX IF NOT EXISTS idx_login_attempts_ip ON login_attempts (ip, at);
-- Session ids are now stored as SHA-256 hashes, so old raw ids no longer work. Everyone signs in again once.
DELETE FROM sessions;
-- Leftover from the removed WhatsApp helper.
DROP TABLE IF EXISTS bridge_state;
