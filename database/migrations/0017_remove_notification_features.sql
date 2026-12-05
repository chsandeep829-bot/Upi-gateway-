-- Remove notification, MacroDroid, Telegram and notification-webhook data.
-- Historical migration files remain in the repository for reproducible upgrades.
DROP TABLE IF EXISTS notification_event_candidates;
DROP TABLE IF EXISTS notification_test_events;
DROP TABLE IF EXISTS telegram_deliveries;
DROP TABLE IF EXISTS telegram_destinations;
DROP TABLE IF EXISTS macrodroid_events;
DROP TABLE IF EXISTS macrodroid_connections;
DROP TABLE IF EXISTS notification_pairing_rate_limits;
DROP TABLE IF EXISTS notification_pairing_codes;
DROP TABLE IF EXISTS notification_devices;
DROP TABLE IF EXISTS notification_sources;
DROP TABLE IF EXISTS notification_events;
DROP TABLE IF EXISTS webhook_deliveries;
DROP TABLE IF EXISTS webhook_endpoints;

-- Remove indexes and columns used only by notification-based matching.
DROP INDEX IF EXISTS idx_payment_links_reconciliation;
ALTER TABLE payment_links DROP COLUMN matched_event_id;
ALTER TABLE payment_links DROP COLUMN matched_at;
ALTER TABLE payment_links DROP COLUMN verification_status;
