CREATE TABLE IF NOT EXISTS instagram_automations (
  account_id TEXT NOT NULL REFERENCES instagram_connections (account_id),
  media_id TEXT NOT NULL,
  configuration TEXT NOT NULL,
  PRIMARY KEY (account_id, media_id)
);
