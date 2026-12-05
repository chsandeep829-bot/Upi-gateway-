# Cloudflare Workers deployment

This repository uses the OpenNext Cloudflare adapter for its Next.js application.

## GitHub Actions secrets

Add these under **Settings → Secrets and variables → Actions**. Never commit them or paste them into chat.

- `CLOUDFLARE_API_TOKEN` — scoped to deploy/edit the target Worker.
- `TURSO_DATABASE_URL`
- `TURSO_AUTH_TOKEN`
- `FIREBASE_ADMIN_PROJECT_ID`
- `FIREBASE_ADMIN_CLIENT_EMAIL`
- `FIREBASE_ADMIN_PRIVATE_KEY`
- `B2_ENDPOINT`
- `B2_REGION`
- `B2_BUCKET`
- `B2_KEY_ID`
- `B2_APPLICATION_KEY`
- `APP_ENCRYPTION_KEY` — exactly 64 hexadecimal characters (32 random bytes).
- `APP_BASE_URL` — the final HTTPS application origin.

The Firebase web-app settings in `src/lib/firebase.ts` are public client configuration. Firebase Admin service-account credentials remain server-side.

## Deploy

Run **Deploy UPI Gateway to Cloudflare Workers** from the repository's Actions tab, or push a change to the configured production paths on `main`.

Expected Worker name: `upi-gateway`.

The deployment workflow applies the ordered Turso migrations, builds and deploys the Worker, then applies server-side Worker secrets. Migrations `0016_remove_mivopay_checkout.sql` and `0017_remove_notification_features.sql` remove the retired MivoPay checkout fields/provider row and notification/MacroDroid/Telegram data tables. Historical migration files remain in the repository so existing installations can replay the migration history safely; the cleanup migrations run after them.

## Merchant provider connections

The dashboard includes provider-specific credential forms for Paytm Payment Gateway, PhonePe Payment Gateway, BharatPe (only where an official merchant API is enabled), Razorpay, Cashfree, PayU, CCAvenue, Easebuzz, Instamojo and custom provider metadata.

Credentials are encrypted at rest using `APP_ENCRYPTION_KEY`. Saving credentials only creates a **pending** provider connection. A provider-specific server adapter, official merchant approval, sandbox testing and authenticated payment verification are still required before live payment processing can be enabled.

Google Pay, PhonePe UPI, Paytm UPI and BHIM are customer-facing UPI apps. Customers can use them with the merchant's UPI QR/intent; they are not interchangeable merchant gateway APIs and the app does not ask customers for UPI PINs, OTPs or consumer-app passwords.

## Important payment limitations

- A direct UPI QR/intent sends the customer to their UPI app; it does not notify this website whether money arrived.
- QR scans, app returns, screenshots, SMS, notifications and customer statements must never mark an order as paid.
- Keep an order pending until an authorized provider integration confirms payment using a signed callback or authenticated status lookup.
- Complete provider onboarding and all applicable merchant requirements before accepting live payments.
- Verify Firebase authorized domains include the final deployed hostname before using sign-in.
