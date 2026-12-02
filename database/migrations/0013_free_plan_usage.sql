-- Free plan usage counter. This counts generated payment links/requests,
-- not completed or bank-verified transactions.
CREATE TABLE IF NOT EXISTS merchant_monthly_usage (
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  month_key TEXT NOT NULL,
  payment_links_created INTEGER NOT NULL DEFAULT 0 CHECK(payment_links_created BETWEEN 0 AND 5),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (merchant_uid, month_key)
);
