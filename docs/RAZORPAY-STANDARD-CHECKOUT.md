# Razorpay Standard Checkout (live credentials)

This integration adds Razorpay Standard Checkout to existing UPI Gateway payment-link checkout pages.

## Scope and settlement limitation

Standard Checkout charges the Razorpay account whose credentials create the order. It does not automatically split or settle funds to each merchant's bank account or UPI ID. A multi-merchant platform needs the appropriate Razorpay product and written approval for the platform/merchant and settlement model before collecting payments on behalf of merchants. Do not describe this integration as merchant-wise settlement.

## Scope and safety

- This branch accepts **Razorpay live credentials only**. The server rejects keys that do not start with `rzp_live_`.
- The Razorpay Key Secret and webhook secret are server-only. Never use a `NEXT_PUBLIC_` prefix for either.
- Standard Checkout processes the payment against the Razorpay account whose credentials create the order. It does not automatically route funds to the UPI ID saved on a merchant profile or settle to individual sub-merchants. Do not enable live keys until Razorpay has approved the intended platform/merchant and settlement model.
- Migration `0027_payment_provider_attempts.sql` adds `payment_provider_attempts`. Razorpay order IDs remain separate from the canonical Gateway UPI order so choosing Razorpay cannot overwrite the merchant's UPI order reference. `payment_links`, `payment_orders` and `transactions` remain the shared merchant-facing payment records.
- The integration calls the Razorpay REST API with server-side `fetch`; an SDK dependency is not required and this keeps the Cloudflare OpenNext runtime compatible.

## Environment variables

For local development, put these in an ignored `.env.local` file (do not commit it):

```dotenv
RAZORPAY_KEY_ID=rzp_live_your_key_id
RAZORPAY_KEY_SECRET=your_live_key_secret
RAZORPAY_WEBHOOK_SECRET=your_separate_webhook_signing_secret
```

For Cloudflare Workers, add them as secrets:

```sh
npx wrangler secret put RAZORPAY_KEY_ID
npx wrangler secret put RAZORPAY_KEY_SECRET
npx wrangler secret put RAZORPAY_WEBHOOK_SECRET
```

Set each value interactively when prompted. The example values in `.env.example` are placeholders only.

## Endpoints

- `POST /api/razorpay/create-order` — body: `{ "token": "<checkout-link-token>" }`. The server loads the amount from Turso; it never trusts an amount supplied by the browser. Minimum amount is 100 paise.
- `POST /api/razorpay/verify-payment` — body contains `token`, `razorpay_payment_id`, `razorpay_order_id` and `razorpay_signature`. The server verifies HMAC-SHA256 and independently fetches the payment from Razorpay. It marks an order paid only when the payment is captured and order, amount and currency match.
- `POST /api/razorpay/webhook` — verifies the raw request body using `X-Razorpay-Signature` and the separate `RAZORPAY_WEBHOOK_SECRET`; it handles `payment.captured` and independently confirms the payment through the API.

## Razorpay dashboard setup

1. Use Live Mode and copy the live Key ID and Key Secret.
2. Add a webhook URL: `https://YOUR-DOMAIN/api/razorpay/webhook`.
3. Subscribe to the `payment.captured` event.
4. Set a separate webhook signing secret and store the same value as `RAZORPAY_WEBHOOK_SECRET`.
5. Keep production checkout disabled until the PR checks and settlement approval are complete.

## Test

1. Install project dependencies using the existing lockfile/package manager.
2. Set the three environment variables above.
3. Start locally with `npm run dev` or deploy a preview using `npm run preview`.
4. Create a payment link in the dashboard and open its checkout URL.
5. Click **Pay with Razorpay** and do not run a live payment as a functional test; validate in a separate Razorpay test environment before production.
6. Confirm the browser callback succeeds and the checkout status changes to paid.
7. For automated functional tests, use a separate Razorpay test environment and its matching test webhook secret and confirm the endpoint acknowledges the event without creating a duplicate transaction.

The existing UPI QR/app flow remains in place. This Razorpay button is an additional checkout option; it does not disable the notification forwarder or make the UPI QR path Razorpay-verified. Only the method that successfully verifies first can mark the shared payment link paid; a later confirmation from the other method is rejected rather than double-crediting the order.
