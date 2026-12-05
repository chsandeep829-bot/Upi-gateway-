-- Server-backed order reconciliation for UPI checkout links.
ALTER TABLE payment_links ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'pending'
  CHECK(payment_status IN ('pending','paid','failed'));
ALTER TABLE payment_links ADD COLUMN provider_transaction_id TEXT;
ALTER TABLE payment_links ADD COLUMN paid_at TEXT;
ALTER TABLE payment_links ADD COLUMN last_reconciled_at TEXT;

-- Backfill server-side order records for checkout links created before this migration.
INSERT OR IGNORE INTO payment_orders
  (id, merchant_uid, provider_code, provider_order_id, amount_minor, currency, status)
SELECT id, merchant_uid, 'upi_intent', order_ref, amount_minor, currency, 'pending'
FROM payment_links WHERE order_ref IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payment_links_payment_status
  ON payment_links(merchant_uid, payment_status, created_at DESC);

CREATE TABLE IF NOT EXISTS payment_reconciliation_events (
  provider_code TEXT NOT NULL,
  provider_event_id TEXT NOT NULL,
  order_ref TEXT NOT NULL,
  event_type TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY(provider_code, provider_event_id)
);
CREATE INDEX IF NOT EXISTS idx_reconciliation_events_order_ref
  ON payment_reconciliation_events(order_ref, received_at DESC);
