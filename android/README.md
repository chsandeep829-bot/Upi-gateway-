# UPI Gateway Android app

This is the combined Android app for the merchant gateway and notification-listener modules. The existing Next.js web dashboard remains the merchant-management console.

## Local build

Install JDK 17 and Android SDK platform 35, then run from this directory:

```bash
gradle :app:assembleDebug
```

Configure these Gradle properties or environment variables before using Firebase features:

- `FIREBASE_API_KEY`
- `FIREBASE_APP_ID`
- `FIREBASE_PROJECT_ID`
- `FIREBASE_SENDER_ID`
- `GOOGLE_WEB_CLIENT_ID` (OAuth web client ID for Google sign-in)
- `API_BASE_URL` (deployed dashboard/API origin, HTTPS)

The Firebase Android app must be registered in the same Firebase project as the web dashboard. Enable Email/Password and Google providers. Add Android package `com.upigateway.app` and its signing certificate fingerprints to Firebase where required.

GitHub Actions reads Firebase values from repository secrets named `ANDROID_FIREBASE_API_KEY`, `ANDROID_FIREBASE_APP_ID`, `ANDROID_FIREBASE_PROJECT_ID`, `ANDROID_FIREBASE_SENDER_ID`, and `ANDROID_GOOGLE_WEB_CLIENT_ID`. Set repository variable `ANDROID_API_BASE_URL` to the HTTPS web dashboard origin. Do not commit service-account keys or private credentials.

## Connect the listener

1. Sign in to the Android app using the same Firebase project as the merchant dashboard.
2. Enter the package names of the UPI apps and provider apps you explicitly choose in their separate fields.
3. Tap **Save and sync source lists**.
4. Grant notification access in Android Settings.
5. Keep the app signed in. New notifications from enabled packages send metadata to `POST /api/notification/events`.
6. The merchant dashboard shows recent notification events. Enabled webhook endpoints receive a signed `notification.received` event through the outbox dispatcher.

The Android app lists launchable apps installed on the device. Choose UPI apps and payment-provider apps separately; it does not guess or auto-classify payment apps. Use only apps you intend to monitor.

## Notification privacy and payment safety

The listener processes only the posting app package name and notification timestamp. It never reads or uploads notification title, body, expanded text, extras, images, account identifiers or payment references. Users choose source packages separately and can revoke notification access in Android Settings.

Notification events are metadata signals only. They must never mark an order as paid or replace a provider's verified API response or bank reconciliation. This project is not a live payment processor.

## Signed release APK

Run **Build Signed UPI Gateway Android Release** from GitHub Actions. It uses the existing repository secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD`, verifies the APK signature, and uploads a release artifact. Add the Firebase Android app signing certificate fingerprints to Firebase where required for Google sign-in.

## Backend setup

The deployment migration runner applies `database/migrations/0007_notification_webhooks.sql`, which creates notification-source, notification-event and webhook-outbox tables. The legacy `002_notification_listener.sql` file is retained only as historical source; use the numbered migration runner for deployment.
