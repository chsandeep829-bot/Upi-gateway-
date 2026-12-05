# UPI Gateway integration guide

This document describes the API and webhook behaviour present in this repository. It does not claim that this application is a licensed payment aggregator or that its generic webhook is a live bank-verification adapter.

## 1. Environments and base URL

Use your deployed HTTPS origin as `GATEWAY_URL`, for example:

```bash
export GATEWAY_URL="https://YOUR_DEPLOYED_DOMAIN"
```

Do not use a browser/mobile client to hold server credentials. All API keys, database tokens, Firebase Admin credentials, encryption keys and webhook secrets belong in server-side environment variables or your hosting platform's secret manager.

## 2. Merchant dashboard API keys

1. Sign in to UPI Gateway.
2. Open **API & Docs**.
3. Create a test API key and copy it immediately. The raw key is displayed only once.
4. Store it in your own backend's secret manager as `UPI_GATEWAY_TEST_KEY`.
5. Revoke and replace a key immediately if it is exposed.

The database stores a hash for API-key authentication. The key is not a live payment credential; the current API key is test-mode only.

## 3. Create a test order

**POST** `/api/v1/orders`

Headers:

- `Authorization: Bearer $UPI_GATEWAY_TEST_KEY`
- `Content-Type: application/json`
- `Idempotency-Key: unique-order-key-0001` (8–100 safe characters)

Example:

```bash
curl -X POST "$GATEWAY_URL/api/v1/orders" \
  -H "Authorization: Bearer $UPI_GATEWAY_TEST_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: merchant-order-0001" \
  -d '{"amountMinor":12500,"currency":"INR","description":"Example order"}'
```

`amountMinor` is an integer in paise: `12500` is ₹125.00. INR is currently the only supported currency. Reusing an idempotency key with the same amount returns the existing order; using it with a different amount returns HTTP 409.

The response explicitly includes `mode: "test"` and `paymentInitiated: false`. This endpoint creates a database test record only. It does not create a UPI collect request, transfer money, or verify a payment.

## 4. Retrieve a test order

**GET** `/api/v1/orders?id=ORDER_ID`

Send the same Bearer test key. The API scopes the lookup to the merchant that owns that key. A `test_created` status is not proof of payment.

## 5. Payment-link checkout

Payment links are created from the merchant dashboard, not from the test API endpoint. The checkout creates a UPI intent/QR for the merchant's configured VPA and a fixed amount/order reference. This is a UPI handoff, not a server-side payment collection API.

A redirect, app-return URL, screenshot, notification or customer message is not independent proof of settlement. The Android Notification Forwarder can report notification text for reconciliation, but notification-based order/amount matching is not bank verification and can be spoofed. Do not describe it as bank-confirmed.

## 6. Generic signed webhook intake

Endpoint: **POST** `/api/webhooks/payments`

The current route is a generic signed-event intake and review queue. It does **not** mark an order paid. It accepts a configured provider event only when the HMAC signature, configured provider code, order reference, merchant account assignment, amount and currency match. A `payment.succeeded` signal moves an eligible record to `needs_review` and responds with HTTP 202 and `paid: false`. A provider-specific, authoritative server-side status check and reconciliation step is still required before settlement can be considered confirmed.

### Required server-side configuration

- `PAYMENT_PROVIDER_CODE`: provider identifier expected in incoming events.
- `PAYMENT_WEBHOOK_SECRET`: long random shared secret used to verify HMAC-SHA256 signatures.

Configure the same secret in the provider's webhook console only if that provider supports this exact signing contract. Never invent a provider signature scheme. If the provider signs callbacks differently, implement and test a dedicated adapter for its official documentation instead of changing the provider to match this generic example.

### Signature

The route reads the exact raw request body and expects:

```
X-Payment-Signature: sha256=<64-character-lowercase-hex-HMAC>
```

The expected value is HMAC-SHA256 of the exact UTF-8 raw body using `PAYMENT_WEBHOOK_SECRET`. JSON must not be reserialized before signing.

### Event payload shape

```json
{
  "eventId": "evt_20261206_000001",
  "eventType": "payment.succeeded",
  "orderRef": "MBG-A1B2C3D4E5",
  "amountMinor": 12500,
  "currency": "INR",
  "transactionId": "provider-transaction-reference",
  "providerCode": "your_approved_psp",
  "merchantAccountId": "provider-assigned-merchant-account"
}
```

Allowed event types: `payment.succeeded`, `payment.failed`, `payment.pending`. Event IDs are deduplicated. The order must already exist and its assigned provider code and provider account ID must match the event. The amount is in paise.

Example signature generation for a trusted provider test harness (do not use this to fabricate production payment events):

```js
import { createHmac } from "node:crypto";

const rawBody = JSON.stringify(event);
const signature = createHmac("sha256", process.env.PAYMENT_WEBHOOK_SECRET)
  .update(rawBody, "utf8")
  .digest("hex");
// Send: X-Payment-Signature: sha256=<signature>
```

A successful HTTP 202 means the event was accepted into the review workflow, not that funds were received. HTTP 401 means signature failure; 403 means provider/account mismatch; 404 means order reference not found; 409 means amount/currency mismatch; 503 means the provider configuration is absent.

## 7. Environment secrets

Use `.env.example` as the variable-name reference. Set values locally in an ignored `.env.local` and in the deployment platform's encrypted environment/secret settings.

| Variable | Purpose | Exposure |
|---|---|---|
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Firebase web app config | Public web config |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Firebase web app config | Public web config |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Firebase web app config | Public web config |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | Firebase web app config | Public web config |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | Firebase web app config | Public web config |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | Firebase web app config | Public web config |
| `FIREBASE_ADMIN_PROJECT_ID` | Firebase Admin SDK project | Server secret/config |
| `FIREBASE_ADMIN_CLIENT_EMAIL` | Firebase Admin service identity | Server secret/config |
| `FIREBASE_ADMIN_PRIVATE_KEY` | Firebase Admin private key | Secret; never expose |
| `TURSO_DATABASE_URL` | Turso database URL | Server config |
| `TURSO_AUTH_TOKEN` | Turso database authentication | Secret |
| `APP_ENCRYPTION_KEY` | Encrypts saved merchant secrets; 32 random bytes as 64 hex chars | Secret; back it up securely |
| `APP_BASE_URL` | Canonical HTTPS app origin | Server config |
| `B2_ENDPOINT`, `B2_REGION`, `B2_BUCKET` | Backblaze B2 storage configuration | Server config |
| `B2_KEY_ID`, `B2_APPLICATION_KEY` | Backblaze B2 access | Secret |
| `MERCHANT_UPI_VPA`, `MERCHANT_NAME` | Optional UPI checkout defaults | Configuration; not credentials |
| `PAYMENT_PROVIDER_CODE` | Expected provider identifier for webhook intake | Server config |
| `PAYMENT_GATEWAY_BASE_URL`, `PAYMENT_STATUS_ENDPOINT` | Reserved provider adapter configuration | Server config |
| `PAYMENT_WEBHOOK_SECRET` | HMAC secret for the generic webhook route | Secret |

Generate a 32-byte encryption key with:

```bash
openssl rand -hex 32
```

Generate a separate webhook secret with:

```bash
openssl rand -hex 32
```

Do not reuse the encryption key as the webhook secret. Never commit `.env.local`, service-account JSON, database tokens, private keys, API keys, webhook secrets, provider cookies or access tokens. Rotate a secret if it was pasted into chat, committed, logged or shared.

## 8. Admin subscription controls

Only the Firebase-authenticated account whose email matches `chsandeep829@gmail.com` can access the admin APIs. The server checks the Firebase bearer token; hiding the menu item in the browser is not the security boundary.

- `GET /api/admin/dashboard`: admin-only account and usage overview.
- `POST /api/admin/subscriptions`: admin-only plan grant/revoke.

Example request body (send a Firebase ID token, not a test API key):

```json
{
  "uid": "target-firebase-user-uid",
  "planCode": "business",
  "billingCycle": "monthly"
}
```

Allowed plan codes: `free`, `starter`, `growth`, `business`. Choosing `free` revokes paid-tier access. A grant changes software entitlements only; it does not charge a user or verify subscription payment. Admin's own account receives Business Premium access and the owner quota override.

## 9. Current plan entitlements

- Free: 10 payment links per calendar month.
- Starter: 25 payment links per calendar month.
- Growth: 100 payment links per calendar month.
- Business Premium: 500 payment links per calendar month.
- Owner admin: 1,000,000 payment links per calendar month.

In this release, paid tiers primarily change payment-link quotas. They do not yet activate a live payment processor, settlement verification, or other unimplemented provider features. Plan requests from the user-facing billing page remain pending; an admin can grant/revoke software access manually.

## 10. Production go-live checklist

Before using this for real customer payments, obtain the required merchant onboarding and approvals from a supported payment provider, implement that provider's official API and callback signature contract, verify payment status server-to-server, bind each order to the correct provider merchant account, enforce amount/currency/order matching, idempotency and replay protection, and test failure/duplicate/late-payment paths in the provider sandbox. Do not claim RBI authorization or bank verification unless the actual provider arrangement and integration support that claim.
