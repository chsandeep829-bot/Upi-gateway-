CREATE TABLE IF NOT EXISTS contribution_campaigns (
  id TEXT PRIMARY KEY,
  merchant_uid TEXT NOT NULL REFERENCES merchants(uid) ON DELETE CASCADE,
  public_slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  upi_id TEXT NOT NULL,
  payee_name TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_contribution_campaigns_owner ON contribution_campaigns(merchant_uid, created_at DESC);
CREATE TABLE IF NOT EXISTS contributions (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES contribution_campaigns(id) ON DELETE CASCADE,
  contributor_name TEXT NOT NULL DEFAULT 'Contributor',
  amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
  transaction_ref TEXT,
  notification_hash TEXT NOT NULL,
  notification_text TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(campaign_id, notification_hash)
);
CREATE INDEX IF NOT EXISTS idx_contributions_campaign_created ON contributions(campaign_id, created_at DESC);
