# Privacy-first payment alert implementation notes

This branch deliberately keeps the existing notification listener metadata-only. It does not add SMS-reading permissions or transmit message contents.

## Added foundation

- `PaymentSignalClassifier` is a local-only classifier for a future, explicit opt-in flow.
- It returns only a coarse category: received, sent, not-payment, or sensitive/unknown.
- It rejects common OTP, credential, PIN, and long numeric identifier patterns.
- Callers must never persist or upload the input title/body. The classifier output is not a payment verification result.

## Important product boundaries

1. Do not request SMS permissions for the notification-only feature.
2. SMS support must be a separate, clearly explained opt-in feature. Google Play restricts SMS permissions to eligible core use cases; sideloading does not remove privacy obligations.
3. Do not forward full SMS or notification text to Telegram, webhooks, or another phone. It may contain OTPs, account details, card data, or private messages.
4. A payment alert is only a user-facing signal. Never mark an order paid from SMS/notification content. Verify through a provider API/webhook or reconciliation.
5. Sending SMS to another number should use the system SMS composer for user review and confirmation, not silent background sending.
6. Provide per-source and per-destination controls, visible permission state, a pause switch, and local event-history deletion.

## Current implementation status

The Android app still supports the existing selected-app notification metadata events. This commit does not claim to implement SMS reception, Telegram delivery, webhook fan-out, or outbound SMS. Those require separate permission, backend, destination configuration, and security reviews.
