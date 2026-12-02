# UPI Gateway Notification Forwarder

Android companion app for securely pairing a phone with the UPI Gateway dashboard and forwarding limited notification event metadata from apps explicitly selected by the device owner.

## Android-generated device pairing
1. Open this app and tap **Generate 8-digit connection code**.
2. The app creates a random one-time code and registers its hash with the gateway.
3. Sign in to the merchant dashboard and open **Connect App**.
4. Enter the code displayed on Android and select **Connect device**.
5. Return to Android and tap **Check connection**. The app activates its locally generated device credential after the server confirms the claim.
6. Select the apps to monitor and grant Android Notification Access.

Codes expire after five minutes, can be claimed once, and are rate-limited. The app keeps the device credential locally; the server stores only its keyed hash.

## Privacy and event forwarding
- Only apps explicitly selected by the device owner are monitored.
- Notification previews are redacted and encrypted locally; message text is never uploaded.
- The forwarder sends only event ID, stable retry ID, paired device ID, package name and notification timestamp.
- It does not upload notification titles, message previews, account details, payment amounts, UTRs or payment status.
- The gateway emits notification.received webhooks for accepted metadata events.
- A notification is not proof of payment and must not mark an order paid. Payment verification must come from an authorized, independent provider/bank integration.

## App controls
- Android Notification Access permission status and settings shortcut.
- Installed-app picker with explicit multi-selection.
- Pause/resume forwarding.
- Encrypted local preview history and clear-history control.
- Device disconnect/revocation.
- WorkManager retry with stable event IDs and server-side idempotency.

## Build
Open this folder in Android Studio, or use Actions → Build Notification Listener APK to build a debug APK. The signed release workflow is Build Signed Notification Listener Release APK.

Configure these GitHub Actions secrets for signed releases: ANDROID_KEYSTORE_BASE64, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD.

Keep the signing keystore and passwords private. The same signing key is required for future in-place updates.

Package name: com.upigateway.listener.