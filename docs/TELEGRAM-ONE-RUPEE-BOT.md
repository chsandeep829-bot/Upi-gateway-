# Telegram ₹1 Payment Bot

- `/start` or `/help`: short help
- `/pay`: creates a ₹1 live UPI checkout
- Each order is linked to the Telegram chat that requested it.
- When a matching signed payment webhook arrives, the bot immediately sends the order reference, amount, event type and review status to that chat.
- The status button checks the authenticated live order API.

## Required encrypted server secrets

- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_WEBHOOK_SECRET` (32+ characters)
- `ONE_RUPEE_LIVE_API_KEY` (merchant live key)
- `APP_BASE_URL` (public HTTPS gateway origin)
- `PAYMENT_WEBHOOK_SECRET`
- `PAYMENT_PROVIDER_CODE`

Never commit tokens or API keys.

## Register Telegram webhook

Set Telegram's webhook URL to `https://YOUR_GATEWAY_HOST/api/telegram/webhook` and use `TELEGRAM_WEBHOOK_SECRET` as Telegram's `secret_token`.

## Payment webhook

The payment sender calls `POST /api/webhooks/payments` using the documented HMAC signature. The gateway matches order reference, INR amount, provider code and merchant account before sending an update to the Telegram chat.

**Important:** the existing generic webhook intake stores successful events as `needs_review` and returns `paid: false`. Telegram therefore reports “review required”, not “paid” or “verified”. This is an immediate webhook push, not a five-second polling loop; the backend does not independently verify bank settlement.
