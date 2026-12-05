-- MivoPay checkout and provider-confirmed settlement fields.
-- The original payment-link amount remains the merchant's requested amount;
-- gateway_amount_minor stores MivoPay's exact amount after unique-paise matching.
ALTER TABLE payment_links ADD COLUMN gateway_order_id TEXT;
ALTER TABLE payment_links ADD COLUMN gateway_pay_url TEXT;
ALTER TABLE payment_links ADD COLUMN gateway_qr_url TEXT;
ALTER TABLE payment_links ADD COLUMN gateway_check_url TEXT;
ALTER TABLE payment_links ADD COLUMN gateway_amount_minor INTEGER;
ALTER TABLE payment_links ADD COLUMN gateway_expires_at INTEGER;
ALTER TABLE payment_links ADD COLUMN gateway_utr TEXT;
ALTER TABLE payment_links ADD COLUMN gateway_paid_at INTEGER;
ALTER TABLE payment_links ADD COLUMN gateway_payment_order_id TEXT REFERENCES payment_orders(id);
ALTER TABLE payment_links ADD COLUMN gateway_create_state TEXT NOT NULL DEFAULT 'not_started'
  CHECK(gateway_create_state IN ('not_started','creating','created','unknown'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_links_mivopay_order
  ON payment_links(gateway_order_id) WHERE gateway_order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_payment_links_mivopay_pending
  ON payment_links(gateway_create_state, gateway_order_id, status);

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_orders_provider_order
  ON payment_orders(provider_code, provider_order_id)
  WHERE provider_order_id IS NOT NULL;
