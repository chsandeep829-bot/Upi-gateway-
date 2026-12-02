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

The Firebase web-app configuration is defined in `src/lib/firebase.ts`. Those six Firebase client settings are public configuration and are not required as GitHub Actions secrets. Never place Firebase Admin service-account credentials in the client configuration.

The account ID is already set in the workflow. The workflow checks that required secrets exist, builds the Next.js app with OpenNext, deploys the Worker, and then writes server-side values as Worker secrets.

## Deploy

Run **Deploy UPI Gateway to Cloudflare Workers** from the repository's Actions tab, or push a change to the configured production paths on `main`.

Expected Worker name: `upi-gateway`.
Expected workers.dev address: `https://upi-gateway.<your-workers-subdomain>.workers.dev`.

## Important

- Do not use another project's Cloudflare API token.
- The Worker is a deployment target, not a payment provider. The current order API remains test-only.
- Verify Firebase authorized domains include the final workers.dev hostname before using Firebase sign-in.
- Restrict the Firebase API key to the appropriate Firebase APIs and authorized domains where supported.
- Keep provider credentials and merchant payment activation disabled until official provider onboarding is complete.
