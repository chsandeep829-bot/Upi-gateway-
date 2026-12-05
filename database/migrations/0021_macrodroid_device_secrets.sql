-- Reintroduce a narrowly scoped MacroDroid device credential after notification features were removed.
-- Tokens are high-entropy, shown once, and stored only as SHA-256 hashes.
CREATE TABLE IF NOT EXISTS macrodroid_connections (
  id TEXT PRIMARY KEY,
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  token_prefix TEXT NOT NULL,
  device_label TEXT NOT NULL DEFAULT 'MacroDroid Android device',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_seen_at TEXT,
  last_notification_at TEXT,
  revoked_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_macrodroid_active_merchant
  ON macrodroid_connections(merchant_uid) WHERE revoked_at IS NULL;
