ALTER TABLE instagram_connections ADD COLUMN identity_user_id TEXT;
CREATE INDEX instagram_connections_identity ON instagram_connections (identity_user_id);
DROP TABLE IF EXISTS email_login_links;
