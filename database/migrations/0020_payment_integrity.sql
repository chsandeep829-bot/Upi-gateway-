CREATE TABLE payment_links_integrity (
 id TEXT PRIMARY KEY, merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
 token_hash TEXT NOT NULL UNIQUE, token_ciphertext TEXT NOT NULL, order_ref TEXT,
 amount_minor INTEGER NOT NULL CHECK(amount_minor BETWEEN 100 AND 100000000),
 currency TEXT NOT NULL DEFAULT 'INR' CHECK(currency='INR'), customer_name TEXT NOT NULL DEFAULT '',
 description TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','cancelled','expired')),
 expires_at TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 payment_status TEXT NOT NULL DEFAULT 'pending' CHECK(payment_status IN ('pending','pending_verification','paid','failed','expired','needs_review','refund_initiated','refunded')),
 provider_transaction_id TEXT, utr TEXT, paid_at TEXT, last_reconciled_at TEXT
);
INSERT INTO payment_links_integrity
(id,merchant_uid,token_hash,token_ciphertext,order_ref,amount_minor,currency,customer_name,description,status,expires_at,created_at,updated_at,payment_status,provider_transaction_id,paid_at,last_reconciled_at)
SELECT id,merchant_uid,token_hash,token_ciphertext,order_ref,amount_minor,currency,customer_name,description,status,expires_at,created_at,updated_at,
CASE WHEN payment_status IN ('pending','paid','failed') THEN payment_status ELSE 'pending' END,
provider_transaction_id,paid_at,last_reconciled_at FROM payment_links;
DROP TABLE payment_links;
ALTER TABLE payment_links_integrity RENAME TO payment_links;
CREATE INDEX IF NOT EXISTS idx_payment_links_merchant_created ON payment_links(merchant_uid,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_links_expiry ON payment_links(status,expires_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_links_order_ref ON payment_links(order_ref) WHERE order_ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_payment_links_payment_status ON payment_links(merchant_uid,payment_status,created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_links_provider_txn_unique ON payment_links(provider_transaction_id) WHERE provider_transaction_id IS NOT NULL AND provider_transaction_id<>'';
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_links_utr_unique ON payment_links(utr) WHERE utr IS NOT NULL AND utr<>'';
ALTER TABLE payment_orders ADD COLUMN expires_at TEXT;
ALTER TABLE payment_orders ADD COLUMN provider_account_id TEXT;
ALTER TABLE payment_orders ADD COLUMN provider_transaction_id TEXT;
ALTER TABLE payment_orders ADD COLUMN utr TEXT;
UPDATE payment_orders SET expires_at=(SELECT expires_at FROM payment_links WHERE payment_links.id=payment_orders.id) WHERE expires_at IS NULL;
-- payment_reconciliation_events already has PRIMARY KEY(provider_code, provider_event_id).
