-- Generic signed payment-event intake and explicit operator review.
CREATE TABLE IF NOT EXISTS webhook_events (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  order_ref TEXT NOT NULL,
  order_id TEXT,
  merchant_uid TEXT REFERENCES merchants(uid) ON DELETE CASCADE,
  amount_minor INTEGER NOT NULL,
  currency TEXT NOT NULL,
  transaction_id TEXT NOT NULL,
  provider_code TEXT NOT NULL,
  merchant_account_id TEXT NOT NULL,
  review_status TEXT NOT NULL DEFAULT 'needs_review',
  raw_payload TEXT NOT NULL DEFAULT '',
  operator_reviewed_at TEXT,
  operator_reviewed_by TEXT,
  operator_review_note TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_webhook_events_order_ref ON webhook_events(order_ref);
CREATE INDEX IF NOT EXISTS idx_webhook_events_created_at ON webhook_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_webhook_events_merchant_review ON webhook_events(merchant_uid, review_status, created_at DESC);

ALTER TABLE payment_orders ADD COLUMN reconciliation_status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE payment_orders ADD COLUMN webhook_transaction_id TEXT;
ALTER TABLE payment_orders ADD COLUMN operator_review_status TEXT NOT NULL DEFAULT 'unreviewed';
ALTER TABLE payment_orders ADD COLUMN operator_reviewed_at TEXT;
ALTER TABLE payment_orders ADD COLUMN operator_reviewed_by TEXT;

ALTER TABLE payment_orders ADD COLUMN webhook_provider_code TEXT;
UPDATE payment_orders SET provider_account_id = (SELECT COALESCE(NULLIF(m.public_merchant_id,''), m.uid) FROM merchants m WHERE m.uid=payment_orders.merchant_uid) WHERE provider_account_id IS NULL OR provider_account_id='';
