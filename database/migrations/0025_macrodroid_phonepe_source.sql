-- Allow PhonePe events in the MacroDroid archive without discarding existing events.
-- Rebuild the table because SQLite cannot alter an existing CHECK constraint.
CREATE TABLE macrodroid_forwarded_events_rebuild (
  id TEXT PRIMARY KEY,
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  connection_id TEXT NOT NULL REFERENCES macrodroid_connections(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('google_pay', 'bank_sms', 'phonepe')),
  app_name TEXT,
  sender TEXT,
  title TEXT,
  message TEXT NOT NULL,
  received_at TEXT,
  device_label TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
INSERT INTO macrodroid_forwarded_events_rebuild
  (id, merchant_uid, connection_id, source, app_name, sender, title, message, received_at, device_label, created_at)
SELECT
  id, merchant_uid, connection_id, source, app_name, sender, title, message, received_at, device_label, created_at
FROM macrodroid_forwarded_events;
DROP TABLE macrodroid_forwarded_events;
ALTER TABLE macrodroid_forwarded_events_rebuild RENAME TO macrodroid_forwarded_events;
CREATE INDEX IF NOT EXISTS idx_macrodroid_forwarded_events_merchant_created
  ON macrodroid_forwarded_events(merchant_uid, created_at DESC);
