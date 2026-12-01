# UPI Gateway Android app

This is the single Android app for the Notification Listener and Payment Gateway modules. The existing Next.js web dashboard remains the merchant-management console.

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
- `API_BASE_URL` (deployed Next.js dashboard/API origin, HTTPS)

The Firebase Android app must be registered in the same Firebase project as the web dashboard. Enable Email/Password and Google providers. Add the Android package `com.upigateway.app` and its signing certificate fingerprints to Firebase where required.

GitHub Actions reads the Firebase values from repository Actions secrets named `ANDROID_FIREBASE_API_KEY`, `ANDROID_FIREBASE_APP_ID`, `ANDROID_FIREBASE_PROJECT_ID`, `ANDROID_FIREBASE_SENDER_ID`, and `ANDROID_GOOGLE_WEB_CLIENT_ID`. Set the non-secret `ANDROID_API_BASE_URL` repository variable to the HTTPS web dashboard origin. Do not commit service-account keys or other private credentials.

## Notification privacy

The listener intentionally processes only the posting app package name and notification timestamp. It never reads or uploads notification title, body, expanded text, extras, images, account identifiers, payment references, or other notification content. Users manually select package names in two separate lists and must grant Android's notification access in Settings. Access can be revoked there at any time.

Notification events are metadata signals only. They must never mark an order as paid or replace a provider's verified API response or signed webhook.

## Backend migration

Apply `database/migrations/002_notification_listener.sql` to the same Turso database used by the web app before using source synchronization or event ingestion.
