-- Subscription tiers are software-access plans only. Paid upgrades remain pending
-- until a separately authorized subscription payment process is implemented.
CREATE TABLE IF NOT EXISTS merchant_subscriptions (
  merchant_uid TEXT PRIMARY KEY REFERENCES merchants(uid) ON DELETE CASCADE,
  plan_code TEXT NOT NULL DEFAULT 'free' CHECK(plan_code IN ('free','starter','growth','business')),
  billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK(billing_cycle IN ('monthly','yearly')),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','pending','cancelled')),
  pending_plan_code TEXT CHECK(pending_plan_code IS NULL OR pending_plan_code IN ('starter','growth','business')),
  pending_billing_cycle TEXT CHECK(pending_billing_cycle IS NULL OR pending_billing_cycle IN ('monthly','yearly')),
  current_period_end TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

INSERT OR IGNORE INTO merchant_subscriptions (merchant_uid, plan_code, billing_cycle, status)
SELECT uid, 'free', 'monthly', 'active' FROM merchants;

-- Expand the existing monthly usage counter beyond the original Free-plan limit.
ALTER TABLE merchant_monthly_usage RENAME TO merchant_monthly_usage_legacy;
CREATE TABLE merchant_monthly_usage (
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  month_key TEXT NOT NULL,
  payment_links_created INTEGER NOT NULL DEFAULT 0 CHECK(payment_links_created BETWEEN 0 AND 1000000),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (merchant_uid, month_key)
);
INSERT INTO merchant_monthly_usage (merchant_uid, month_key, payment_links_created, updated_at)
SELECT merchant_uid, month_key, payment_links_created, updated_at FROM merchant_monthly_usage_legacy;
DROP TABLE merchant_monthly_usage_legacy;
