# UPI Gateway SMS & Notification Forwarder

Android companion app for pairing a phone with the UPI Gateway dashboard, monitoring notifications from apps explicitly selected by the device owner, and composing user-reviewed SMS messages.

## Notification forwarding
1. Generate an 8-digit one-time pairing code in the Android app.
2. Enter it in the signed-in merchant dashboard under **Connect App**.
3. Check the connection in the Android app.
4. Grant Android Notification Access and explicitly select the apps to monitor.
5. Pause/resume monitoring or disconnect the device at any time.

Only selected-app notification events are captured. Notification previews are redacted and encrypted locally. The gateway receives metadata only: event ID, retry ID, paired device ID, package name, source type and timestamp. A conservative on-device parser may recognize an incoming amount when a currency amount appears alongside an incoming-payment phrase. If recognized, only the amount in paise and the `INCOMING_UNVERIFIED` label are sent to the configured Telegram destination; raw notification text is never sent. The amount is a notification-derived estimate, not payment verification.

## SMS sharing
The **Compose and review SMS** feature opens the device's installed SMS app using Android's SMS composer. The user enters the recipient and message, reviews it, and must tap Send in that app. This app does not request READ_SMS, RECEIVE_SMS or SEND_SMS permissions and does not silently read or forward incoming SMS messages.

## Payment safety
A notification or SMS is not proof of payment. Do not mark an order paid based on message text. Verify payments using an authenticated payment-provider API/webhook and server-side reconciliation.

## Privacy controls
- Explicit app selection and Android Notification Access permission.
- Pause/resume monitoring.
- Encrypted, redacted local preview history with clear-history control.
- Device disconnect/revocation.
- WorkManager retries with stable event IDs and server-side idempotency.
- No SMS inbox access or automatic SMS sending.

## Build
Open this folder in Android Studio, or use Actions → Build Notification Listener APK to build a debug APK. The signed release workflow is Build Signed Notification Listener Release APK.

Configure these GitHub Actions secrets for signed releases: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.

Keep the signing keystore and passwords private. The same signing key is required for future in-place updates.

Package name: `com.upigateway.listener`.


## External destinations (v1.5.0)
- Optional Telegram Bot API delivery to a private chat or group using a bot token and chat ID configured in the Android app.
- Optional custom HTTPS webhook with an optional Bearer secret.
- Destination credentials are encrypted at rest using an AES-GCM key held by Android Keystore.
- Telegram receives event metadata and, only when the conservative local parser recognizes an incoming amount, the amount in paise marked `INCOMING_UNVERIFIED`. Raw notification title/body, previews, OTPs, passwords, UTRs, account identifiers and payment status are never sent. Custom HTTPS webhooks remain metadata-only.
- Use only a Telegram bot/group and HTTPS endpoint that you own or are authorized to use. Keep bot tokens and webhook secrets private.
- A detected amount can be missed or misclassified because notification wording varies. Telegram labels it NOT VERIFIED. A successful notification delivery is not payment confirmation. Verify payment independently through an authenticated provider API/webhook.
