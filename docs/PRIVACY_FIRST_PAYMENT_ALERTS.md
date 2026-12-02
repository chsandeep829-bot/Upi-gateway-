# Privacy-first payment alert implementation notes

This branch deliberately keeps the existing notification listener metadata-only. It does not add SMS-reading permissions or transmit message contents.

## Added foundation

- `PaymentSignalClassifier` is a local-only classifier for a future, explicit opt-in flow.
- It returns only a coarse category: received, sent, not-payment, or sensitive/unknown.
- It rejects common OTP, credential, PIN, and long numeric identifier patterns.
- Callers must never persist or upload the input title/body. The classifier output is not a payment verification result.
- Telegram destinations now receive only generated event ID, selected app category, Android package name and timestamp. Bot tokens are encrypted at rest; see `TELEGRAM_NOTIFICATION_ALERTS.md`.

## Important product boundaries

1. Do not request SMS permissions for the notification-only feature.
2. SMS support must be a separate, clearly explained opt-in feature. Google Play restricts SMS permissions to eligible core use cases; sideloading does not remove privacy obligations.
3. Do not forward full SMS or notification text to Telegram, webhooks, or another phone. It may contain OTPs, account details, card data, or private messages.
4. A payment alert is only a user-facing signal. Never mark an order paid from SMS/notification content. Verify through a provider API/webhook or reconciliation.
5. Sending SMS to another number should use the system SMS composer for user review and confirmation, not silent background sending.
6. Provide per-source and per-destination controls, visible permission state, a pause switch, and local event-history deletion.

## Current implementation status

The Android app still supports selected-app notification metadata events. Telegram alert delivery and webhook fan-out are implemented for these metadata-only events. SMS reception and outbound SMS are not implemented; they require separate permission, policy, destination and security reviews.
