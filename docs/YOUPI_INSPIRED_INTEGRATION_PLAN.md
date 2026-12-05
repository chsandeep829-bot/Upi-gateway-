# Merchant integration plan

## Product architecture

- Keep Firebase Authentication as the sign-in system.
- Keep Turso/libSQL as the source of truth for merchants, payment links, provider connections, orders and transaction records.
- Keep Backblaze B2 private for merchant-owned non-sensitive assets.
- Keep all provider secrets server-side and encrypted at rest.

## Connect Merchant

The merchant dashboard lets an authenticated business select a payment provider and enter the credentials issued to that business by the provider's official merchant onboarding process.

Initial provider catalog:
- Paytm Payment Gateway
- PhonePe Payment Gateway
- BharatPe (only where official API access is issued)
- Razorpay
- Cashfree Payments
- PayU
- CCAvenue
- Easebuzz
- Instamojo
- Other provider (custom metadata only)

Google Pay, PhonePe UPI, Paytm UPI and BHIM are customer-facing UPI applications. They can scan a merchant UPI QR or open a UPI intent; they are not interchangeable merchant gateway APIs.

Saving credentials records a pending connection. It does not imply that an API adapter exists, that the provider has approved the merchant, or that live payments can be processed.

## Provider adapter requirements

For each provider, implement only against its official merchant API documentation and authorized credentials:
- sandbox and production environments;
- server-side order creation;
- request signing/authentication exactly as specified by the provider;
- verified inbound webhook or authenticated status lookup;
- replay protection, idempotency and duplicate handling;
- exact merchant, order, amount and currency matching;
- explicit failure, expiry, refund and settlement states.

Only a verified server-side provider result may transition an order to paid. A UPI app return, QR scan, screenshot, customer statement or entered reference is not proof of payment.

## Security and operations

- Never collect UPI PINs, OTPs, personal banking passwords or consumer-app logins.
- Encrypt provider API credentials using the server-side application encryption key.
- Never return stored credentials to the browser after saving.
- Record provider connection changes in the audit log without storing secret values.
- Test with provider sandbox accounts before any production activation.
- Complete applicable merchant onboarding and compliance requirements before live processing.
