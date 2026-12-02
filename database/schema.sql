PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS merchants (
  uid TEXT PRIMARY KEY,
  business_name TEXT NOT NULL CHECK(length(business_name) BETWEEN 2 AND 100),
  contact_name TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL,
  website TEXT NOT NULL DEFAULT '',
  upi_id TEXT NOT NULL DEFAULT '',
  public_merchant_id TEXT UNIQUE,
  payment_merchant_name TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT 'IN',
  currency TEXT NOT NULL DEFAULT 'INR',
  onboarding_status TEXT NOT NULL DEFAULT 'profile_incomplete'
    CHECK(onboarding_status IN ('profile_incomplete', 'profile_complete')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS provider_connections (
  id TEXT PRIMARY KEY,
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  provider_code TEXT NOT NULL,
  display_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'not_configured'
    CHECK(status IN ('not_configured', 'pending', 'connected', 'disabled', 'error')),
  credentials_ciphertext TEXT,
  credentials_key_version INTEGER,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(merchant_uid, provider_code)
);

CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  label TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  last_used_at TEXT,
  expires_at TEXT,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS webhook_endpoints (
  id TEXT PRIMARY KEY,
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  url TEXT NOT NULL,
  secret_ciphertext TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS payment_orders (
  id TEXT PRIMARY KEY,
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  provider_code TEXT NOT NULL,
  provider_order_id TEXT,
  amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL,
  idempotency_key TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(merchant_uid, idempotency_key)
);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  order_id TEXT NOT NULL REFERENCES payment_orders(id),
  provider_transaction_id TEXT,
  amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL,
  provider_payload_json TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  actor_uid TEXT NOT NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_provider_connections_merchant ON provider_connections(merchant_uid);
CREATE INDEX IF NOT EXISTS idx_api_keys_merchant ON api_keys(merchant_uid);
CREATE INDEX IF NOT EXISTS idx_webhooks_merchant ON webhook_endpoints(merchant_uid);
CREATE INDEX IF NOT EXISTS idx_orders_merchant_created ON payment_orders(merchant_uid, created_at);
CREATE INDEX IF NOT EXISTS idx_transactions_merchant_created ON transactions(merchant_uid, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_merchant_created ON audit_events(merchant_uid, created_at);

CREATE TABLE IF NOT EXISTS merchant_assets (
  id TEXT PRIMARY KEY,
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  object_key TEXT NOT NULL UNIQUE,
  filename TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK(size_bytes > 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_merchant_assets_owner ON merchant_assets(merchant_uid, created_at);

-- Test API rate limits: 60 requests per API key per UTC minute.
CREATE TABLE IF NOT EXISTS api_rate_limits (
  api_key_id TEXT PRIMARY KEY REFERENCES api_keys(id) ON DELETE CASCADE,
  window_start INTEGER NOT NULL,
  request_count INTEGER NOT NULL CHECK(request_count >= 0)
);

-- UPI Gateway platform-issued credentials use the UPI_GATEWAY_ namespace.
-- Legacy keys are revoked by migration 0003_upi_gateway_key_prefix.sql.
