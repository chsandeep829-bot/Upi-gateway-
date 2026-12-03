CREATE TABLE IF NOT EXISTS notification_test_events (
  event_id TEXT NOT NULL,
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  event_type TEXT NOT NULL DEFAULT 'TEST_NOTIFICATION' CHECK(event_type = 'TEST_NOTIFICATION'),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(merchant_uid, event_id)
);

CREATE INDEX IF NOT EXISTS idx_notification_test_events_merchant_created
  ON notification_test_events(merchant_uid, created_at);
