CREATE TABLE instagram_resource_deliveries (
  delivery_key TEXT PRIMARY KEY NOT NULL,
  sent INTEGER NOT NULL DEFAULT 0 CHECK (sent IN (0, 1))
);
