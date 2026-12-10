# UPI Gateway

A merchant workspace for UPI checkout links and merchant business details. Built with Next.js, Firebase Authentication, Turso/libSQL and private Backblaze B2 storage.

## Detailed integration documentation

See [docs/INTEGRATION.md](docs/INTEGRATION.md) for live UPI checkout behaviour, test-only API endpoints, Android notification reconciliation, generic webhook intake, GitHub Actions/Cloudflare secrets and production go-live requirements. The public `/api/v1/orders` endpoint is still test-only; do not use it to collect real payments.

## Architecture

- **Firebase Authentication** — email/password and Google sign-in.
- **Turso/libSQL** — merchant profiles, merchant-account metadata, API-key hashes, payment links, orders, transactions and audit events.
- **Backblaze B2** — private storage for merchant-owned non-sensitive assets.
- **Next.js server routes** — verify Firebase ID tokens, enforce merchant ownership and encrypt saved merchant details before storing them.

## Connect Merchant

The dashboard's **Connect Merchant** page is for saving business account details — it is **not a payment-gateway API setup**.

Available merchant profiles:
- **PhonePe Business** — business name, required merchant ID and merchant UPI ID.
- **Google Pay for Business** — business name, required merchant/business ID and business UPI ID (VPA).
- **BharatPe for Business** — business name, merchant UPI ID and optional merchant ID/reference if shown.

Business name, merchant ID/business ID and UPI ID are required for each saved business profile. These details are encrypted at rest using `APP_ENCRYPTION_KEY`.

Saving these details only stores the merchant profile in this application. It does not log in to the provider's app, link the provider account, create a payment-gateway integration, or verify incoming payments. No API keys, API secrets, cookies, tokens, UPI PINs, OTPs, banking passwords or consumer-app passwords are requested.

## Bank Account

The merchant dashboard includes a dedicated **Bank Account** tab with account number, confirmation, IFSC and account-holder name fields. The bank name, branch, city and state are populated from Razorpay's public IFSC lookup. No UPI ID or penny-drop payment is requested in this tab.

The account number is encrypted at rest using the existing `APP_ENCRYPTION_KEY`; only its last four digits are returned to the browser. Ensure `APP_ENCRYPTION_KEY` is configured as a server-side secret before using this feature. Migration `0029_merchant_bank_accounts.sql` is applied by `npm run db:migrate`.

The tab's **Verified** status means the account-number format and IFSC/branch lookup checks passed. It does **not** prove that the account exists or that the entered account-holder name matches the bank's records. This status must not be used as proof of bank-account ownership or eligibility for settlements.

## Checkout behaviour

A payment link builds a standard `upi://pay` URI from the merchant's saved UPI ID, display name, fixed INR amount and order reference. The checkout displays a QR code and an **Open UPI app** action.

This is a direct UPI handoff to the merchant's UPI ID. After the customer pays, the configured Android Notification Forwarder can send an authenticated notification to the server. The server can match the order reference and exact INR amount and place the order in `pending_verification` for reconciliation. A notification is not independent bank-settlement proof and must never mark an order paid or activate a subscription. Only an authoritative server-side provider/bank confirmation may mark an order paid. A QR scan, app return, screenshot or customer statement must never mark an order paid.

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
