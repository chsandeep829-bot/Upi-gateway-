# UPI Gateway Notification Forwarder

An Android companion app that monitors notifications only from apps explicitly selected by the device owner and forwards privacy-limited event metadata to the paired dashboard.

## Experience
- Premium dark interface using the shared UPI Gateway brand mark.
- **Choose apps** opens the installed launchable-app list with multi-select checkboxes.
- Permission status, pause/resume controls, selected-app count, recent local previews, and clear-history actions are available on the home screen.
- Android Notification Access must be granted manually in system settings.
- Existing package ID remains `com.upigateway.listener` so this is an in-place upgrade.

## What gets forwarded
After pairing, the app sends only:
- selected app package name
- event ID and stable retry ID
- paired device ID
- notification timestamp

Notification title and preview text are redacted and encrypted locally using AES-256-GCM with an Android Keystore key. They are not uploaded. The forwarder does not extract or send payment amounts, UTRs, account details, message content, or payment status. A notification must never be treated as proof of payment.

## Privacy and controls
- Only checked apps are monitored.
- Pause stops new capture and forwarding.
- Common email addresses, phone numbers, long numbers, UPI IDs, and clearly labelled OTP-like values are masked before local storage. This is best-effort and may not identify every sensitive value.
- Up to 99 recent previews are stored encrypted on-device and can be deleted at any time.
- Device credentials are stored locally; disconnecting revokes the paired device when the server is reachable.
- Use only on a device and apps you are authorized to manage.

## Pairing
1. Sign in to the UPI Gateway dashboard.
2. Open **Connect App** and generate a one-time pairing code.
3. Enter the 8-digit code in this app and tap **Verify and connect**.
4. The code expires after 5 minutes and can be used once.
5. Select the apps to monitor. The selected package list is synced to the paired workspace.

## Build
Open this folder in Android Studio, or use **Actions → Build Notification Listener APK** to build a debug APK. The signed release workflow is **Build Signed Notification Listener Release APK**.

For signed releases, configure these GitHub Actions secrets:
- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

Keep the keystore and its passwords private and maintain a secure backup. The same signing key is needed for future in-place app updates.

Package name: `com.upigateway.listener`.
