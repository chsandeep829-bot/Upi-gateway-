-- Webhook delivery is not implemented. Keep all stored endpoints inactive.
UPDATE webhook_endpoints SET enabled = 0 WHERE enabled <> 0;
