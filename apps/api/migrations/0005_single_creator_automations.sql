CREATE TABLE instagram_automations_without_connection (
  account_id TEXT NOT NULL,
  media_id TEXT NOT NULL,
  configuration TEXT NOT NULL,
  PRIMARY KEY (account_id, media_id)
);

INSERT INTO instagram_automations_without_connection (account_id, media_id, configuration)
SELECT account_id, media_id, configuration FROM instagram_automations;

DROP TABLE instagram_automations;
ALTER TABLE instagram_automations_without_connection RENAME TO instagram_automations;
