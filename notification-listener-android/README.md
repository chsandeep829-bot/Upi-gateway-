# UPI Gateway SMS & Notification Forwarder

Android companion app for pairing a phone with the UPI Gateway dashboard, monitoring notifications from apps explicitly selected by the device owner, and composing user-reviewed SMS messages.

## Notification forwarding
1. Generate an 8-digit one-time pairing code in the Android app.
2. Enter it in the signed-in merchant dashboard under **Connect App**.
3. Check the connection in the Android app.
4. Grant Android Notification Access and explicitly select the apps to monitor.
5. Pause/resume monitoring or disconnect the device at any time.

Only selected-app notification events are captured. Notification previews are redacted and encrypted locally. The gateway receives metadata only: event ID, retry ID, paired device ID, package name, source type and timestamp. Notification titles, message bodies, OTPs, payment amounts, UTRs, account details and payment status are not uploaded.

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
