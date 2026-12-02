-- Shareable merchant checkout links. Tokens are hashed for lookup and encrypted for
-- authenticated merchant-side re-display; the raw token is never stored in plaintext.
CREATE TABLE IF NOT EXISTS payment_links (
  id TEXT PRIMARY KEY,
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  token_ciphertext TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK(amount_minor BETWEEN 100 AND 100000000),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK(currency = 'INR'),
  customer_name TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'cancelled', 'expired')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_payment_links_merchant_created
  ON payment_links(merchant_uid, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_links_expiry
  ON payment_links(status, expires_at);
