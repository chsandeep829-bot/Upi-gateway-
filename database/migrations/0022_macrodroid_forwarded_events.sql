-- Store only explicitly forwarded payment-alert text for the signed-in merchant's inbox.
-- OTP-like content is filtered at ingestion; events are never treated as proof of payment.
CREATE TABLE IF NOT EXISTS macrodroid_forwarded_events (
  id TEXT PRIMARY KEY,
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  connection_id TEXT NOT NULL REFERENCES macrodroid_connections(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('google_pay', 'bank_sms')),
  app_name TEXT,
  sender TEXT,
  title TEXT,
  message TEXT NOT NULL,
  received_at TEXT,
  device_label TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_macrodroid_events_merchant_created
  ON macrodroid_forwarded_events(merchant_uid, created_at DESC);
