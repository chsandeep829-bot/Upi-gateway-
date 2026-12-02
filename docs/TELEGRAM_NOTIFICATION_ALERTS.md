# Telegram notification alerts

Telegram destinations are optional, merchant-owned alert targets.

## Setup

1. Create a bot using Telegram's official BotFather. Keep its token private.
2. Open the bot in Telegram and send `/start`.
3. Obtain the numeric chat ID for the chat where the bot should send alerts.
4. In the signed-in merchant dashboard, open **API & Docs → Webhooks**, enter the bot token and numeric chat ID, and add the destination.
5. Enable the destination. The token is encrypted at rest using the existing `APP_ENCRYPTION_KEY` setting.

The bot token is never returned by the API after saving. It is not written to audit metadata. Rotate it by deleting and re-adding the destination if it is exposed.

## What is sent

Only a generic alert containing:
- Generated event ID
- Selected app category
- Android package name
- Notification timestamp

The alert excludes SMS text, notification title/body, OTPs, PINs, credentials, account/card identifiers, payment references and payment amounts.

## Delivery

The existing scheduled webhook dispatcher also drains Telegram delivery jobs. It uses Telegram's fixed HTTPS API host, short timeouts, no redirects, and bounded retries. Delivery failures do not alter payment-order status.

## Important

These are notification signals, not payment confirmations. Verify all payments through the provider's authenticated API/webhook or bank reconciliation. Never fulfil an order based only on a Telegram message or Android notification.
