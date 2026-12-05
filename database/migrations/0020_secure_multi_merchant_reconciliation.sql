-- Multi-account merchant routing, review-first Android alert ingestion, webhook logs and refunds.
CREATE TABLE IF NOT EXISTS merchant_payment_accounts (
  id TEXT PRIMARY KEY,
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  provider_code TEXT NOT NULL CHECK(provider_code IN ('phonepe_business','paytm_business','google_pay_business','bharatpe')),
  label TEXT NOT NULL CHECK(length(label) BETWEEN 2 AND 100),
  vpa TEXT NOT NULL CHECK(length(vpa) BETWEEN 3 AND 320),
  merchant_id TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 0 CHECK(active IN (0,1)),
  routing_priority INTEGER NOT NULL DEFAULT 100 CHECK(routing_priority BETWEEN 1 AND 10000),
  provider_connection_ref TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_merchant_payment_accounts_route
  ON merchant_payment_accounts(merchant_uid, active, routing_priority);

ALTER TABLE payment_links ADD COLUMN payment_account_id TEXT REFERENCES merchant_payment_accounts(id);
ALTER TABLE payment_links ADD COLUMN reconciliation_status TEXT NOT NULL DEFAULT 'pending'
  CHECK(reconciliation_status IN ('pending','needs_review','confirmed','rejected'));
ALTER TABLE payment_links ADD COLUMN review_reason TEXT;
ALTER TABLE payment_links ADD COLUMN refund_status TEXT NOT NULL DEFAULT 'none'
  CHECK(refund_status IN ('none','refund_initiated','refunded','failed'));

CREATE TABLE IF NOT EXISTS notification_devices (
  id TEXT PRIMARY KEY,
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  device_label TEXT NOT NULL,
  secret_hash TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  last_seen_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS notification_reconciliation_inbox (
  id TEXT PRIMARY KEY,
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  device_id TEXT NOT NULL REFERENCES notification_devices(id) ON DELETE CASCADE,
  order_ref TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
  utr TEXT,
  provider_package TEXT NOT NULL,
  notification_at TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  decision TEXT NOT NULL CHECK(decision IN ('needs_review','duplicate_utr','no_match','expired','amount_mismatch')),
  payload_hash TEXT NOT NULL,
  UNIQUE(utr)
);
CREATE INDEX IF NOT EXISTS idx_notification_inbox_merchant
  ON notification_reconciliation_inbox(merchant_uid, received_at DESC);

CREATE TABLE IF NOT EXISTS webhook_delivery_logs (
  id TEXT PRIMARY KEY,
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  order_id TEXT,
  event_type TEXT NOT NULL,
  target_url TEXT NOT NULL,
  response_status INTEGER,
  attempt_number INTEGER NOT NULL DEFAULT 1,
  delivered_at TEXT,
  next_retry_at TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_webhook_delivery_merchant
  ON webhook_delivery_logs(merchant_uid, created_at DESC);

CREATE TABLE IF NOT EXISTS payment_refunds (
  id TEXT PRIMARY KEY,
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  order_id TEXT NOT NULL REFERENCES payment_orders(id),
  provider_refund_id TEXT,
  amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
  status TEXT NOT NULL CHECK(status IN ('refund_initiated','refunded','failed')),
  initiated_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_payment_refunds_merchant
  ON payment_refunds(merchant_uid, created_at DESC);

-- Provider transaction identifiers must never be reused across orders.
CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_provider_txn_unique
  ON transactions(provider_transaction_id) WHERE provider_transaction_id IS NOT NULL AND provider_transaction_id <> '';
