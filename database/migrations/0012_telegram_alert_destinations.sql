CREATE TABLE IF NOT EXISTS telegram_destinations (
  id TEXT PRIMARY KEY,
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  chat_id TEXT NOT NULL,
  bot_token_ciphertext TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(merchant_uid, chat_id)
);
CREATE TABLE IF NOT EXISTS telegram_deliveries (
  id TEXT PRIMARY KEY,
  destination_id TEXT NOT NULL REFERENCES telegram_destinations(id) ON DELETE CASCADE,
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  event_id TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','processing','succeeded','failed')),
  attempt_count INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(destination_id, event_id)
);
CREATE INDEX IF NOT EXISTS idx_telegram_deliveries_pending ON telegram_deliveries(status, next_attempt_at);
