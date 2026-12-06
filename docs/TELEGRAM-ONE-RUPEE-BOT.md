# Telegram ₹1 Payment Bot

This bot uses the existing UPI Gateway **live** order API. It does not use the test endpoint and does not expose the live API key to Telegram users.

## Commands

- `/start` or `/help` — show instructions
- `/pay` — create a unique ₹1 (100 paise) live UPI order and send the hosted checkout link
- **Check payment status** button — query the same order through the authenticated live API

Each `/pay` request creates a fresh order with a unique idempotency key. The live API requires the merchant profile to have a valid UPI ID and payment display name.

## Required server environment variables

Set these as encrypted Cloudflare Worker secrets / deployment secrets. Do not commit them or send them in chat.

- `TELEGRAM_BOT_TOKEN` — token created with Telegram's official BotFather
- `TELEGRAM_WEBHOOK_SECRET` — random secret of at least 32 characters, used to authenticate Telegram webhook requests
- `ONE_RUPEE_LIVE_API_KEY` — active live API key belonging to the merchant receiving the ₹1 payment
- `APP_BASE_URL` — public HTTPS origin of this UPI Gateway deployment, e.g. `https://your-worker.example.workers.dev`

## Register the webhook

After deploying and setting the secrets, register this URL with Telegram. Run the command from a trusted terminal, replacing the placeholders:

```bash
curl -X POST "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://YOUR_APP_HOST/api/telegram/webhook","secret_token":"YOUR_TELEGRAM_WEBHOOK_SECRET"}'
```

Check the webhook with:

```bash
curl "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/getWebhookInfo"
```

## Payment status note

The bot reports the status returned by the gateway. The current live API describes successful status as notification-matched and **not independently bank verified**. Do not treat a notification match as bank settlement confirmation.
