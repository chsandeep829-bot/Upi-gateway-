-- Rebuild payment_links without retired MivoPay and notification reconciliation fields.
-- Preserve existing active links, merchant ownership and order references.
DROP TABLE IF EXISTS payment_links_clean;
CREATE TABLE payment_links_clean (
  id TEXT PRIMARY KEY,
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  token_ciphertext TEXT NOT NULL,
  order_ref TEXT,
  amount_minor INTEGER NOT NULL CHECK(amount_minor BETWEEN 100 AND 100000000),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK(currency = 'INR'),
  customer_name TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'cancelled', 'expired')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

INSERT INTO payment_links_clean
  (id, merchant_uid, token_hash, token_ciphertext, order_ref, amount_minor, currency,
   customer_name, description, status, expires_at, created_at, updated_at)
SELECT id, merchant_uid, token_hash, token_ciphertext, order_ref, amount_minor, currency,
       customer_name, description, status, expires_at, created_at, updated_at
FROM payment_links;

DROP TABLE payment_links;
ALTER TABLE payment_links_clean RENAME TO payment_links;

CREATE INDEX IF NOT EXISTS idx_payment_links_merchant_created ON payment_links(merchant_uid, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_links_expiry ON payment_links(status, expires_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_links_order_ref ON payment_links(order_ref) WHERE order_ref IS NOT NULL;

DELETE FROM provider_connections WHERE provider_code = 'mivopay';
