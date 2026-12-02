-- Enforce the new UPI_GATEWAY_ namespace for platform-issued test API keys.
-- Old upg_test_ keys cannot be reconstructed or safely renamed because only hashes are stored.
-- Revoke them so merchants can create replacement UPI_GATEWAY_TEST_ keys.
UPDATE api_keys
SET revoked_at = COALESCE(revoked_at, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
WHERE key_prefix NOT LIKE 'UPI_GATEWAY_TEST_%';
