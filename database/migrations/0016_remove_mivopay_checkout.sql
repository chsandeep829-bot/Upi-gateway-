-- Remove MivoPay-specific checkout state while preserving generic payment orders.
DROP INDEX IF EXISTS idx_payment_links_mivopay_order;
DROP INDEX IF EXISTS idx_payment_links_mivopay_pending;

ALTER TABLE payment_links DROP COLUMN gateway_order_id;
ALTER TABLE payment_links DROP COLUMN gateway_pay_url;
ALTER TABLE payment_links DROP COLUMN gateway_qr_url;
ALTER TABLE payment_links DROP COLUMN gateway_check_url;
ALTER TABLE payment_links DROP COLUMN gateway_amount_minor;
ALTER TABLE payment_links DROP COLUMN gateway_expires_at;
ALTER TABLE payment_links DROP COLUMN gateway_utr;
ALTER TABLE payment_links DROP COLUMN gateway_paid_at;
ALTER TABLE payment_links DROP COLUMN gateway_payment_order_id;
ALTER TABLE payment_links DROP COLUMN gateway_create_state;

DELETE FROM provider_connections WHERE provider_code = 'mivopay';
