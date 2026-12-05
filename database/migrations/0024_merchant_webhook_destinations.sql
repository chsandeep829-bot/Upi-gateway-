CREATE TABLE IF NOT EXISTS merchant_webhook_destinations (
  merchant_uid TEXT PRIMARY KEY REFERENCES merchants(uid) ON DELETE CASCADE,
  endpoint_url TEXT NOT NULL DEFAULT '',
  secret_ciphertext TEXT,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
