# UPI Gateway Android app

One Android app combines merchant sign-in, selected-app notification monitoring and a link to the web merchant dashboard.

## Build

Use JDK 17 and Android SDK platform 35. From this directory run:

```bash
gradle :app:assembleDebug
```

Configure these Gradle properties or environment variables:
- `ANDROID_FIREBASE_API_KEY`
- `ANDROID_FIREBASE_APP_ID`
- `ANDROID_FIREBASE_PROJECT_ID`
- `ANDROID_FIREBASE_SENDER_ID`
- `ANDROID_GOOGLE_WEB_CLIENT_ID` (OAuth web client ID)
- `ANDROID_API_BASE_URL` (HTTPS origin of the deployed Next.js app)

The Firebase Android app must be registered in the same Firebase project as the web dashboard. Enable Email/Password and Google sign-in. Register package `com.upigateway.app` and add signing certificate fingerprints as required.

## Notification privacy

The app displays launchable apps installed on the device and lets the user explicitly select UPI apps or payment-provider apps. The Android notification-listener permission is granted separately in system settings and can be revoked there.

The listener reads only the notification's posting package name, ID and timestamp. It never reads notification title, body, expanded text, messaging extras, images, account details, OTPs, UTRs or payment references. Only metadata is uploaded to the signed-in merchant's account over HTTPS.

Notification events are informational only. They must never mark an order paid or replace an authorized provider's verified API response or signed payment webhook.
