# UPI Gateway

A merchant workspace for UPI checkout links and merchant business details. Built with Next.js, Firebase Authentication, Turso/libSQL and private Backblaze B2 storage.

## Payment confirmation

The app creates direct UPI QR/Intent handoffs to the merchant's saved UPI ID. It does not independently receive bank confirmation for payments made directly to arbitrary merchant VPAs. The generic signed webhook endpoint is review-only and is not a bank/PSP adapter.

Automatic confirmation requires an authorized acquiring bank/PSP integration for the merchant's actual collection flow. Verify the provider's callback signature and/or call its authenticated transaction-status API server-side, then match merchant account, VPA, order reference, amount and currency before changing an order to paid. Never mark an order paid from a QR scan, app return, screenshot, customer statement or unverified webhook.

## Architecture

- **Firebase Authentication** — email/password and Google sign-in.
- **Turso/libSQL** — merchant profiles, payment links, orders, transactions and audit events.
- **Backblaze B2** — private storage for merchant-owned non-sensitive assets.
- **Next.js server routes** — verify Firebase ID tokens, enforce merchant ownership and encrypt saved merchant details before storing them.

## Connect Merchant

The dashboard's Connect Merchant page saves business details and the destination UPI ID. It does not log in to a provider app, link a bank account, create a payment-gateway integration, or verify incoming payments.

The saved UPI ID is used to build direct UPI payment links and QR codes. Merchants must ensure that the VPA belongs to the intended receiving account.

## API

The public test-order API is test-only. The live order endpoint creates a UPI intent checkout handoff; it does not initiate or verify a bank transfer. Keep API keys on your server and never expose them in browser JavaScript or mobile application source.

## Local development

Requirements: Node.js 20+, a Firebase project, a Turso database and a private Backblaze B2 bucket.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Configure environment values in .env.local and in your deployment platform. Never commit environment files, Turso auth tokens, Firebase Admin private keys, B2 application keys or the encryption key.
