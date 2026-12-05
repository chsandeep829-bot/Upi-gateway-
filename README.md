# UPI Gateway

A merchant-facing UPI payment integration console built with Next.js, Firebase Authentication, Turso (libSQL), and private Backblaze B2 object storage.

## Architecture
- **Firebase Authentication:** email/password and Google sign-in.
- **Turso:** merchant records, provider connection metadata, API-key hashes, webhook configuration, payment orders, transaction records and audit events.
- **Backblaze B2:** private object storage for non-sensitive merchant assets. Use short-lived presigned URLs; never store payment credentials or UPI PINs in B2.
- **Next.js server routes:** verify Firebase ID tokens, enforce merchant ownership, access Turso, encrypt provider secrets, and communicate with approved payment providers.

## Current status
The authentication UI and merchant dashboard include merchant profiles, API-key lifecycle management, encrypted provider-credential storage, a Connect Merchant screen, and signed payment webhook configuration. Firebase Authentication remains the login system, Turso stores merchant/payment records and encrypted provider metadata, and Backblaze B2 stores private merchant assets. The Connect Merchant screen collects provider-specific merchant API credentials for Paytm Payment Gateway, PhonePe Payment Gateway, BharatPe and other providers. Google Pay, PhonePe UPI, Paytm UPI and BHIM are customer-facing UPI apps, not interchangeable merchant gateway APIs. Saving credentials currently records a pending connection; a provider-specific adapter, official approval and sandbox/production verification are required before live payment processing can be enabled. Hosted checkout now creates a direct merchant UPI QR/intent from the saved UPI ID. This QR does not provide payment confirmation; orders must remain pending until an authorized provider integration verifies the payment. Notification-listener, MacroDroid and Telegram alert features have been removed from the active application.

## Requirements
- Node.js 20+
- Firebase project with Email/Password and Google Authentication enabled
- Turso database
- Backblaze B2 private bucket with an application key
- Deployment environment for Next.js

## Local development
```bash
npm install
cp .env.example .env.local
npm run dev
```

Fill in the environment variables locally and in the deployment platform. Never commit `.env.local`, Turso auth tokens, Firebase Admin private keys, B2 application keys, or the encryption key.

## Firebase setup
1. Enable **Email/Password** and **Google** under Firebase Authentication → Sign-in method.
2. Add localhost and the deployed hostname under Authentication → Settings → Authorized domains.
3. Configure the Firebase web-app values in the `NEXT_PUBLIC_FIREBASE_*` variables.
4. Create a Firebase service account for server-side ID-token verification and configure its credentials only as server secrets. Do not commit a service-account JSON file.

## Turso setup
1. Create a database in Turso and generate an auth token.
2. Set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in the deployment environment.
3. Apply `database/schema.sql` to initialize the schema.
4. Keep all database access on the server. Browser clients must never receive the Turso auth token.

## Backblaze B2 setup
1. Create a **private** bucket and an application key scoped to that bucket.
2. Copy the S3-compatible endpoint, region, bucket name, key ID and application key into server-side environment variables.
3. Allow your deployed application origin in the B2 bucket CORS rules for browser PUT uploads. Generate upload/download presigned URLs on the server with short expirations and validate object ownership and content type.
4. Do not store payment credentials, UPI PINs, bank passwords, or other payment secrets in object storage.

## Database migrations

The Cloudflare deployment workflow automatically applies the additive `0002_api_rate_limits.sql` migration before deploying. The migration revokes legacy `upg_test_` API keys; create replacement keys after deployment. For manual setup, run `npm run db:migrate` with `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` set. Fresh databases created from `database/schema.sql` include this table already.

## Test-only order API

The platform includes a deliberately non-payment test adapter. It is useful for validating API authentication, order creation, idempotency, and merchant-scoped retrieval before a provider is selected.

Create a test order:

```bash
curl -X POST "https://YOUR_APP_DOMAIN/api/v1/orders" \
  -H "Authorization: Bearer UPI_GATEWAY_TEST_YOUR_SECRET_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: order-demo-0001" \
  -d '{"amountMinor":1250,"currency":"INR","description":"Development test"}'
```

Retrieve it with `GET /api/v1/orders?id=ORDER_ID` using the same test API key. Amounts are in paise. The adapter always reports `mode: "test"` and `paymentInitiated: false`; it does not create a UPI intent, contact a bank, accept customer money, or mark an order paid. Reusing an idempotency key with a different amount returns a conflict. All platform-issued test API keys begin with `UPI_GATEWAY_TEST_`; older `upg_test_` keys are revoked by migration 0003 and must be replaced.

## Security requirements
- Verify Firebase ID tokens on every merchant API request.
- Enforce merchant ownership in every database query and mutation.
- Encrypt provider credentials at rest with authenticated encryption; never return plaintext secrets to the browser.
- Generate API keys server-side with the `UPI_GATEWAY_TEST_` prefix, store only a cryptographic hash, and show the raw key once. Generate webhook secrets with the `UPI_GATEWAY_WEBHOOK_` prefix. Never alter provider-issued credential values; preserve their required provider format and encrypt them at rest.
- Sign outgoing webhooks and verify provider webhook signatures.
- Add idempotency, replay protection, rate limits, audit logs and sandbox tests.
- Do not store card data or UPI PINs.
- Use only provider-authorized APIs and supported settlement arrangements. Provider onboarding and settlement rules still apply.

## Two-phase roadmap
### Phase 1 — Core merchant platform
- [x] Firebase email/password and Google authentication
- [x] Turso merchant profile API and schema
- [x] API-key creation, listing and revocation (`UPI_GATEWAY_TEST_` prefix; raw key shown once)
- [x] Merchant transaction history and security audit-log read APIs
- [x] Record audit events for API-key, provider, webhook and asset-management changes
- [x] Encrypted provider-credential storage and status listing
- [x] Webhook endpoint registration, enable/disable, removal and one-time signing-secret rotation (outbound delivery remains pending)
- [x] Private B2 presigned upload URL API
- [x] Dashboard file upload to private B2 with server-side object ownership verification and Turso metadata
- [x] Connect B2 upload flow to the dashboard and persist uploaded asset metadata
- [x] Add merchant-scoped test API key authentication and idempotent test-order creation/retrieval
- [x] Display recent transaction records and security audit activity in the dashboard
- [x] Add transaction search, status filters and paginated merchant-scoped history
- [x] Add per-test-API-key rate limits (60 requests per minute; requires migration 0002)
- [ ] Add automated integration tests for checkout, notification metadata, webhook retries and merchant-scoped API access
- [x] Add MivoPay V13 order creation, hosted cashier QR/link, signed webhook verification and status-API fallback (feature branch; live credentials and production validation pending)

### Phase 2 — Payment processing and production readiness
Authorized provider adapters (sandbox first), real provider order creation/status verification, provider webhook signature verification, transaction ledger, refunds where supported, bank/provider reconciliation, observability and production validation. Outbound merchant notification webhooks are a separate feature and do not verify incoming payment settlement. The direct UPI handoff and demo order API are not payment processors and must remain isolated from production payment flows.


## Merchant UPI details page

Merchants can enter a UPI ID, public merchant ID, and display name from the hamburger menu under **UPI details**. The app publishes a read-only details page at `/pay/<merchant-id>`. Only these three configured display fields are shown publicly. The details page is read-only and does not initiate a payment. The separate checkout page creates a direct UPI handoff for a specific active payment link. Neither the details page nor the notification-listener app verifies settlement or marks orders paid.


## Merchant checkout (MivoPay hosted UPI checkout)

- Create a merchant payment link from the dashboard after setting the merchant display name. The merchant's personal UPI VPA is not used for this hosted checkout.
- The checkout backend creates a MivoPay order using the fixed amount stored in Turso, then displays MivoPay's hosted cashier URL and returned QR code.
- The exact amount returned by MivoPay is stored separately because unique-paise matching may adjust the requested amount by a few paise.
- A signed `payment.success` webhook is checked against the raw request body using HMAC-SHA256. The provider order ID and exact amount must match the stored order before the transaction is marked paid.
- The checkout status endpoint also queries MivoPay's authenticated order-status API as a fallback if a webhook is delayed or missed.
- A redirect, screenshot, customer claim, SMS or Android notification is never settlement proof. Only the signed provider webhook or authenticated provider status API can mark an order paid.
- This integration uses the MivoPay account configured by the platform operator. Confirm with MivoPay whether sub-merchant routing and settlement to individual platform merchants are supported and enabled. Do not claim that each merchant receives direct settlement unless MivoPay has contractually enabled that model.
- Complete provider onboarding, migration, secret configuration, low-value live payment testing, webhook verification and dashboard reconciliation before enabling production traffic.

## Free plan

The merchant workspace includes a **Free plan at ₹0/month** with **0% platform transaction commission**, payment links, hosted checkout buttons, and unlimited webhook endpoint registrations. The current implementation limits generated payment links/checkout buttons to **5 per UTC calendar month** per merchant. The allowance is counted when a payment link is created, not when money is received; it must not be described as five completed or settled transactions. Usage resets at the start of the next UTC month.

The hosted payment button creates a normal payment link and embeds a link to the MivoPay-hosted checkout page. Payment collection and verification are handled by the configured MivoPay merchant account.

### MacroDroid transaction-event bridge

The **Connect App** workspace now supports a dedicated MacroDroid webhook connection. A merchant signs in, generates a random bearer token (shown once), and configures a MacroDroid HTTP Request action to POST structured fields to `/api/macrodroid/events`. The server stores a hash of the token, supports token rotation/revocation, rate-limits incoming events, rejects duplicate event IDs and duplicate transaction references, and stores only structured fields (UTR/reference, amount, timestamp, source label, optional payer/bank name and account last four digits). It does not store the complete SMS body.

MacroDroid should trigger only for selected bank-credit SMS senders or chosen UPI app notifications. Do not forward OTPs, PINs, passwords or unrelated messages. Configure the request with `Authorization: Bearer <one-time token>`, `Content-Type: application/json`, and fields `eventId`, `transactionRef`, `amount` (rupees), `occurredAt` (ISO-8601), and optional `source`, `payerName`, `bankName`, `accountLast4`. The operations dashboard displays these observations and refreshes them every five seconds.

These records are **provisional notification/SMS observations**, not independent proof of settlement. A matching UTR can be duplicated, spoofed or unrelated to the customer's order. The current MacroDroid bridge does not independently query a bank/provider, does not approve orders, and must not be described as bank verification. Customer UTR submission, bank/provider reconciliation and admin review/override remain separate work before production auto-approval can be enabled. Never mark an order paid solely because a MacroDroid event arrived.

The legacy Android notification companion remains metadata-only and uses its existing device-pairing flow. The merchant's **Connect App** tab is now dedicated to MacroDroid setup.

Webhook endpoint registration is unlimited in the current implementation. Delivery still depends on the configured scheduled dispatcher and the destination server; retries and HMAC signatures do not constitute payment verification.


## MivoPay V13 payment processing

The MivoPay adapter creates a provider order from the server, redirects the customer to MivoPay's hosted cashier, and marks the payment paid only after either (a) a valid HMAC-SHA256 `payment.success` webhook or (b) the authenticated MivoPay order-status API reports `paid`. The amount returned by MivoPay (including any unique-paise adjustment) is stored and used for reconciliation.

### Required server environment variables

- `MIVOPAY_API_KEY`: production API key from MivoPay → API Keys.
- `MIVOPAY_WEBHOOK_SECRET`: webhook signing secret configured for this application endpoint.
- `APP_BASE_URL`: canonical HTTPS application origin, used for the callback and customer return URLs.

Never add these values to `NEXT_PUBLIC_*`, client-side code, source control, or Backblaze B2. Set them in the deployment platform's encrypted environment/secrets settings.

### Database and deployment

Run `npm run db:migrate` with the existing Turso credentials to apply `0015_mivopay_provider.sql`. Then configure the MivoPay API key and webhook secret in the deployment environment and redeploy. MivoPay receives the callback URL `/api/webhooks/mivopay` on each created order; allow that endpoint through any application firewall.

### Checkout flow

1. The public checkout token is resolved server-side and the fixed amount is read from Turso.
2. The server creates one MivoPay order using the existing merchant order reference; it stores the provider's exact amount, order ID, cashier URL and QR URL.
3. The customer pays on MivoPay's hosted cashier.
4. The webhook signature is checked against the raw request body. The order ID and exact amount are matched before the transaction is marked paid.
5. The checkout status endpoint also checks MivoPay's authenticated order-status API as a fallback.

A provider create request with an uncertain network result is deliberately blocked from automatic retry to avoid accidentally creating a second payable order. Contact support and reconcile the MivoPay order before resetting such a link.

**Important settlement model:** this configuration uses the MivoPay account/API key configured in the server environment. Confirm with MivoPay who receives and settles the funds, whether marketplace/sub-merchant routing is supported for your account, and what merchant onboarding/compliance is required. Do not represent each platform merchant as the settlement beneficiary unless MivoPay has explicitly enabled and documented that arrangement. A live payment test, webhook delivery test and reconciliation against the MivoPay dashboard are required before production use.
