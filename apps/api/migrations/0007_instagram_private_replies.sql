CREATE TABLE instagram_private_replies (
  account_id TEXT NOT NULL,
  comment_id TEXT NOT NULL,
  sent INTEGER NOT NULL DEFAULT 0 CHECK (sent IN (0, 1)),
  PRIMARY KEY (account_id, comment_id)
);
