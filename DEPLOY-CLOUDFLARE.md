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

## Connect Merchant

The Connect Merchant page stores business account details for:
- PhonePe Business — business name, merchant UPI ID and optional merchant ID/reference.
- Google Pay for Business — business name, business UPI ID (VPA) and optional merchant/business reference.
- BharatPe for Business — business name, merchant UPI ID and optional merchant ID/reference.

This is a merchant profile form, not a payment-gateway API connection. It does not ask for API keys, API secrets, cookies, tokens, UPI PINs, OTPs or banking passwords. Merchant details are encrypted at rest using `APP_ENCRYPTION_KEY`. Saving a UPI ID does not independently verify payment settlement or enable provider payment processing.

## Important payment limitations

- A direct UPI QR/intent sends the customer to their UPI app; it does not notify this website whether money arrived.
- QR scans, app returns, screenshots, SMS, notifications and customer statements must never mark an order as paid.
- Keep an order pending until an authorized provider integration confirms payment using a signed callback or authenticated status lookup.
- Complete provider onboarding and all applicable merchant requirements before accepting live payments.
- Verify Firebase authorized domains include the final deployed hostname before using sign-in.
