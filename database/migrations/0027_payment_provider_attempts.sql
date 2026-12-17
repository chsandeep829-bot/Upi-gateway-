-- Keep Razorpay checkout attempts separate from the canonical UPI payment order.
-- A single payment link can offer both Gateway UPI and Razorpay without overwriting
-- the existing UPI order reference/provider while a Razorpay checkout is pending.
CREATE TABLE IF NOT EXISTS payment_provider_attempts (
  id TEXT PRIMARY KEY,
  payment_link_id TEXT NOT NULL REFERENCES payment_links(id) ON DELETE CASCADE,
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  provider_code TEXT NOT NULL,
  provider_order_id TEXT NOT NULL UNIQUE,
  amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'created',
  provider_transaction_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_payment_attempts_link_provider
  ON payment_provider_attempts(payment_link_id, merchant_uid, provider_code, status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_attempts_provider_txn
  ON payment_provider_attempts(provider_code, provider_transaction_id)
  WHERE provider_transaction_id IS NOT NULL AND provider_transaction_id <> '';
