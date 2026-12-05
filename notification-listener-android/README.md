# UPI Gateway Notification Forwarder

Minimal Android companion app for forwarding notifications from apps explicitly selected by the device owner to the UPI Gateway dashboard.

## Setup
1. Sign in to the UPI Gateway dashboard and open **Connect Merchant**.
2. Generate a new Android device token.
3. Open this app, paste the token, and run **Test connection**.
4. Enable this app under Android **Notification access**.
5. Select the bank/payment apps whose notifications should be forwarded.

## What the app does
- Securely stores the device token using Android Keystore encryption.
- Captures notifications only from selected apps.
- Redacts notification content on-device before sending it to the dashboard.
- Retries temporary network failures using Android WorkManager.
- Provides controls to test, replace, or disconnect the device token.

## What the app does not do
- It does not read the SMS inbox or request SMS permissions.
- It does not send SMS messages.
- It does not send data to Telegram or third-party custom webhooks.
- It does not forward OTPs or verification codes.
- It does not verify payment settlement or mark orders as paid.

Notification events are unverified alerts only. Use an authenticated payment-provider API/webhook and reconciliation for actual payment confirmation.

## Build
Open this folder in Android Studio, or use GitHub Actions:
- **Build Notification Listener APK** for a debug build.
- **Build Signed Notification Listener Release APK** for a signed release.

Configure these repository secrets for signed releases: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD`.

Package: `com.upigateway.listener`
Version: `1.9.0`
