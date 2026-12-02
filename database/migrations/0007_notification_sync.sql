-- Notification metadata only. Never store notification titles, bodies, OTPs,
-- UTRs, account numbers, payment references or images in these tables.
CREATE TABLE IF NOT EXISTS notification_sources (
  id TEXT PRIMARY KEY,
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('upi', 'provider')),
  package_name TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(merchant_uid, device_id, category, package_name)
);

CREATE TABLE IF NOT EXISTS notification_events (
  event_id TEXT NOT NULL,
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('upi', 'provider')),
  package_name TEXT NOT NULL,
  posted_at INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(merchant_uid, event_id)
);

CREATE INDEX IF NOT EXISTS idx_notification_sources_merchant
  ON notification_sources(merchant_uid, device_id, category);
CREATE INDEX IF NOT EXISTS idx_notification_events_merchant_created
  ON notification_events(merchant_uid, created_at DESC);
