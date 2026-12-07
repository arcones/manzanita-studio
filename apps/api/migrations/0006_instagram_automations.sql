CREATE TABLE IF NOT EXISTS instagram_automations (
  account_id TEXT NOT NULL,
  media_id TEXT NOT NULL,
  configuration TEXT NOT NULL,
  PRIMARY KEY (account_id, media_id)
);

CREATE TABLE instagram_automations_current (
  account_id TEXT NOT NULL,
  media_id TEXT NOT NULL,
  configuration TEXT NOT NULL,
  PRIMARY KEY (account_id, media_id)
);

INSERT INTO instagram_automations_current (account_id, media_id, configuration)
SELECT account_id, media_id, configuration FROM instagram_automations;

DROP TABLE instagram_automations;
ALTER TABLE instagram_automations_current RENAME TO instagram_automations;
DROP TABLE IF EXISTS email_login_links;
DROP TABLE IF EXISTS meta_sessions;
DROP TABLE IF EXISTS instagram_connections;
