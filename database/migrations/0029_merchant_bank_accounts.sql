CREATE TABLE IF NOT EXISTS merchant_bank_accounts (
  uid TEXT PRIMARY KEY,
  account_number_encrypted TEXT NOT NULL,
  account_number_last4 TEXT NOT NULL CHECK(length(account_number_last4) = 4),
  ifsc TEXT NOT NULL CHECK(length(ifsc) = 11),
  bank_name TEXT NOT NULL,
  branch_name TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT '',
  account_holder_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'verified'
    CHECK(status IN ('verified')),
  validation_scope TEXT NOT NULL DEFAULT 'account_format_and_ifsc',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_merchant_bank_accounts_updated
  ON merchant_bank_accounts(updated_at DESC);
