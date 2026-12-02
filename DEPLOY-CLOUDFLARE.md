# Cloudflare Workers deployment

This repository uses the OpenNext Cloudflare adapter for its existing Next.js 15 application.

## GitHub Actions setup

Add the following as **GitHub Actions repository secrets** (Settings → Secrets and variables → Actions → New repository secret). Do not commit these values or paste them into chat.

- CLOUDFLARE_API_TOKEN — Cloudflare API token scoped to this account with permission to deploy/edit Workers.
- TURSO_DATABASE_URL
- TURSO_AUTH_TOKEN
- FIREBASE_ADMIN_PROJECT_ID
- FIREBASE_ADMIN_CLIENT_EMAIL
- FIREBASE_ADMIN_PRIVATE_KEY
- B2_ENDPOINT
- B2_REGION
- B2_BUCKET
- B2_KEY_ID
- B2_APPLICATION_KEY
- APP_ENCRYPTION_KEY — exactly 64 hexadecimal characters (32 random bytes).
- WEBHOOK_DISPATCH_SECRET — optional until webhook delivery is enabled; use a randomly generated value of at least 32 characters. Store the same value as a GitHub Actions secret and Worker secret.

Set the repository variable `WEBHOOK_DISPATCH_URL` to the deployed HTTPS origin, for example `https://your-worker.example.com`, with no trailing path.

The Firebase web-app configuration is defined in `src/lib/firebase.ts`. Those six Firebase client settings are public configuration and are not required as GitHub Actions secrets. Never place Firebase Admin service-account credentials in the client configuration.

The deployment workflow applies additive Turso migrations, builds and deploys the Worker, and writes configured server-side values as Worker secrets. If WEBHOOK_DISPATCH_SECRET is not set, normal app deployment still works, but webhook endpoints cannot be enabled.

## Deploy

Run **Deploy UPI Gateway to Cloudflare Workers** from the repository's Actions tab, or push a change to the configured production paths on `main`.

Expected Worker name: `upi-gateway`.

## Webhook delivery setup

1. Generate a unique random secret locally (at least 32 characters). Do not paste it into chat or commit it.
2. Add it as the GitHub Actions secret `WEBHOOK_DISPATCH_SECRET`.
3. Add the same value as a Worker secret if deployment does not automatically apply it.
4. Set the GitHub Actions repository variable `WEBHOOK_DISPATCH_URL` to the app's HTTPS origin.
5. Run **Deploy UPI Gateway to Cloudflare Workers**.
6. Enable the **Deliver queued merchant webhooks** workflow. It runs every five minutes and can also be started manually.
7. Register a public HTTPS endpoint in the merchant dashboard, copy its signing secret once, and enable it.

The dispatcher sends `notification.received` events only. Payloads contain app package name, source category, device ID and timestamp—not notification text, account details, UPI references or payment status. Receivers should verify `X-Webhook-Signature` as HMAC-SHA256 over `<timestamp>.<raw request body>` and deduplicate using the event ID. Redirect responses are not followed. Failed deliveries retry with backoff up to five attempts.

## Important

- Do not use another project's Cloudflare API token.
- The Worker is a deployment target, not a payment provider. The current order API remains test-only.
- A notification event is not proof that funds were received and never changes an order to paid.
- Webhook destinations must be public HTTPS hostnames. Review endpoint ownership and destination safety before enabling delivery; do not use endpoints you do not control.
- Verify Firebase authorized domains include the final deployed hostname before using Firebase sign-in.
- Keep provider credentials and merchant payment activation disabled until official provider onboarding is complete.
