# UPI Gateway

A merchant-facing UPI payment integration console built with Next.js, Firebase Authentication, Turso (libSQL), and private Backblaze B2 object storage.

## Architecture
- **Firebase Authentication:** email/password and Google sign-in.
- **Turso:** merchant records, provider connection metadata, API-key hashes, webhook configuration, payment orders, transaction records and audit events.
- **Backblaze B2:** private object storage for non-sensitive merchant assets. Use short-lived presigned URLs; never store payment credentials or UPI PINs in B2.
- **Next.js server routes:** verify Firebase ID tokens, enforce merchant ownership, access Turso, encrypt provider secrets, and communicate with approved payment providers.

## Current status
The authentication UI and merchant dashboard include merchant profiles, API-key lifecycle management, encrypted provider-credential storage, and webhook endpoint configuration. These features use Firebase ID-token-verified server routes backed by Turso. Backblaze B2 upload URL generation is server-side and scopes object keys to the authenticated merchant. Provider records remain pending until an approved provider adapter and sandbox verification are implemented. Webhook secrets can be created and managed, but event delivery and signature verification are not yet active. Payment processing is not enabled.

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

## Test-only order API

The platform includes a deliberately non-payment test adapter. It is useful for validating API authentication, order creation, idempotency, and merchant-scoped retrieval before a provider is selected.

Create a test order:

```bash
curl -X POST "https://YOUR_APP_DOMAIN/api/v1/orders" \
  -H "Authorization: Bearer upg_test_YOUR_SECRET_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: order-demo-0001" \
  -d '{"amountMinor":1250,"currency":"INR","description":"Development test"}'
```

Retrieve it with `GET /api/v1/orders?id=ORDER_ID` using the same test API key. Amounts are in paise. The adapter always reports `mode: "test"` and `paymentInitiated: false`; it does not create a UPI intent, contact a bank, accept customer money, or mark an order paid. Reusing an idempotency key with a different amount returns a conflict.

## Combined Android app

The `android/` project provides one Android app with a Notification Listener module and a link to the existing merchant web dashboard. It uses the same Firebase project and the Next.js API. Android setup, Firebase configuration, build secrets and notification privacy behavior are documented in [android/README.md](android/README.md).

Before using notification synchronization, apply `database/migrations/002_notification_listener.sql` to Turso. The listener uploads only app package name, category, event timestamp, device ID and generated event ID; it never reads notification text or other notification content. These events are not payment confirmation.

GitHub Actions builds a debug APK from the `combined-android-app` branch and uploads it as an artifact. Configure the Android Firebase secrets and `ANDROID_API_BASE_URL` repository variable as described in the Android README.

## Security requirements
- Verify Firebase ID tokens on every merchant API request.
- Enforce merchant ownership in every database query and mutation.
- Encrypt provider credentials at rest with authenticated encryption; never return plaintext secrets to the browser.
- Generate API keys server-side, store only a cryptographic hash, and show the raw key once.
- Sign outgoing webhooks and verify provider webhook signatures.
- Add idempotency, replay protection, rate limits, audit logs and sandbox tests.
- Do not store card data or UPI PINs.
- Use only provider-authorized APIs and supported settlement arrangements. Provider onboarding and settlement rules still apply.

## Two-phase roadmap
### Phase 1 — Core merchant platform
- [x] Firebase email/password and Google authentication
- [x] Turso merchant profile API and schema
- [x] API-key creation, listing and revocation (test keys; raw key shown once)
- [x] Merchant transaction history and security audit-log read APIs
- [x] Record audit events for API-key, provider, webhook and asset-management changes
- [x] Encrypted provider-credential storage and status listing
- [x] Webhook endpoint registration, enable/disable and removal (secret shown once)
- [x] Private B2 presigned upload URL API
- [x] Dashboard file upload to private B2 with server-side object ownership verification and Turso metadata
- [x] Connect B2 upload flow to the dashboard and persist uploaded asset metadata
- [x] Add merchant-scoped test API key authentication and idempotent test-order creation/retrieval
- [x] Display recent transaction records and security audit activity in the dashboard
- [ ] Add rate limits and automated integration tests

### Phase 2 — Payment processing and production readiness
Provider adapters (sandbox first), real provider order creation/status verification, signed webhook delivery and provider signature verification, transaction ledger, refunds where supported, reconciliation, observability and production validation. The demo order API is not a payment processor and must remain isolated from production payment flows.
