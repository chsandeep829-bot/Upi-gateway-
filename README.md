# UPI Gateway

A merchant workspace for UPI checkout links and payment-provider integration setup. Built with Next.js, Firebase Authentication, Turso/libSQL and private Backblaze B2 storage.

## Architecture

- **Firebase Authentication** — email/password and Google sign-in.
- **Turso/libSQL** — merchant profiles, provider connection metadata, API-key hashes, payment links, orders, transactions and audit events.
- **Backblaze B2** — private storage for merchant-owned non-sensitive assets.
- **Next.js server routes** — verify Firebase ID tokens, enforce merchant ownership and encrypt provider credentials before storing them.

## Connect Merchant

The dashboard's **Connect Merchant** page collects merchant API details for:
- Paytm Payment Gateway
- PhonePe Payment Gateway
- BharatPe (only where official merchant API access is issued)
- Razorpay
- Cashfree Payments
- PayU
- CCAvenue
- Easebuzz
- Instamojo
- Other provider (custom details)

Choose a provider and enter only the credentials issued to your business by its official merchant onboarding process. Secret fields are encrypted at rest using `APP_ENCRYPTION_KEY`.

**Saving credentials records a pending connection only.** It does not mean a working payment adapter exists, the provider has approved the account, or live payments can be processed. A provider-specific adapter, official authorization, sandbox testing and server-side payment verification are required before activation.

Google Pay, PhonePe UPI, Paytm UPI and BHIM are customer-facing UPI apps. They can scan a merchant UPI QR or open a UPI intent; they are not interchangeable merchant gateway APIs.

Never enter a UPI PIN, OTP, personal banking password, card PIN or consumer-app login in this application.

## Checkout behaviour

A payment link builds a standard `upi://pay` URI from the merchant's saved UPI ID, display name, fixed INR amount and order reference. The checkout displays a QR code and an **Open UPI app** action.

This is a direct UPI handoff to the merchant's UPI ID. It does not tell the server whether the transfer completed or funds were received. Orders remain pending until an authorized provider integration verifies payment. A QR scan, app return, screenshot or customer statement must never mark an order paid.

The test-order API is separate and always reports `mode: "test"` and `paymentInitiated: false`. It does not contact a bank, initiate a payment or mark an order paid.

## Local development

Requirements: Node.js 20+, a Firebase project, a Turso database and a private Backblaze B2 bucket.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Configure the environment values in `.env.local` and in your deployment platform. Never commit environment files, Turso auth tokens, Firebase Admin private keys, B2 application keys or the encryption key.

## Firebase setup

1. Enable Email/Password and Google under Firebase Authentication → Sign-in method.
2. Add localhost and the deployed hostname under Authentication → Settings → Authorized domains.
3. Configure the `NEXT_PUBLIC_FIREBASE_*` web-app values.
4. Configure Firebase Admin project ID, client email and private key as server-side secrets. Never commit a service-account JSON file.

## Turso setup

1. Create a Turso database and generate an auth token.
2. Set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`.
3. Run `npm run db:migrate` to apply the schema and ordered migrations.
4. Keep database access on the server. The browser must never receive the Turso auth token.

The migration runner includes historical schema migrations followed by cleanup migrations. Keep those files in order when upgrading an existing database.

## Backblaze B2 setup

1. Create a private bucket and an application key scoped to that bucket.
2. Configure `B2_ENDPOINT`, `B2_REGION`, `B2_BUCKET`, `B2_KEY_ID` and `B2_APPLICATION_KEY` as server-side variables.
3. Allow the deployed application origin in B2 CORS for browser PUT uploads.
4. Generate short-lived presigned URLs on the server and validate object ownership and content type.

Do not store payment credentials, UPI PINs, bank passwords or other payment secrets in B2.

## API

Create a test order with a server-side API key:

```bash
curl -X POST "https://YOUR_APP_DOMAIN/api/v1/orders" \
  -H "Authorization: Bearer UPI_GATEWAY_TEST_YOUR_SECRET_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: order-demo-0001" \
  -d '{"amountMinor":1250,"currency":"INR","description":"Development test"}'
```

Amounts are in paise. Retrieve a test order with `GET /api/v1/orders?id=ORDER_ID` using the same key. Keep API keys on your server; never expose them in browser JavaScript or mobile application source.

## Production readiness

Before accepting real payments, complete the provider's official merchant onboarding, implement the provider-specific server adapter, verify signed callbacks or authenticated status responses, enforce idempotency and replay protection, match merchant/order/amount/currency exactly, and test the complete flow in the provider sandbox. Only an authoritative server-side provider result may mark an order paid.
