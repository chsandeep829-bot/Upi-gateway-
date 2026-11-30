# UPI Gateway

A merchant-facing UPI payment integration console built with Next.js, Firebase Authentication and Cloud Firestore.

## Current implementation (Phase 1 foundation)
- Email/password registration and login.
- Google sign-in.
- Authenticated merchant dashboard.
- Owner-scoped merchant profile stored in Firestore.
- Firestore rules deny browser access to provider secrets, API keys, webhook secrets and transaction records.
- Mobile-responsive dashboard and onboarding form.

## Not enabled yet
- Live payment processing, collection, payouts or settlement.
- Provider credential storage or provider API calls.
- Production API-key issuance and webhook signing.
- Refunds, transaction reconciliation or production analytics.

Do not present the current app as a live payment gateway. Provider integrations must use approved merchant accounts, provider-issued credentials and the provider's permitted settlement flow.

## Requirements
- Node.js 20+
- A Firebase project with Authentication and Cloud Firestore enabled
- A GitHub repository and a deployment environment for Next.js

## Local development
```bash
npm install
cp .env.example .env.local
npm run dev
```

Set the Firebase web-app values in `.env.local`. Never commit `.env.local`.

## Firebase setup
1. In Firebase Console → Authentication → Sign-in method, enable **Email/Password** and **Google**.
2. Add `localhost` and your deployed hostname under Authentication → Settings → Authorized domains.
3. Create a **Cloud Firestore** database.
4. Deploy the repository's `firestore.rules` file to the same Firebase project (Firestore → Rules). Do not leave Firestore in test mode.
5. Configure the six `NEXT_PUBLIC_FIREBASE_*` environment variables from `.env.example` in your local and deployment environments.
6. Redeploy the app after setting environment variables.

The merchant profile is stored at `merchants/{Firebase UID}`. Rules allow a signed-in user to read and update only their own profile. Provider secrets, API keys, webhook secrets and transactions are intentionally server-only and denied to browser clients.

Firebase documentation:
- Authentication: https://firebase.google.com/docs/auth
- Firestore setup: https://firebase.google.com/docs/firestore/quickstart
- Firestore security rules: https://firebase.google.com/docs/firestore/security/get-started

## Security requirements for Phase 2
- Verify Firebase ID tokens on every server-side merchant API request.
- Enforce merchant ownership on every database query and mutation.
- Store provider credentials only in a server-side secret store or encrypted vault; never return secret values to the browser.
- Generate and hash API keys server-side; show the full key only once.
- Sign outgoing webhooks and verify incoming provider webhook signatures.
- Add idempotency, replay protection, rate limits, audit logs and sandbox tests.
- Do not store card data or UPI PINs.
- Use only provider-authorized APIs and supported settlement arrangements.

## Two-phase roadmap
### Phase 1 — Core merchant platform
Authentication, merchant profile, provider connection scaffolding, API key lifecycle, webhook configuration and dashboard.

### Phase 2 — Payment processing and production readiness
Provider adapters (sandbox first), order creation/status verification, webhook processing, transaction ledger, refunds where supported, reconciliation, observability and deployment validation.
