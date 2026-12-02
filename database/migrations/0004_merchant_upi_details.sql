-- Store merchant-owned UPI display details for the public payment-details page.
ALTER TABLE merchants ADD COLUMN upi_id TEXT NOT NULL DEFAULT '';
ALTER TABLE merchants ADD COLUMN public_merchant_id TEXT;
ALTER TABLE merchants ADD COLUMN payment_merchant_name TEXT NOT NULL DEFAULT '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_merchants_public_merchant_id ON merchants(public_merchant_id) WHERE public_merchant_id IS NOT NULL AND public_merchant_id <> '';
