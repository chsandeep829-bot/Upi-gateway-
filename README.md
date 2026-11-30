# UPI Gateway

A merchant-facing UPI payment platform starter. This first milestone contains the Next.js frontend foundation and Firebase Authentication with Google sign-in.

## Current milestone
- Next.js App Router frontend
- Firebase email/password and Google authentication foundation
- Mobile-friendly merchant dashboard shell
- Environment-based Firebase configuration
- No real-money payment processing is enabled

## Requirements
- Node.js 20+
- A Firebase project
- A GitHub repository

## Run locally
```bash
npm install
cp .env.example .env.local
npm run dev
```

Fill in the Firebase web-app values in `.env.local`.

## Enable Google sign-in
1. Open the Firebase console and select your project.
2. Go to Authentication → Sign-in method.
3. Enable Google and save.
4. Add `localhost` and your deployed domain under Authorized domains.
5. Register a Firebase Web App and copy its configuration into `.env.local`.

Firebase's official guide: https://firebase.google.com/docs/auth/web/google-signin

## Security notes
- Never commit `.env.local`, provider credentials, merchant API secrets, or webhook secrets.
- Firebase client configuration is not a substitute for backend authorization.
- A future backend must verify Firebase ID tokens on every protected request and enforce merchant-level data isolation.
- Payment processing must remain in provider sandbox until the provider authorizes the integration and the required compliance checks are completed.

## Planned modules
1. Authentication and merchant profile
2. Provider connection settings
3. Merchant API key management
4. Payment checkout and provider adapter (sandbox first)
5. Incoming provider webhooks and outgoing merchant webhooks
6. Transactions, refunds, settlement reconciliation and audit logs
