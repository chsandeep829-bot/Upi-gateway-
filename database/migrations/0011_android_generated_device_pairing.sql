CREATE TABLE IF NOT EXISTS notification_device_pairing_requests (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL,
  code_hash TEXT NOT NULL UNIQUE,
  token_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  merchant_uid TEXT REFERENCES merchants(uid) ON DELETE CASCADE,
  claimed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_notification_device_pairing_expiry
  ON notification_device_pairing_requests(expires_at, claimed_at);
