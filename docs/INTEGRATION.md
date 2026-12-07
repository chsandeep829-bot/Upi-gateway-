# UPI Gateway — live UPI checkout, API and webhook guide

This guide describes what is actually implemented in the current repository. The application creates merchant-owned UPI checkout links and can automatically reconcile incoming authenticated Android notification events against strict order-reference and exact-amount matches. A successful match is automatically recorded as paid by the server. This is **notification-based automatic payment matching**, not independent bank-settlement verification. The application is **not a bank, UPI switch, or licensed payment aggregator**. Do not describe a notification match or generic webhook event as bank-verified.

## 1. Environments and base URL

Use your deployed HTTPS origin:

```bash
export GATEWAY_URL="https://upi-gateway.fancy-sunset-3893.workers.dev"
```

Keep API keys and all server credentials on a trusted backend. Never place them in browser JavaScript, Android source code, a public repository, or customer-visible pages.

## 2. What is live today

### Live UPI checkout links (dashboard)

The merchant dashboard's Payment Links flow creates a persistent order and a checkout URL. Checkout builds a UPI intent/QR containing the merchant's saved UPI ID, fixed INR amount and unique `MBG-` order reference. The customer completes the payment in their UPI app.

This is a **live UPI app handoff**, not a server-side collect API. The server cannot infer settlement merely because the QR was displayed, the UPI app opened, or the customer returned to the website.

### Android notification matching

The Android Notification Forwarder can forward selected app notifications to the authenticated notification endpoint. The backend automatically checks the **exact unique order reference**, the **exact INR amount in paise**, the merchant account, active/pending order state and (when supplied) transaction-reference uniqueness. If all checks pass, the server changes the order payment status to `paid`, records the transaction and audit event, and can activate a matching pending subscription. A wrong order reference, wrong amount, expired/inactive order or reused transaction reference is not accepted. The result means `notification_auto_accepted` / `notification_matched`; it does **not** mean `bank_verified`. Notifications can be delayed, duplicated, edited or spoofed, so this is automatic server-side reconciliation from the configured notification source, not independent bank-settlement proof.

The native Google Pay reader source is now included in [`android/gpay-reader`](../android/gpay-reader). Open that folder in Android Studio, build the APK, install it on the merchant's Android phone, enter the device token generated in Connect Merchant, and enable its notification access. The app forwards only notifications from the official Google Pay package. The repository currently contains source code, not a prebuilt signed APK; build and sign a release before distributing it.

## 3. Public API status — important

`POST /api/v1/orders` and `GET /api/v1/orders?id=...` are **test-only** in this codebase. They authenticate with test keys, write `provider_code='demo'`, return `mode: "test"` and `paymentInitiated: false`, and do not create a live UPI intent or collect money.

The dashboard's live UPI checkout is implemented through the authenticated merchant Payment Links route, not through the test API. Do not issue or document a "live API key" for `/api/v1/orders` until a production API-key scope, live order adapter, checkout response contract, payment-status reconciliation and tests are implemented.

### Live UPI intent API

**POST** `/api/v1/live/orders`

Headers: `Authorization: Bearer $UPI_GATEWAY_LIVE_KEY`, `Content-Type: application/json`, and `Idempotency-Key` (8–100 safe characters).

```bash
curl -X POST "$GATEWAY_URL/api/v1/live/orders" \
  -H "Authorization: Bearer $UPI_GATEWAY_LIVE_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: merchant-order-0001" \
  -d '{"amountMinor":12500,"currency":"INR","description":"Order 1001","customerName":"Customer","expiresInMinutes":1440}'
```

The response includes a hosted `checkoutUrl`, unique `orderRef`, and `status: pending`. It creates a real UPI intent checkout handoff to the merchant's configured VPA. `paymentInitiated: false` means the server has created the checkout but has not initiated or verified a transfer. Customer completes payment in their UPI app.

**GET** `/api/v1/live/orders?id=ORDER_ID` returns only the authenticated merchant's order status. When the Android notification matcher has accepted a strict order-reference and exact-amount match, the returned status is `paid` and the verification label is `notification_matched_not_bank_verified`. This indicates automatic server-side order matching, not independent bank confirmation.

Use integer paise: `12500` means ₹125.00. The same idempotency key and same amount/currency return the existing checkout; different amount/currency returns HTTP 409. Live API rate limit: 60 requests per API key per UTC minute.

### Test order API (development only)

**POST** `/api/v1/orders`

Headers:
- `Authorization: Bearer $UPI_GATEWAY_TEST_KEY`
- `Content-Type: application/json`
- `Idempotency-Key: unique-order-key-0001` (8–100 safe characters)

```bash
curl -X POST "$GATEWAY_URL/api/v1/orders" \
  -H "Authorization: Bearer $UPI_GATEWAY_TEST_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: merchant-order-0001" \
  -d '{"amountMinor":12500,"currency":"INR","description":"Development test"}'
```

`amountMinor` is integer paise; `12500` means ₹125.00. INR only. Reusing the same idempotency key and amount returns the existing order; a different amount returns HTTP 409. The response is always test-mode and is not payment evidence.

**GET** `/api/v1/orders?id=ORDER_ID` retrieves only the authenticated merchant's test order.

## 4. Android notification receiver

**POST** `/api/macrodroid/notification`

The native Android Google Pay reader (source: [`android/gpay-reader`](../android/gpay-reader)) sends a bearer device token generated in the merchant dashboard. The token is hashed in the database. Supported event source values are `google_pay`, `bank_sms`, `phonepe` and `test`; Google Pay events must identify the official Android package `com.google.android.apps.nbu.paisa.user`. The receiver filters likely OTP content and stores eligible notification events.

For MacroDroid PhonePe forwarding, the receiver accepts either JSON or the MacroDroid text format below. The device token must be sent as `Authorization: Bearer <device-token>`.

```text
source=phonepe
package=com.phonepe.app
title=<notification title>
notification=<notification text>
received_at=<timestamp>
screen=<accessibility screen text>
```

The `screen` field may contain multiple lines. The server combines notification and screen text before parsing. It extracts the UPI order reference and amount for strict matching, stores the PhonePe Transaction ID separately in transaction metadata, and uses UTR/RRN as the transaction reference when present. The PhonePe Transaction ID is not treated as a UTR.

A matching exact order reference and amount is automatically accepted by the server: the order is marked `paid`, and the transaction and audit records are written. This is automatic notification-based payment reconciliation. It is not cryptographic proof from the bank and must not be called bank-verified. Do not treat notification text as an authoritative provider webhook, and do not expose the device token.

The merchant reconciliation view polls for recent forwarded events. The current matching logic is useful for operator-assisted reconciliation, but must not be treated as independent settlement verification.

## 5. Generic signed webhook intake

Endpoint: **POST** `/api/webhooks/payments`

The current route is a generic signed-event **review intake**, not a provider adapter. It verifies an HMAC-SHA256 signature and checks provider code, merchant account assignment, order reference, amount and INR currency. A `payment.succeeded` event is stored as `needs_review`; the response is HTTP 202 with `paid: false`. It does not independently query a provider or mark an order paid.

### Required runtime configuration

- `PAYMENT_PROVIDER_CODE`: expected provider identifier.
- `PAYMENT_WEBHOOK_SECRET`: random shared secret used by this app's generic HMAC contract.

Only configure a sender that can generate this exact signature contract. A provider with a different signing method needs a dedicated adapter based on its official documentation. Do not change a provider's signature scheme to fit this example.

### Signature contract

Header: `X-Payment-Signature: sha256=<64-character-hex-HMAC>`

The HMAC is calculated over the exact UTF-8 raw request body using `PAYMENT_WEBHOOK_SECRET`. Do not parse and reserialize JSON before signing.

### Payload shape

```json
{
  "eventId": "evt_20261206_000001",
  "eventType": "payment.succeeded",
  "orderRef": "MBG-A1B2C3D4E5",
  "amountMinor": 12500,
  "currency": "INR",
  "transactionId": "sender-transaction-reference",
  "providerCode": "your_configured_sender",
  "merchantAccountId": "merchant-account-reference"
}
```

Allowed event types: `payment.succeeded`, `payment.failed`, `payment.pending`. Event IDs are deduplicated. Amount is paise. A 202 response means accepted into review, not paid. 401 signature invalid; 403 provider/account mismatch; 404 order not found; 409 amount/currency mismatch; 503 webhook configuration absent.

**Do not fabricate production payment events or use a self-generated HMAC to mark a real order paid.** Test signatures only against a local/test environment and clearly labelled test records.

### Merchant outbound webhook destination and test event

Merchants can configure an HTTPS receiver and their own signing secret in **Dashboard → Webhook settings**. The secret is encrypted before storage and is not displayed again. The gateway currently provides a **Test webhook** action to check the receiver URL and signature handling.

After saving and enabling the destination, select **Test webhook**. The gateway sends one signed JSON request to the saved URL:

- Method: `POST`
- Content type: `application/json`
- `X-Webhook-Event: webhook.test`
- `X-Webhook-Signature: sha256=<64-character lowercase hex HMAC-SHA256>`

Example test body:

```json
{
  "id": "evt_test_<random-id>",
  "type": "webhook.test",
  "test": true,
  "createdAt": "2026-12-06T12:00:00.000Z",
  "data": {
    "message": "This is a test webhook from your UPI Gateway. No payment was made and no order status was changed.",
    "merchantId": "your-merchant-id"
  }
}
```

The signature is HMAC-SHA256 of the **exact raw UTF-8 request body** using the merchant's configured signing secret. Verify it before parsing or trusting the JSON:

```js
import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyWebhook(rawBody, signatureHeader, secret) {
  const supplied = (signatureHeader || "").replace(/^sha256=/, "");
  if (!/^[a-f0-9]{64}$/.test(supplied)) return false;
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest();
  const actual = Buffer.from(supplied, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
```

A successful test in the dashboard means the receiver returned an HTTP 2xx response. Non-2xx responses, redirects and timeouts are reported as delivery failures. The test event is only a connectivity/signature test: it does not create a payment, represent a real transaction, mark an order paid, or prove bank settlement. This test action does not imply that real payment lifecycle events are automatically delivered; production outbound event delivery must be implemented separately.


## 6. Secrets and deployment configuration

The repository's GitHub Actions deployment workflow reads GitHub Actions **Secrets**, deploys the Worker, then applies runtime secrets using Wrangler. Add values under GitHub → repository → Settings → Secrets and variables → Actions → New repository secret. Do not use ordinary Variables for credentials.

### Required GitHub Actions secrets for current deployment

| Secret name | Purpose |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Deploy Worker and set Worker secrets |
| `TURSO_DATABASE_URL` | Turso database URL |
| `TURSO_AUTH_TOKEN` | Turso database access token |
| `FIREBASE_ADMIN_PROJECT_ID` | Firebase Admin project |
| `FIREBASE_ADMIN_CLIENT_EMAIL` | Firebase Admin service identity |
| `FIREBASE_ADMIN_PRIVATE_KEY` | Firebase Admin private key |
| `B2_ENDPOINT`, `B2_REGION`, `B2_BUCKET` | Backblaze B2 configuration |
| `B2_KEY_ID`, `B2_APPLICATION_KEY` | Backblaze B2 credentials |
| `APP_ENCRYPTION_KEY` | Exactly 64 hexadecimal characters (32 random bytes) |
| `APP_BASE_URL` | Canonical deployed HTTPS origin |

### Optional webhook secrets

| Secret name | Purpose |
|---|---|
| `PAYMENT_WEBHOOK_SECRET` | HMAC secret for generic webhook review intake |
| `PAYMENT_PROVIDER_CODE` | Expected sender/provider code |

These two webhook values are passed to the Worker when present. They enable only the generic review intake described above, not a live provider adapter or automatic bank verification.

Generate independent random values (do not reuse the encryption key):

```bash
openssl rand -hex 32
```

The current deploy workflow also sets the runtime Worker secrets from the GitHub Actions secrets listed above. Keep GitHub Actions and Cloudflare Worker secrets in sync. If deploying outside this workflow, configure the same runtime values in Cloudflare Workers → upi-gateway → Settings → Variables and Secrets. Mark credentials as encrypted secrets.

### Public Firebase web configuration

The `NEXT_PUBLIC_FIREBASE_*` values in `.env.example` are web client configuration, not server credentials. Configure them in the build environment used by the deployment workflow if the app build requires them. Never place Firebase Admin private key or database tokens in any `NEXT_PUBLIC_*` variable.

Never commit `.env.local`, service-account JSON, database tokens, B2 keys, API keys, device tokens, webhook secrets or private keys. Rotate any credential that was exposed.

## 7. Current API key behaviour

The dashboard API key screen now offers separate Test and Live UPI keys. Live keys use the UPI_GATEWAY_LIVE_ prefix and are authenticated separately from test keys. The live API creates real UPI intent checkout links using the merchant's saved UPI ID; it does not collect funds through a payment aggregator or independently verify bank settlement. The secret is shown once at creation and stored only as a hash. Revoke exposed keys immediately.

## 8. Current subscription entitlements

- Free: 10 payment links per calendar month.
- Starter: 25 payment links per calendar month.
- Growth: 100 payment links per calendar month.
- Business Premium: 500 payment links per calendar month.
- Owner admin: 1,000,000 payment links per calendar month.

Plan upgrades are software entitlements. The current release does not automatically collect subscription fees.

## 9. Production go-live requirements

Before presenting a public API as live payment processing, implement and test:
1. A production API-key type and separate authentication scope.
2. A live API order-creation route that creates the same durable UPI checkout/order records as the dashboard.
3. Idempotency, merchant isolation, rate limits and audit events.
4. An authenticated payment-status endpoint with explicit states such as `pending`, `notification_matched`, `needs_review` and `verified`.
5. A provider/bank-authorised server-side status interface and provider-specific signature validation before any `verified` state.
6. Duplicate, replay, wrong-amount, wrong-merchant, late, cancelled, refunded and delayed-event tests.
7. A signed Android release process and documented install/update procedure.

Do not claim RBI authorisation, bank verification or guaranteed settlement unless the actual legal arrangement and authoritative integration support those claims.

## 10. Premium subscription checkout

The Premium page now creates a subscription checkout using the same merchant UPI checkout flow. Select Starter, Growth or Business and monthly/yearly billing; the server calculates the configured plan price, creates a unique MBG order reference and hosted checkout link, and redirects the user to checkout.

The selected plan remains pending until the Android Notification Forwarder sends an eligible incoming notification whose MBG order reference and exact INR amount match the pending subscription order. The notification handler then activates the matching plan and billing cycle and records an audit event. The period is set to 30 days for monthly or 365 days for yearly.

This is the configured notification-based server matching workflow. It is not independent bank verification; notifications can be delayed, duplicated or spoofed. Do not represent the result as bank-confirmed settlement. Keep the device connected and reconcile receipts/transactions through the bank app as part of normal operations.

Before enabling customer purchases, confirm the merchant UPI ID and display name are configured, the notification forwarder is connected and tested, and the Premium checkout completes end-to-end in a low-value controlled test.