-- MacroDroid merchant connection and structured incoming-payment observations.
-- These are notification/SMS observations only, never independent settlement proof.
CREATE TABLE IF NOT EXISTS macrodroid_connections (
  id TEXT PRIMARY KEY,
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_seen_at TEXT,
  revoked_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_macrodroid_active_merchant
  ON macrodroid_connections(merchant_uid) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS macrodroid_events (
  id TEXT PRIMARY KEY,
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  connection_id TEXT NOT NULL REFERENCES macrodroid_connections(id) ON DELETE CASCADE,
  event_uid TEXT NOT NULL,
  transaction_ref TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  source_label TEXT NOT NULL DEFAULT 'Bank SMS',
  payer_name TEXT NOT NULL DEFAULT '',
  bank_name TEXT NOT NULL DEFAULT '',
  account_last4 TEXT NOT NULL DEFAULT '',
  occurred_at TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  match_status TEXT NOT NULL DEFAULT 'UNMATCHED'
    CHECK(match_status IN ('UNMATCHED','MATCHED_PROVISIONAL','DUPLICATE','REVIEW_REQUIRED')),
  UNIQUE(merchant_uid, event_uid),
  UNIQUE(merchant_uid, transaction_ref)
);
CREATE INDEX IF NOT EXISTS idx_macrodroid_events_merchant_received
  ON macrodroid_events(merchant_uid, received_at DESC);
