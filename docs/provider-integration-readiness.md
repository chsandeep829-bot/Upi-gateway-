# Provider integration and production readiness

## Merchant accounts and routing

Migration 0020 adds `merchant_payment_accounts` for multiple business VPAs per merchant, including provider type, label, MID, active state and priority. Supported labels are PhonePe Business, Paytm for Business, Google Pay for Business and BharatPe.

The records are merchant routing metadata only. A VPA/MID does not grant API access and does not prove settlement. A live provider route is eligible only after the provider has officially onboarded the merchant and a provider-specific server adapter has been configured with credentials in deployment secrets.

Do not put provider API credentials or webhook secrets in browser state, public database columns, QR payloads, URLs, logs or mobile app source. The current schema intentionally stores no raw provider secret.

## Payment state machine

- `pending`: order created, payment not yet verified.
- `needs_review`: companion alert, amount mismatch, late alert, duplicate UTR or ambiguous evidence needs human/provider investigation.
- `paid`: only an authorized server-side PSP webhook/status API confirms exact order, merchant, INR amount and provider transaction ID.
- `failed`: only an authoritative provider result may set failure.
- `refund_initiated` / `refunded`: refund lifecycle states; they must be driven by the authorized PSP/bank refund API, not a simulated transfer.

The browser's UPI return callback, QR scan, countdown, screenshot, or customer-provided UTR is never payment proof.

## Webhook contract

The existing `POST /api/webhooks/payments` endpoint is a generic HMAC adapter. Its header and body are a sample contract, not a plug-and-play implementation for every PSP. Each provider requires its documented raw-body signature/checksum validation, event mapping, merchant account validation, amount/currency comparison, idempotency, and (where supported) server-side status lookup. Configure a separate secret and adapter per provider/account before accepting live payments.

## What remains before production launch

1. Complete official merchant onboarding and obtain provider API access.
2. Implement each selected provider's official create-order, status-query, webhook signature and refund API adapter.
3. Add authenticated merchant account CRUD, secret vault/encryption, and routing policy with provider health checks.
4. Add authenticated device pairing/unpairing and per-device key provisioning using Android Keystore.
5. Add webhook delivery outbox, bounded retries, dead-letter inspection and signed merchant callbacks.
6. Apply migration 0020 to Turso and run the complete sandbox and security test suite.
7. Complete legal, compliance, privacy, incident response and operational reviews appropriate to the business model.

Until those steps are complete, the application is a development foundation and must not be represented as a production-ready live payment aggregator.
