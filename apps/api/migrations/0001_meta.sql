CREATE TABLE IF NOT EXISTS instagram_connections (
  account_id TEXT PRIMARY KEY NOT NULL,
  encrypted_account TEXT NOT NULL,
  token_expires_at INTEGER,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS meta_sessions (
  session_hash TEXT PRIMARY KEY NOT NULL,
  encrypted_accounts TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS meta_sessions_expiry ON meta_sessions (expires_at);
