-- Paid-plan requests are recorded for review. This does not activate billing
-- or grant paid entitlements; activation requires a verified billing workflow.
CREATE TABLE IF NOT EXISTS merchant_plan_requests (
  id TEXT PRIMARY KEY,
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  plan_code TEXT NOT NULL CHECK(plan_code IN ('starter', 'growth', 'business_pro')),
  billing_cycle TEXT NOT NULL CHECK(billing_cycle IN ('monthly', 'yearly')),
  quoted_price_inr INTEGER NOT NULL CHECK(quoted_price_inr > 0),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending', 'approved', 'rejected', 'cancelled')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  reviewed_at TEXT,
  reviewed_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_plan_requests_merchant_created
  ON merchant_plan_requests(merchant_uid, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_plan_requests_status_created
  ON merchant_plan_requests(status, created_at);
