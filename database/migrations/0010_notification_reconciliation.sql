-- Provisional notification reconciliation and order-scoped candidate tracking.
-- Notification signals are not proof of bank or payment-provider settlement.
ALTER TABLE payment_links ADD COLUMN order_ref TEXT;
ALTER TABLE payment_links ADD COLUMN verification_status TEXT NOT NULL DEFAULT 'PENDING';
ALTER TABLE payment_links ADD COLUMN matched_event_id TEXT;
ALTER TABLE payment_links ADD COLUMN matched_at INTEGER;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_links_order_ref
  ON payment_links(order_ref) WHERE order_ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_payment_links_reconciliation
  ON payment_links(merchant_uid, status, verification_status, amount_minor);

ALTER TABLE notification_events ADD COLUMN event_uid TEXT;
ALTER TABLE notification_events ADD COLUMN sanitized_text TEXT;
ALTER TABLE notification_events ADD COLUMN amount_minor INTEGER;
ALTER TABLE notification_events ADD COLUMN extracted_ref TEXT;
ALTER TABLE notification_events ADD COLUMN payer_hint TEXT;
ALTER TABLE notification_events ADD COLUMN match_status TEXT NOT NULL DEFAULT 'UNMATCHED';
ALTER TABLE notification_events ADD COLUMN matched_link_id TEXT;
ALTER TABLE notification_events ADD COLUMN resolved_at INTEGER;

CREATE UNIQUE INDEX IF NOT EXISTS idx_notification_events_device_uid
  ON notification_events(device_id, event_uid) WHERE event_uid IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_notification_events_match_status
  ON notification_events(merchant_uid, match_status, posted_at DESC);

-- Candidate mapping prevents one customer's notification from appearing on another
-- customer's checkout merely because the amount is the same.
CREATE TABLE IF NOT EXISTS notification_event_candidates (
  event_id TEXT NOT NULL,
  merchant_uid TEXT NOT NULL,
  payment_link_id TEXT NOT NULL,
  candidate_reason TEXT NOT NULL CHECK(candidate_reason IN ('AMOUNT_WINDOW','ORDER_REF_MISMATCH','EXPIRED_GRACE')),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (event_id, payment_link_id)
);

CREATE INDEX IF NOT EXISTS idx_event_candidates_link
  ON notification_event_candidates(merchant_uid, payment_link_id, created_at DESC);
